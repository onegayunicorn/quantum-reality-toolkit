// One qubit: |psi> = a|0> + b|1>, |a|²+|b|²=1.
// U_axis(angle)=cos(angle/2)I-i sin(angle/2)sigma_axis.
// The Bloch vector is r_j=<sigma_j>; ideal projective Z measurement gives
// P(0)=|a|²=(1+r_z)/2 and P(1)=|b|²=(1-r_z)/2.
const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
import { createProjectZip, downloadBlob } from './projectExport.js';
const PAULI = {
  x: [[0, 1], [1, 0]],
  y: [[0, { re: 0, im: -1 }], [{ re: 0, im: 1 }, 0]],
  z: [[1, 0], [0, -1]]
};
let state = { a: { re: 1, im: 0 }, b: { re: 0, im: 0 }, axis: 'y', angle: Math.PI / 2, shots: 1000, seed: 42 };
let latestVector = [0, 0, 1];
let latestMeasurement = null;
let saveSettings = () => {};

const c = (re = 0, im = 0) => ({ re, im });
const add = (a, b) => c(a.re + b.re, a.im + b.im);
const mul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const real = value => typeof value === 'number' ? c(value) : value;
const apply = (matrix, vector) => vector.map((_, row) => matrix[row].reduce((sum, value, col) => add(sum, mul(real(value), vector[col])), c()));

export function pauliRotation(axis, angle) {
  if (!PAULI[axis] || !Number.isFinite(angle)) throw new Error('Invalid qubit rotation.');
  const cosine = Math.cos(angle / 2), sine = Math.sin(angle / 2);
  return PAULI[axis].map((row, i) => row.map((value, j) => add(c(i === j ? cosine : 0), mul(real(value), c(0, -sine)))));
}

export function normalizeQubit(a, b) {
  const norm = Math.hypot(a.re, a.im, b.re, b.im);
  if (!(norm > 0)) throw new Error('A qubit needs a non-zero state.');
  return { a: c(a.re / norm, a.im / norm), b: c(b.re / norm, b.im / norm) };
}

export function blochVector(qubit) {
  const { a, b } = normalizeQubit(qubit.a, qubit.b);
  const cross = mul({ re: a.re, im: -a.im }, b);
  return [2 * cross.re, 2 * cross.im, a.re * a.re + a.im * a.im - b.re * b.re - b.im * b.im];
}

export function measurementProbabilities(qubit) {
  const { a, b } = normalizeQubit(qubit.a, qubit.b);
  return { zero: a.re * a.re + a.im * a.im, one: b.re * b.re + b.im * b.im };
}

export function rotateQubit(qubit, axis, angle) {
  const rotated = apply(pauliRotation(axis, angle), [qubit.a, qubit.b]);
  return normalizeQubit(rotated[0], rotated[1]);
}

export function diracNotation(qubit) {
  const { a, b } = normalizeQubit(qubit.a, qubit.b);
  const term = (value, label) => {
    const magnitude = Math.hypot(value.re, value.im), phase = Math.atan2(value.im, value.re);
    if (magnitude < .0005) return '';
    const phaseText = Math.abs(phase) < .0005 ? '' : `·e^(i${phase.toFixed(3)})`;
    return `${magnitude.toFixed(4)}${phaseText}|${label}⟩`;
  };
  return [term(a, '0'), term(b, '1')].filter(Boolean).join(' + ') || '0|0⟩';
}

export function sampleQubit(qubit, count, seed = 42) {
  if (!Number.isInteger(count) || count < 1 || count > 100000) throw new Error('Invalid shot count.');
  let randomState = (Number(seed) >>> 0) || 1;
  const random = () => { randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0; return randomState / 4294967296; };
  const probability = measurementProbabilities(qubit).zero;
  let zeros = 0;
  for (let i = 0; i < count; i++) if (random() < probability) zeros++;
  return { zeros, ones: count - zeros, zeroFrequency: zeros / count, oneFrequency: (count - zeros) / count };
}

export function initQuantumComputing(load, save) {
  saveSettings = save;
  const saved = load();
  if (saved) {
    state = { ...state, ...saved };
    try {
      const restored = normalizeQubit(c(Number(saved.a?.re) || 0, Number(saved.a?.im) || 0), c(Number(saved.b?.re) || 0, Number(saved.b?.im) || 0));
      state.a = restored.a; state.b = restored.b;
    } catch { state.a = c(1); state.b = c(0); }
  }
  if (!PAULI[state.axis]) state.axis = 'y';
  state.angle = Math.max(0, Math.min(2 * Math.PI, Number(state.angle) || 0));
  state.shots = [100, 1000, 10000].includes(Number(state.shots)) ? Number(state.shots) : 1000;
  state.seed = Math.max(1, Math.min(999999, Math.round(Number(state.seed) || 42)));
  $('qubitAxis').value = state.axis; $('qubitAngle').value = String(state.angle);
  $('qubitAngleOut').textContent = state.angle.toFixed(3);
  $('qubitShots').value = String(state.shots); $('qubitSeed').value = String(state.seed);
  ['qubitTheta', 'qubitPhi'].forEach(id => $(id).addEventListener('input', prepareQubit));
  $('qubitAxis').addEventListener('change', () => { state.axis = $('qubitAxis').value; persist(); renderQubit(); });
  $('qubitAngle').addEventListener('input', () => { state.angle = Number($('qubitAngle').value); $('qubitAngleOut').textContent = state.angle.toFixed(3); persist(); });
  $('qubitShots').addEventListener('change', () => { state.shots = Number($('qubitShots').value); persist(); });
  $('qubitSeed').addEventListener('change', () => { state.seed = Number($('qubitSeed').value); persist(); });
  $('qubitRotateBtn').addEventListener('click', () => { state = { ...state, ...rotateQubit(state, state.axis, state.angle) }; clearMeasurement(); renderQubit(); persist(); });
  $('qubitResetBtn').addEventListener('click', () => { state.a = c(1); state.b = c(); clearMeasurement(); renderQubit(); persist(); });
  $('qubitHadamardBtn').addEventListener('click', () => { const root = Math.SQRT1_2; state.a = c(root); state.b = c(root); clearMeasurement(); renderQubit(); persist(); });
  $('qubitMeasureBtn').addEventListener('click', () => {
    state.shots = Number($('qubitShots').value); state.seed = Number($('qubitSeed').value);
    const result = sampleQubit(state, state.shots, state.seed); latestMeasurement = result;
    $('qubitMeasurement').textContent = t('qc.measurementResult', { shots: $('qubitShots').value, zeros: result.zeros, ones: result.ones,
      observed: result.zeroFrequency.toFixed(4), expected: measurementProbabilities(state).zero.toFixed(4) });
    drawQubitHistogram(result);
    persist();
  });
  $('qubitExportBtn').addEventListener('click', exportQubit);
  clearMeasurement();
  renderQubit();
}

