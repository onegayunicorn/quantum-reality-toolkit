// Shared browser evidence policy. Verification is an evidence workflow, not proof
// that sensor data are genuine, calibrated, signed, or quantum-related.
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const trimmed = value => String(value ?? '').trim();
const meaningful = value => trimmed(value).length > 10;

export function validIsoDate(value) {
  const text = trimmed(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function utcToday(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function evaluateEvidence(run, today = utcToday()) {
  if (!validIsoDate(today)) throw new Error(t('evidence.invalidToday'));
  const capture = trimmed(run.captureSource), physicalFlag = run.physical === true;
  const digest = trimmed(run.hash), rate = Number(run.rate), duration = Number(run.duration);
  const calibration = trimmed(run.calibration), expiry = trimmed(run.expiry);
  const reference = meaningful(run.reference), drift = meaningful(run.drift);
  const validator = trimmed(run.validatorName);
  const capturePass = capture === 'physically_sampled' && physicalFlag;
  const consistentFlags = (capture === 'physically_sampled') === physicalFlag;
  const calibrationPass = calibration === 'external_certified'
    ? validIsoDate(expiry) && expiry > today
    : calibration === 'factory_uncalibrated' && drift;
  const criteria = [
    { id: 'capture', label: t('evidence.capture'), pass: capturePass && consistentFlags },
    { id: 'hash', label: t('evidence.hash'), pass: /^[0-9a-fA-F]{64}$/.test(digest) },
    { id: 'range', label: t('evidence.range'), pass: Number.isFinite(rate) && Number.isFinite(duration) && rate >= 1 && rate <= 1000 && duration >= 1 && duration <= 86400 },
    { id: 'calibration', label: t('evidence.calibration'), pass: calibrationPass },
    { id: 'reference', label: t('evidence.reference'), pass: reference },
    { id: 'validator', label: t('evidence.validator'), pass: run.independent === true && validator.length > 1 }
  ];
  const failed = criteria.filter(criterion => !criterion.pass);
  const simulatedBlocked = capture === 'simulated_data' || (capture === 'physically_sampled' && !physicalFlag);
  return {
    criteria,
    passed: criteria.length - failed.length,
    promotable: failed.length === 0,
    simulatedBlocked,
    status: failed.length === 0 ? 'VERIFIED' : simulatedBlocked ? 'REJECTED — gate closed' : 'PROPOSED',
    rejectionReasons: failed.map(criterion => criterion.label),
    policy: 'Same-day certificates are expired; uppercase/lowercase hex accepted; simulated or contradictory captures cannot be promoted.'
  };
}

export function runEvidenceChecks() {
  const results = [];
  const base = {
    captureSource: 'physically_sampled', physical: true, hash: 'A'.repeat(64), rate: 100, duration: 200,
    calibration: 'factory_uncalibrated', expiry: '', drift: 'Factory tolerance and drift are explicitly acknowledged.',
    reference: 'Reference 9.81 versus device 9.74 m/s²; error 0.71%, budget ±2%.',
    independent: true, validatorName: 'Independent Validator'
  };
  const run = (name, callback) => { try { results.push({ ...callback(), name }); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_evidence_qualifying_and_boundaries', () => {
    const pass = evaluateEvidence(base, '2026-11-13').promotable && evaluateEvidence({ ...base, rate: 1, duration: 1 }, '2026-11-13').promotable && evaluateEvidence({ ...base, rate: 1000, duration: 86400 }, '2026-11-13').promotable;
    return { name, pass, detail: t('tests.evidenceBase') };
  });
  run('test_evidence_rejects_weak_records', () => {
    const cases = [
      { ...base, captureSource: 'simulated_data', physical: false },
      { ...base, captureSource: 'physically_sampled', physical: false },
      { ...base, validatorName: '   ' }, { ...base, reference: '            ' },
      { ...base, rate: NaN }, { ...base, duration: Infinity }, { ...base, hash: 'z'.repeat(64) }
    ];
    const pass = cases.every(record => !evaluateEvidence(record, '2026-11-13').promotable);
    return { name, pass, detail: t('tests.evidenceWeak', { count: cases.length }) };
  });
  run('test_evidence_dates_and_drift', () => {
    const certified = { ...base, calibration: 'external_certified', expiry: '2026-11-13' };
    const validLeap = validIsoDate('2028-02-29'), invalidLeap = validIsoDate('2027-02-29');
    const pass = !evaluateEvidence(certified, '2026-11-13').promotable && evaluateEvidence({ ...certified, expiry: '2026-11-14' }, '2026-11-13').promotable && validLeap && !invalidLeap && !evaluateEvidence({ ...base, drift: '' }, '2026-11-13').promotable;
    let rejectedToday = false;
    try { evaluateEvidence(base, 'not-a-date'); } catch { rejectedToday = true; }
    return { name, pass: pass && rejectedToday, detail: t('tests.evidenceDates') };
  });
  return results;
}
