// Rectangular barrier, hbar=m=1. Full width w; V=V0 for |x|<w/2.
// Plane waves are matched with complex interface and propagation matrices.
// This is exact infinite-domain scattering, not a finite-grid bound-state solve.
const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
import { createProjectZip, downloadBlob } from './projectExport.js';
const C = (re = 0, im = 0) => ({ re, im });
const add = (a, b) => C(a.re + b.re, a.im + b.im);
const sub = (a, b) => C(a.re - b.re, a.im - b.im);
const mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const scale = (a, s) => C(a.re * s, a.im * s);
const div = (a, b) => { const d = b.re * b.re + b.im * b.im; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const exp = z => { const m = Math.exp(z.re); return C(m * Math.cos(z.im), m * Math.sin(z.im)); };
const magnitude2 = z => z.re * z.re + z.im * z.im;
let settings = { height: 5, width: 1, energy: 2, points: 160 };
let latest = null;
let latestSpectrum = null;

function interfaceMatrix(k1, k2) {
  const ratio = div(k2, k1);
  return [[scale(add(C(1), ratio), .5), scale(sub(C(1), ratio), .5)],
    [scale(sub(C(1), ratio), .5), scale(add(C(1), ratio), .5)]];
}
function matrixVector(matrix, vector) {
  return matrix.map(row => add(mul(row[0], vector[0]), mul(row[1], vector[1])));
}
function matrixMultiply(a, b) {
  return a.map((row, i) => b[0].map((_, j) => add(mul(row[0], b[0][j]), mul(row[1], b[1][j]))));
}

export function solveBarrier({ height, width, energy }) {
  if (!(height >= 0 && width > 0 && energy > 0)) throw new Error('Require V0 ≥ 0, w > 0 and E > 0.');
  const k = Math.sqrt(2 * energy), a = width / 2;
  const critical = Math.abs(energy - height) < 1e-9;
  if (critical) return criticalBarrier(height, width, energy);
  const q = energy > height ? C(Math.sqrt(2 * (energy - height))) : C(0, Math.sqrt(2 * (height - energy)));
  const iq = mul(C(0, 1), q), propagation = [[exp(mul(iq, C(width))), C()], [C(), exp(mul(iq, C(-width)))]];
  const total = matrixMultiply(matrixMultiply(interfaceMatrix(q, C(k)), propagation), interfaceMatrix(C(k), q));
  const aa = exp(C(0, -k * a)), bb = exp(C(0, k * a)), tt = exp(C(0, k * a));
  const matrix = [[mul(total[0][1], bb), scale(tt, -1)], [mul(total[1][1], bb), C()]];
  const rhs = [scale(mul(total[0][0], aa), -1), scale(mul(total[1][0], aa), -1)];
  const determinant = sub(mul(matrix[0][0], matrix[1][1]), mul(matrix[0][1], matrix[1][0]));
  const r = div(sub(mul(rhs[0], matrix[1][1]), mul(matrix[0][1], rhs[1])), determinant);
  const transmitted = div(sub(mul(matrix[0][0], rhs[1]), mul(rhs[0], matrix[1][0])), determinant);
  const [A, B] = matrixVector(interfaceMatrix(C(k), q), [aa, mul(r, bb)]);
  const transmission = magnitude2(transmitted), reflection = magnitude2(r);
  return { height, width, energy, k, q, a, r, A, B, transmitted, transmission, reflection,
    regime: energy < height ? 'tunnelling' : 'above', critical, fluxError: Math.abs(transmission + reflection - 1) };
}

function criticalBarrier(height, width, energy) {
  const k = Math.sqrt(2 * energy), a = width / 2;
  // At E=V0 the interior wave is A+Bx. Continuity of psi and psi'
  // gives psi_right=t*exp(ik(x-a)), t=exp(-ika)/(1-ika).
  // The stored transmitted amplitude multiplies exp(ikx), hence the
  // additional exp(-ika) factor below.
  const u = exp(C(0, -k * a)), denominator = sub(C(1), C(0, k * a));
  const transmitted = div(mul(u, u), denominator);
  const r = mul(C(0, -k * a), transmitted), A = u;
  const B = div(mul(C(0, k), u), denominator);
  const transmission = magnitude2(transmitted), reflection = magnitude2(r);
  return { height, width, energy, k, q: C(), a, r, A, B, transmitted, transmission,
    reflection, regime: 'critical', critical: true, fluxError: Math.abs(transmission + reflection - 1) };
}

export function rectangularBarrier(parameters) {
  const model = solveBarrier(parameters);
  return { ...model, decay: model.energy < model.height ? Math.sqrt(2 * (model.height - model.energy)) : 0 };
}

export function barrierWavefunction(model, xValues) {
  return xValues.map(x => {
    let value;
    if (x < -model.a) value = add(exp(C(0, model.k * x)), mul(model.r, exp(C(0, -model.k * x))));
    else if (x > model.a) value = mul(model.transmitted, exp(C(0, model.k * x)));
    else if (model.critical) value = add(model.A, scale(model.B, x));
    else {
      const iq = mul(C(0, 1), model.q);
      value = add(mul(model.A, exp(mul(iq, C(x)))), mul(model.B, exp(mul(iq, C(-x)))));
    }
    return { x, re: value.re, im: value.im };
  });
}

export function analyticTransmission(height, width, energy) {
  if (Math.abs(energy - height) < 1e-9) return 1 / (1 + height * width * width / 2);
  if (energy < height) {
    const kappa = Math.sqrt(2 * (height - energy));
    return 1 / (1 + height ** 2 * Math.sinh(kappa * width) ** 2 / (4 * energy * (height - energy)));
  }
  const q = Math.sqrt(2 * (energy - height));
  return 1 / (1 + height ** 2 * Math.sin(q * width) ** 2 / (4 * energy * (energy - height)));
}

// Exact unit-transmission resonances above a rectangular barrier:
// sqrt(2(E-V0))*w = n*pi. Below-barrier resonances are only approximate.
export function resonanceEnergies(width, height = 0, count = 4) {
  return Array.from({ length: count }, (_, i) => ({ n: i + 1, energy: height + (i + 1) ** 2 * Math.PI ** 2 / (2 * width * width) }));
}

export function initTunnelling(load, save) {
  const saved = load();
  if (saved) settings = { ...settings, ...saved };
  const ids = { height: 'tunnelV0', width: 'tunnelWidth', energy: 'tunnelEnergy', points: 'tunnelPoints' };
  Object.entries(ids).forEach(([key, id]) => {
    const input = $(id), numeric = Number(settings[key]);
    settings[key] = Number.isFinite(numeric) ? Math.max(Number(input.min), Math.min(Number(input.max), numeric)) : Number(input.value);
    input.value = String(settings[key]);
    const event = $(id).tagName === 'SELECT' ? 'change' : 'input';
    $(id).addEventListener(event, () => { settings[key] = Number($(id).value); save(settings); updateTunnelling(); });
  });
  $('tunnelSweepBtn').addEventListener('click', sweepTransmission);
  $('tunnelExportBtn').addEventListener('click', exportScattering);
  updateTunnelling();
}

function updateTunnelling() {
  try {
    const model = rectangularBarrier(settings); latest = model;
    $('tunnelV0Out').textContent = settings.height.toFixed(2);
    $('tunnelWidthOut').textContent = settings.width.toFixed(2);
    $('tunnelEnergyOut').textContent = settings.energy.toFixed(2);
    $('tunnelPointsOut').textContent = String(settings.points);
    $('tunnelResult').textContent = t('tunnel.result', { T: model.transmission.toFixed(6), R: model.reflection.toFixed(6),
      regime: t(`tunnel.regime.${model.regime}`), k: model.k.toFixed(4), q: model.q.re ? model.q.re.toFixed(4) : `${model.q.im.toFixed(4)}i`,
      error: model.fluxError.toExponential(2) });
    const resonances = resonanceEnergies(settings.width, settings.height).filter(item => item.energy <= Math.max(settings.height * 2, settings.energy * 2));
    $('tunnelResonances').textContent = resonances.length ? resonances.map(item => t('tunnel.resonance', { n: item.n, energy: item.energy.toFixed(4) })).join('\n') : t('tunnel.noResonance');
    drawBarrier(model);
  } catch (error) { $('tunnelResult').textContent = error.message; }
}

function drawBarrier(model) {
  const canvas = $('tunnelCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const extent = Math.max(5, model.width + 3), count = Math.round(settings.points), pad = 42;
  const xs = Array.from({ length: count }, (_, i) => -extent + 2 * extent * i / (count - 1));
  const wave = barrierWavefunction(model, xs), X = x => pad + (x + extent) / (2 * extent) * (W - 2 * pad);
  const peak = Math.max(...wave.map(p => Math.hypot(p.re, p.im)), 1e-9), Y = value => H * .58 - value / peak * H * .34;
  ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(pad, H * .58); ctx.lineTo(W - pad, H * .58); ctx.stroke();
  ctx.fillStyle = 'rgba(242,184,75,.12)'; ctx.fillRect(X(-model.a), 25, X(model.a) - X(-model.a), H - 58);
  ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(-extent), H - 33); ctx.lineTo(X(-model.a), H - 33);
  ctx.lineTo(X(-model.a), 25 + (1 - Math.min(1, model.height / Math.max(model.height, model.energy))) * 30); ctx.lineTo(X(model.a), 25 + (1 - Math.min(1, model.height / Math.max(model.height, model.energy))) * 30);
  ctx.lineTo(X(model.a), H - 33); ctx.lineTo(X(extent), H - 33); ctx.stroke();
  [['#38d6c4', 're'], ['#79a7ff', 'im']].forEach(([color, part]) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    wave.forEach((point, i) => { const y = Y(point[part]); if (!i) ctx.moveTo(X(point.x), y); else ctx.lineTo(X(point.x), y); }); ctx.stroke();
  });
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText('Re ψ', pad, 17); ctx.fillText('Im ψ', pad + 52, 17); ctx.fillText('x', W - 25, H - 10);
}

