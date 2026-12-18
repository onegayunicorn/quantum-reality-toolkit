// evidenceLedger.js — shared v1.3.0 evidence ledger for every QRT lab.
// Records are local-first, bounded, canonicalised before hashing, and never
// promoted from computation/simulation/hypothesis to evidence by wording alone.

const KEY = 'qrt-evidence-ledger-v1';
const MAX_RECORDS = 120;
const MODEL_TYPES = Object.freeze(['computation', 'simulation', 'hypothesis', 'evidence']);
const STATUSES = Object.freeze(['PROPOSED', 'CHECKED', 'REJECTED', 'VERIFIED']);

let records = [];
let loaded = false;

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const text = value => String(value ?? '').trim();
const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;
const safe = value => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 24).map(safe);
  if (typeof value === 'object') {
    return Object.keys(value).sort().slice(0, 40).reduce((out, key) => {
      out[key] = safe(value[key]);
      return out;
    }, {});
  }
  return null;
};

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(canonical(value));
  if (!globalThis.crypto?.subtle) return 'hash_unavailable';
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function receipt(record) {
  return [
    `QRT experiment receipt · ${record.id}`,
    `version: ${record.version || '1.3.0'}`,
    `module: ${record.module}`,
    `model_type: ${record.modelType}`,
    `equation: ${record.equation}`,
    `inputs: ${canonical(record.inputs)}`,
    `seed: ${record.seed}`,
    `result: ${canonical(record.result)}`,
    `uncertainty: ${canonical(record.uncertainty)}`,
    `status: ${record.status}`,
    `export_hash: ${record.exportHash}`,
    `utc: ${record.timestampUtc}`
  ].join('\n');
}

function normalise(input = {}) {
  const modelType = text(input.modelType);
  const status = text(input.status).toUpperCase();
  return {
    id: text(input.id) || `QRT-${Date.now().toString(36).toUpperCase()}`,
    version: text(input.version) || '1.3.0',
    module: text(input.module) || 'unknown',
    modelType: MODEL_TYPES.includes(modelType) ? modelType : 'simulation',
    equation: text(input.equation) || 'unspecified',
    inputs: safe(input.inputs) ?? {},
    seed: safe(input.seed) ?? null,
    result: safe(input.result) ?? null,
    uncertainty: safe(input.uncertainty) ?? { note: 'not supplied' },
    status: STATUSES.includes(status) ? status : 'PROPOSED',
    timestampUtc: text(input.timestampUtc) || new Date().toISOString(),
    exportHash: text(input.exportHash) || null
  };
}

async function persist() {
  try {
    await window.miniappsAI?.storage?.setItem(KEY, JSON.stringify(records));
  } catch (error) {
    console.warn('Evidence ledger could not be saved', error);
  }
}

async function load() {
  if (loaded) return records;
  loaded = true;
  try {
    const raw = await window.miniappsAI?.storage?.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    records = Array.isArray(parsed) ? parsed.slice(0, MAX_RECORDS).map(normalise) : [];
  } catch (error) {
    console.warn('Evidence ledger could not be loaded', error);
    records = [];
  }
  return records;
}

async function append(input = {}) {
  await load();
  const record = normalise(input);
  const hashable = { ...record, exportHash: null };
  record.exportHash = await sha256(hashable);
  records.unshift(record);
  records = records.slice(0, MAX_RECORDS);
  await persist();
  return record;
}

async function verify(record) {
  const source = normalise(record);
  const expected = await sha256({ ...source, exportHash: null });
  return { ok: source.exportHash === expected, expected };
}

function list() {
  return records.slice();
}

function exportJson() {
  return JSON.stringify({
    schema: 'qrt.evidence-ledger/1.3.0',
    generatedAtUtc: new Date().toISOString(),
    policy: {
      modelTypes: MODEL_TYPES,
      statuses: STATUSES,
      hash: 'SHA-256 over canonical record with exportHash nulled',
      note: 'A hash proves record integrity, not truth, calibration, or physical entanglement.'
    },
    records
  }, null, 2);
}

async function copyReceipt(record) {
  const body = receipt(normalise(record));
  try {
    await navigator.clipboard.writeText(body);
    return true;
  } catch {
    return false;
  }
}

function runChecks() {
  const checks = [];
  const valid = normalise({ module: 'ledger', modelType: 'computation', equation: 'canonical-hash', status: 'CHECKED' });
  checks.push({ name: 'test_ledger_model_types', pass: MODEL_TYPES.length === 4 && valid.modelType === 'computation', detail: t('tests.ledgerModelTypes') });
  checks.push({ name: 'test_ledger_status_policy', pass: STATUSES.includes('PROPOSED') && normalise({ status: 'VERIFIED by prose' }).status === 'PROPOSED', detail: t('tests.ledgerStatusPolicy') });
  checks.push({ name: 'test_ledger_canonical_hash', pass: canonical({ b: 1, a: [2, { d: 4, c: 3 }] }) === '{"a":[2,{"c":3,"d":4}],"b":1}', detail: t('tests.ledgerCanonicalHash') });
  checks.push({ name: 'test_ledger_receipt_fields', pass: ['module:', 'model_type:', 'equation:', 'inputs:', 'seed:', 'result:', 'uncertainty:', 'status:', 'export_hash:'].every(field => receipt(valid).includes(field)), detail: t('tests.ledgerReceiptFields') });
  return checks;
}

export { MODEL_TYPES, STATUSES, load, append, verify, list, exportJson, receipt, copyReceipt, runChecks };