function clearMeasurement() {
  latestMeasurement = null;
  $('qubitMeasurement').textContent = t('qc.noMeasurement');
  $('qubitExportStatus').textContent = '';
  const canvas = $('qubitHistogram'), context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
}

function persist() {
  saveSettings({ axis: state.axis, angle: state.angle, shots: state.shots, seed: state.seed, a: state.a, b: state.b });
}

function prepareQubit() {
  const theta = Number($('qubitTheta').value), phi = Number($('qubitPhi').value);
  state.a = c(Math.cos(theta / 2));
  state.b = c(Math.sin(theta / 2) * Math.cos(phi), Math.sin(theta / 2) * Math.sin(phi));
  $('qubitThetaOut').textContent = theta.toFixed(3); $('qubitPhiOut').textContent = phi.toFixed(3);
  clearMeasurement();
  renderQubit();
  persist();
}

function renderQubit() {
  latestVector = blochVector(state);
  const probabilities = measurementProbabilities(state);
  $('qubitState').textContent = diracNotation(state);
  $('qubitProbabilities').textContent = t('qc.probabilityResult', { p0: probabilities.zero.toFixed(6), p1: probabilities.one.toFixed(6),
    x: latestVector[0].toFixed(4), y: latestVector[1].toFixed(4), z: latestVector[2].toFixed(4), norm: Math.hypot(...latestVector).toFixed(6) });
  $('qubitTheta').value = String(Math.acos(Math.max(-1, Math.min(1, latestVector[2]))));
  $('qubitPhi').value = String(Math.atan2(latestVector[1], latestVector[0]));
  $('qubitThetaOut').textContent = Number($('qubitTheta').value).toFixed(3); $('qubitPhiOut').textContent = Number($('qubitPhi').value).toFixed(3);
  drawBloch(latestVector);
}

function drawBloch(vector) {
  const canvas = $('blochCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H); const cx = W / 2, cy = H / 2 + 8, radius = Math.min(W, H) * .32;
  ctx.strokeStyle = '#314458'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, cy, radius, radius * .28, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, cy, radius * .28, radius, 0, 0, Math.PI * 2); ctx.stroke();
  const project = v => [cx + radius * (v[0] - v[1] * .55), cy - radius * (v[2] + v[1] * .25)];
  const axes = [[[1, 0, 0], 'x'], [[0, 1, 0], 'y'], [[0, 0, 1], '|0⟩']];
  axes.forEach(([v, label]) => { const [x, y] = project(v); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.fillStyle = '#91a4b7'; ctx.font = '13px monospace'; ctx.fillText(label, x + 5, y); });
  const [x, y] = project(vector); ctx.strokeStyle = '#38d6c4'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
  ctx.fillStyle = '#f2b84b'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText('|1⟩', cx - 13, cy + radius + 24);
}

function drawQubitHistogram(result) {
  const canvas = $('qubitHistogram'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H); const max = Math.max(result.zeros, result.ones, 1);
  [['#38d6c4', result.zeros, 40], ['#f2b84b', result.ones, W / 2 + 20]].forEach(([color, value, x]) => {
    ctx.fillStyle = color; ctx.fillRect(x, 25 + (1 - value / max) * (H - 60), W / 2 - 60, value / max * (H - 60));
    ctx.fillStyle = '#e8f0f7'; ctx.font = '14px monospace'; ctx.fillText(String(value), x + 10, H - 15);
  });
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText('|0⟩', 45, 18); ctx.fillText('|1⟩', W / 2 + 25, 18);
}

export function currentQubit() { return { state, vector: latestVector }; }

function exportQubit() {
  try {
    const probabilities = measurementProbabilities(state);
    const manifest = JSON.stringify({ format: 'qrt-qubit-v1', created: new Date().toISOString(),
      state: { a: state.a, b: state.b }, dirac: diracNotation(state), blochVector: latestVector,
      probabilities, rotation: { axis: state.axis, angle: state.angle }, measurement: latestMeasurement,
      method: 'ideal one-qubit unitary and projective Z measurement; no decoherence' }, null, 2);
    const rows = ['outcome,probability,observed_counts', `0,${probabilities.zero},${latestMeasurement?.zeros ?? ''}`,
      `1,${probabilities.one},${latestMeasurement?.ones ?? ''}`];
    downloadBlob(createProjectZip({ 'qubit_state.json': manifest, 'measurement.csv': rows.join('\n') }), 'qrt_qubit_experiment.zip');
    $('qubitExportStatus').textContent = t('qc.exported');
  } catch (error) { $('qubitExportStatus').textContent = error.message || t('qc.exportError'); }
}
