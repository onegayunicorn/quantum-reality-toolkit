import {
  bellState, productState, applyTwoQubitGate, concurrence, entanglementEntropy,
  jointProbabilities, measurePair, quantumChsh, appendHashRecord, verifyHashChain, normalizeState
} from './entanglementEngine.js';
import { evaluateEvidence, utcToday } from './evidenceGate.js';
import { sha256 } from './sha256.js';
import { createProjectZip, downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const c = (re = 0, im = 0) => ({ re, im });
const number = id => Number($(id).value);
let pair = productState(c(1), c(), c(1), c());
let latestMeasurement = null, latestChsh = null, records = [], lattice = [], selected = [], pairs = [];
let save = () => {};

function stateText() {
  const labels = ['00', '01', '10', '11'];
  return pair.map((value, index) => `${value.re.toFixed(5)}${value.im < 0 ? '−' : '+'}i${Math.abs(value.im).toFixed(5)} |${labels[index]}⟩`).join('\n');
}
function renderPair() {
  const concurrenceValue = concurrence(pair), entropy = entanglementEntropy(pair);
  $('pairState').textContent = `${stateText()}\n\n${t('entanglement.metrics', { concurrence: concurrenceValue.toFixed(6), entropy: entropy.toFixed(6) })}`;
  drawProbabilities(jointProbabilities(pair, $('pairBasisA').value, $('pairBasisB').value));
}
function resetPair() {
  const initial = $('pairInitial').value;
  pair = initial === 'product' ? productState(c(1), c(), c(1), c()) : bellState(initial);
  latestMeasurement = null; latestChsh = null; $('pairMeasurement').textContent = ''; $('pairChshResult').textContent = '';
  renderPair(); persist();
}
function drawProbabilities(probabilities) {
  const canvas = $('pairCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H); const width = W / 5;
  probabilities.forEach((item, index) => {
    const height = item.probability * (H - 60), x = width * (index + .5);
    ctx.fillStyle = index % 2 ? '#f2b84b' : '#38d6c4'; ctx.fillRect(x - width * .3, H - 35 - height, width * .6, height);
    ctx.fillStyle = '#e8f0f7'; ctx.font = '13px monospace'; ctx.textAlign = 'center'; ctx.fillText(item.label, x, H - 12); ctx.fillText(item.probability.toFixed(4), x, H - 45 - height);
  });
  ctx.textAlign = 'left';
}
function measure() {
  try {
    latestMeasurement = measurePair(pair, number('pairShots'), number('pairSeed'), $('pairBasisA').value, $('pairBasisB').value);
    $('pairMeasurement').textContent = JSON.stringify(latestMeasurement, null, 2);
    drawProbabilities(latestMeasurement.probabilities); persist();
  } catch (error) { $('pairMeasurement').textContent = t('entanglement.error', { message: error.message }); }
}
function runChsh() {
  const button = $('pairChshBtn'); button.disabled = true; $('pairChshResult').textContent = t('entanglement.running');
  setTimeout(() => {
    try {
      latestChsh = quantumChsh(pair, number('pairShots'), number('pairSeed'));
      const uncertainty = Math.sqrt(2 * Math.log(16000) / number('pairShots'));
      $('pairChshResult').textContent = t('entanglement.chshResult', { sampled: latestChsh.S.toFixed(5), ideal: latestChsh.idealS.toFixed(5), absolute: Math.abs(latestChsh.S).toFixed(5), bound: uncertainty.toFixed(5), shots: number('pairShots') });
      persist();
    } catch (error) { $('pairChshResult').textContent = t('entanglement.error', { message: error.message }); }
    finally { button.disabled = false; }
  }, 30);
}

function renderLattice() {
  const grid = $('qeNodeGrid'); grid.replaceChildren();
  lattice.forEach((node, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = `qeNode ${node.state}${selected.includes(index) ? ' selected' : ''}`;
    button.setAttribute('aria-pressed', String(selected.includes(index)));
    button.setAttribute('aria-label', t('entanglement.nodeLabel', { id: index, state: t(`entanglement.state.${node.state}`) }));
    const id = document.createElement('strong'); id.textContent = String(index).padStart(2, '0');
    const state = document.createElement('span'); state.textContent = t(`entanglement.state.${node.state}`);
    button.append(id, state); button.addEventListener('click', () => selectNode(index)); grid.appendChild(button);
  });
  $('qeLatticeResult').textContent = t('entanglement.latticeResult', { connected: lattice.filter(node => node.state !== 'disconnected').length, pairs: pairs.length, selected: selected.join(', ') || '—' });
}
function selectNode(index) {
  if (lattice[index].state === 'disconnected' || lattice[index].state === 'fault') { $('qeLatticeResult').textContent = t('entanglement.nodeUnavailable'); return; }
  selected = selected.includes(index) ? selected.filter(value => value !== index) : [...selected, index].slice(-2);
  renderLattice();
}
function connectLattice() {
  lattice = lattice.map(node => ({ state: node.state === 'disconnected' ? 'ready' : node.state })); selected = []; renderLattice(); persist();
}
function writePair() {
  if (selected.length !== 2) { $('qeLatticeResult').textContent = t('entanglement.selectTwo'); return; }
  const [a, b] = selected;
  if (lattice[a].state !== 'ready' || lattice[b].state !== 'ready') { $('qeLatticeResult').textContent = t('entanglement.readyOnly'); return; }
  lattice[a].state = lattice[b].state = 'paired'; pairs.push([a, b]); selected = [];
  $('qeLatticeResult').textContent = t('entanglement.pairWritten', { a, b }); renderLattice(); persist();
}
function quarantine() {
  if (selected.length !== 1) { $('qeLatticeResult').textContent = t('entanglement.selectOne'); return; }
  const index = selected[0]; lattice[index].state = 'fault'; pairs = pairs.filter(pair => !pair.includes(index)); selected = []; renderLattice(); persist();
}
function resetLattice() {
  lattice = Array.from({ length: 11 }, () => ({ state: 'disconnected' })); selected = []; pairs = []; renderLattice(); persist();
}

function evidenceInput() {
  return {
    captureSource: $('evidenceCapture').value, physical: $('evidencePhysical').checked,
    hash: $('evidenceHash').value, rate: number('evidenceRate'), duration: number('evidenceDuration'),
    calibration: $('evidenceCalibration').value, expiry: $('evidenceExpiry').value,
    drift: $('evidenceDrift').value, reference: $('evidenceReference').value,
    independent: $('evidenceValidator').checked, validatorName: $('evidenceValidatorName').value
  };
}
function renderEvidence() {
  try {
    const result = evaluateEvidence(evidenceInput()), wrap = $('evidenceCriteria'); wrap.replaceChildren();
    result.criteria.forEach(criterion => {
      const row = document.createElement('div'); row.className = `evidenceCriterion ${criterion.pass ? 'pass' : 'fail'}`;
      const mark = document.createElement('span'); mark.textContent = criterion.pass ? '✓' : '✕'; mark.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span'); label.textContent = criterion.label; row.append(mark, label); wrap.appendChild(row);
    });
    $('evidenceResult').textContent = t('entanglement.gateResult', { passed: result.passed, status: result.status });
    return result;
  } catch (error) { $('evidenceResult').textContent = t('entanglement.error', { message: error.message }); return null; }
}
function hashPayload() {
  const payload = $('evidencePayload').value;
  if (!payload.trim()) { $('evidenceResult').textContent = t('entanglement.emptyPayload'); return; }
  $('evidenceHash').value = sha256(payload); renderEvidence();
}
function appendEvidence() {
  const result = renderEvidence(); if (!result) return;
  const input = evidenceInput(), payload = { text: $('evidencePayload').value, payloadSha256: input.hash, ...input, evaluatedAt: new Date().toISOString(), todayUtc: utcToday(), gate: result };
  records = appendHashRecord(records, payload, sha256); persist(); renderEvidence();
  $('evidenceResult').textContent = t('entanglement.appended', { status: result.status, sequence: records.length, hash: records[records.length - 1].hash });
}
function verifyEvidence() {
  const result = verifyHashChain(records, sha256);
  $('evidenceResult').textContent = result.valid ? t('entanglement.chainValid', { count: result.count }) : t('entanglement.chainInvalid', { sequence: result.failedAt });
}

function persist() {
  try {
    save({ pair, controls: { pairInitial: $('pairInitial').value, pairGate: $('pairGate').value, pairBasisA: $('pairBasisA').value, pairBasisB: $('pairBasisB').value, pairShots: $('pairShots').value, pairSeed: $('pairSeed').value },
      measurement: latestMeasurement, chsh: latestChsh, records: records.slice(-100), lattice, selected, pairs });
  } catch (error) { console.warn('Entanglement settings could not be saved', error); }
}
function exportAudit() {
  const manifest = { format: 'qrt-entanglement-evidence-v1', created: new Date().toISOString(), physicalHardwareConnected: false, qkd: false, digitallySigned: false,
    pair, concurrence: concurrence(pair), entanglementEntropy: entanglementEntropy(pair), measurement: latestMeasurement, chsh: latestChsh,
    lattice, simulatedPairs: pairs, evidenceRecords: records,
    limitations: ['State-vector simulation only', 'Hash chain is not a digital signature or external timestamp', 'Operator assertions are not independent proof'] };
  downloadBlob(createProjectZip({ 'entanglement_audit.json': JSON.stringify(manifest, null, 2), 'evidence_chain.json': JSON.stringify(records, null, 2) }), 'entanglement_evidence_audit.zip');
  $('entanglementExportStatus').textContent = t('entanglement.exported');
}

export function initEntanglementLab(load, saveSettings) {
  save = saveSettings;
  const restored = load();
  if (restored?.controls) for (const [id, value] of Object.entries(restored.controls)) if ($(id)) $(id).value = String(value);
  if (restored?.pair?.length === 4) { try { pair = normalizeState(restored.pair); } catch { pair = productState(c(1), c(), c(1), c()); } }
  latestMeasurement = restored?.measurement || null; latestChsh = restored?.chsh || null; records = Array.isArray(restored?.records) ? restored.records.slice(-100) : [];
  const validStates = ['disconnected', 'ready', 'paired', 'fault'];
  lattice = Array.isArray(restored?.lattice) && restored.lattice.length === 11 ? restored.lattice.map(node => ({ state: validStates.includes(node?.state) ? node.state : 'disconnected' })) : Array.from({ length: 11 }, () => ({ state: 'disconnected' }));
  selected = Array.isArray(restored?.selected) ? restored.selected.filter(index => Number.isInteger(index) && index >= 0 && index < 11).slice(-2) : [];
  pairs = Array.isArray(restored?.pairs) ? restored.pairs.filter(pair => Array.isArray(pair) && pair.length === 2 && pair.every(index => Number.isInteger(index) && index >= 0 && index < 11) && pair[0] !== pair[1]).slice(-100) : [];
  $('pairResetBtn').addEventListener('click', resetPair); $('pairInitial').addEventListener('change', resetPair);
  $('pairGateBtn').addEventListener('click', () => { try { pair = applyTwoQubitGate(pair, $('pairGate').value); latestMeasurement = null; latestChsh = null; renderPair(); persist(); } catch (error) { $('pairState').textContent = t('entanglement.error', { message: error.message }); } });
  ['pairBasisA', 'pairBasisB'].forEach(id => $(id).addEventListener('change', renderPair));
  $('pairMeasureBtn').addEventListener('click', measure); $('pairChshBtn').addEventListener('click', runChsh);
  $('qeConnectBtn').addEventListener('click', connectLattice); $('qePairBtn').addEventListener('click', writePair); $('qeFaultBtn').addEventListener('click', quarantine); $('qeResetBtn').addEventListener('click', resetLattice);
  $('evidenceHashBtn').addEventListener('click', hashPayload); $('evidenceAppendBtn').addEventListener('click', appendEvidence); $('evidenceVerifyBtn').addEventListener('click', verifyEvidence);
  ['evidenceCapture', 'evidencePhysical', 'evidenceHash', 'evidenceRate', 'evidenceDuration', 'evidenceCalibration', 'evidenceExpiry', 'evidenceDrift', 'evidenceReference', 'evidenceValidator', 'evidenceValidatorName'].forEach(id => { $(id).addEventListener('input', renderEvidence); $(id).addEventListener('change', renderEvidence); });
  $('entanglementExportBtn').addEventListener('click', exportAudit);
  renderPair(); renderLattice(); renderEvidence();
}