function transmissionSpectrum() {
  const maximum = Math.max(settings.height * 1.8, settings.energy * 1.6, 1);
  return Array.from({ length: 220 }, (_, i) => {
    const energy = .02 + (maximum - .02) * i / 219;
    return { energy, T: analyticTransmission(settings.height, settings.width, energy) };
  });
}

function drawSpectrum(points) {
    const canvas = $('tunnelSweepCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(40, H - 30); ctx.lineTo(W - 15, H - 30); ctx.moveTo(40, 15); ctx.lineTo(40, H - 30); ctx.stroke();
    ctx.strokeStyle = '#38d6c4'; ctx.lineWidth = 2; ctx.beginPath();
    points.forEach((point, i) => { const x = 40 + i / 219 * (W - 55), y = H - 30 - point.T * (H - 45); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
    ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText('E →', W - 42, H - 9); ctx.fillText('T', 15, 22);
  $('tunnelSweepResult').textContent = t('tunnel.sweepResult', { max: Math.max(...points.map(p => p.T)).toFixed(5), min: Math.min(...points.map(p => p.T)).toFixed(5) });
}

async function sweepTransmission() {
  const button = $('tunnelSweepBtn'); button.disabled = true;
  try {
    await new Promise(resolve => requestAnimationFrame(resolve));
    latestSpectrum = transmissionSpectrum();
    drawSpectrum(latestSpectrum);
  } catch (error) { $('tunnelSweepResult').textContent = error.message; }
  finally { button.disabled = false; }
}

function exportScattering() {
  try {
    if (!latest) throw new Error(t('tunnel.exportError'));
    latestSpectrum = transmissionSpectrum();
    drawSpectrum(latestSpectrum);
    const extent = Math.max(5, latest.width + 3), count = Math.round(settings.points);
    const xs = Array.from({ length: count }, (_, i) => -extent + 2 * extent * i / (count - 1));
    const wave = barrierWavefunction(latest, xs);
    const waveRows = ['x,psi_real,psi_imag,probability,potential'];
    wave.forEach(point => waveRows.push([point.x, point.re, point.im, point.re ** 2 + point.im ** 2,
      Math.abs(point.x) < latest.a ? latest.height : 0].join(',')));
    const spectrumRows = ['energy,transmission', ...latestSpectrum.map(point => [point.energy, point.T].join(','))];
    const manifest = JSON.stringify({ format: 'qrt-scattering-v1', created: new Date().toISOString(),
      parameters: settings, transmission: latest.transmission, reflection: latest.reflection,
      fluxError: latest.fluxError, resonances: resonanceEnergies(settings.width, settings.height),
      method: 'analytic complex transfer matrix; infinite domain; hbar=m=1', units: 'natural' }, null, 2);
    downloadBlob(createProjectZip({ 'wavefunction.csv': waveRows.join('\n'), 'transmission.csv': spectrumRows.join('\n'), 'manifest.json': manifest }), 'qrt_tunnelling_experiment.zip');
    $('tunnelSweepResult').textContent = t('tunnel.exported');
  } catch (error) { $('tunnelSweepResult').textContent = error.message || t('tunnel.exportError'); }
}

export function currentTunnelling() { return latest; }
