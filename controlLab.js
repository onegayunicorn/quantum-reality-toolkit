import {
  COPS_DEFAULTS, createSimulation, simulate, performanceMetrics, bodeResponse,
  routhStability, characteristicPolynomial, polePlacement, relayTuning,
  optimizePID, robustnessSweep, timeSeriesCSV, frequencyCSV
} from './controlEngine.js';
import { createProjectZip, downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const fmt = (value, digits = 4) => Number.isFinite(value) ? value.toFixed(digits) : '—';
const CONTROL_IDS = ['copsReference', 'copsDuration', 'copsWn', 'copsZeta', 'copsInitialPosition', 'copsInitialVelocity', 'copsFeedforward', 'copsKp', 'copsKi', 'copsKd', 'copsMaxForce', 'copsMaxIntegral', 'copsDerivativeTau', 'copsNoise', 'copsSeed', 'copsAdaptive'];
const RANGES = [['copsWn', 'copsWnOut', 2], ['copsZeta', 'copsZetaOut', 2]];
let sim, history = [], latestBode = null, latestRobustness = null, latestOptimization = null, relayResult = null;
let loadSettings = () => null, saveSettings = () => {}, notify = () => {};
let running = false, animationFrame = null;

function config() {
  return {
    reference: Number($('copsReference').value), duration: Number($('copsDuration').value),
    wn: Number($('copsWn').value), zeta: Number($('copsZeta').value),
    initialPosition: Number($('copsInitialPosition').value), initialVelocity: Number($('copsInitialVelocity').value),
    feedforward: $('copsFeedforward').checked,
    kp: Number($('copsKp').value), ki: Number($('copsKi').value), kd: Number($('copsKd').value),
    maxForce: Number($('copsMaxForce').value), maxIntegral: Number($('copsMaxIntegral').value),
    derivativeTau: Number($('copsDerivativeTau').value), noiseStd: Number($('copsNoise').value),
    seed: Number($('copsSeed').value), adaptive: $('copsAdaptive').checked,
    dt: COPS_DEFAULTS.dt
  };
}

function persist() {
  try { saveSettings({ values: config(), tuning: latestOptimization?.gains || null }); } catch (error) { console.warn('COPS settings could not be saved', error); }
}

function setStatus(message) { $('copsStatus').textContent = message; }
function resetAnalysis() {
  latestBode = null; latestRobustness = null; latestOptimization = null; relayResult = null;
  $('copsApplyRelayBtn').hidden = true; $('copsRobustnessTable').replaceChildren();
  $('copsRobustnessResult').textContent = ''; $('copsStabilityResult').textContent = '';
  $('copsTuningResult').textContent = ''; $('copsExportStatus').textContent = '';
}

function reset() {
  stopRun();
  try {
    sim = createSimulation(config()); history = sim.history; resetAnalysis();
    render(); setStatus(t('cops.ready'));
  } catch (error) { setStatus(error.message); notify(t('cops.invalid')); }
}

function stopRun() {
  running = false;
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  $('copsRunBtn').textContent = t('cops.run'); $('copsRunBtn').disabled = false;
}

function startRun() {
  if (running) { stopRun(); setStatus(t('cops.paused')); return; }
  try {
    if (!sim || JSON.stringify(sim.config) !== JSON.stringify(config()) || sim.time >= sim.config.duration - 1e-12) { sim = createSimulation(config()); resetAnalysis(); }
    history = sim.history; running = true;
    $('copsRunBtn').textContent = t('cops.pause'); setStatus(t('cops.running'));
    const started = performance.now(); let previous = performance.now();
    const frame = now => {
      if (!running) return;
      const target = Math.min(sim.config.duration, sim.time + Math.max(sim.config.dt, (now - previous) / 1000 * 2));
      previous = now;
      let guard = 0;
      while (sim.time < target - 1e-12 && guard++ < 100) sim.step();
      history = sim.history;
      if (sim.time >= sim.config.duration - 1e-12 || now - started > 120000) {
        history = sim.history; render(); stopRun(); setStatus(t('cops.complete')); return;
      }
      if (now - started > 80) { render(); }
      animationFrame = requestAnimationFrame(frame);
    };
    animationFrame = requestAnimationFrame(frame);
  } catch (error) { stopRun(); setStatus(error.message); }
}

function step() {
  stopRun();
  try {
    if (!sim) sim = createSimulation(config());
    if (sim.time >= sim.config.duration - 1e-12) { sim = createSimulation(config()); resetAnalysis(); }
    sim.step(); history = sim.history; render(); setStatus(t('cops.stepped', { time: fmt(sim.time, 2) }));
  } catch (error) { setStatus(error.message); }
}

function drawSeries(canvasId, series, options = {}) {
  const canvas = $(canvasId), ratio = window.devicePixelRatio || 1;
  const width = Math.max(320, canvas.clientWidth || 800), height = options.height || (canvasId === 'copsResponseCanvas' ? 330 : 230);
  canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio);
  const pad = { left: 54, right: 16, top: 18, bottom: 35 }, w = width - pad.left - pad.right, h = height - pad.top - pad.bottom;
  ctx.clearRect(0, 0, width, height); ctx.font = '11px system-ui';
  const all = series.flatMap(item => item.values), times = series[0]?.times || [0, 1];
  let min = Math.min(...all), max = Math.max(...all);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return;
  if (min === max) { min -= 1; max += 1; }
  const margin = (max - min) * 0.08; min -= margin; max += margin;
  const x = time => pad.left + (time - times[0]) / Math.max(times[times.length - 1] - times[0], 1e-12) * w;
  const y = value => pad.top + (max - value) / (max - min) * h;
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border') || '#314458';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#91a4b7';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const value = min + (max - min) * i / 4, py = y(value);
    ctx.beginPath(); ctx.moveTo(pad.left, py); ctx.lineTo(width - pad.right, py); ctx.stroke();
    ctx.fillText(value.toPrecision(3), 4, py + 4);
  }
  for (let i = 0; i <= 4; i++) {
    const time = times[0] + (times[times.length - 1] - times[0]) * i / 4;
    ctx.fillText(time.toFixed(1), x(time) - 12, height - 10);
  }
  series.forEach(item => {
    ctx.strokeStyle = item.color; ctx.lineWidth = item.width || 2; ctx.beginPath();
    item.values.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      const px = x(item.times[index]), py = y(value);
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }); ctx.stroke();
  });
  if (options.zero && min < 0 && max > 0) {
    ctx.strokeStyle = '#f2b84b'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(pad.left, y(0)); ctx.lineTo(width - pad.right, y(0)); ctx.stroke(); ctx.setLineDash([]);
  }
}

function render() {
  if (!history.length) return;
  const stride = Math.max(1, Math.ceil(history.length / 1000)), rows = history.filter((_, index) => index % stride === 0 || index === history.length - 1);
  const times = rows.map(row => row.t);
  drawSeries('copsResponseCanvas', [
    { times, values: rows.map(row => row.position), color: '#38d6c4' },
    { times, values: rows.map(row => row.reference), color: '#f2b84b', width: 1.5 },
    { times, values: rows.map(row => row.measurement), color: '#91a4b7', width: 1 }
  ]);
  drawSeries('copsForceCanvas', [
    { times, values: rows.map(row => row.force), color: '#79a7ff' },
    { times, values: rows.map(row => row.error), color: '#ef8c8c', width: 1.5 }
  ], { zero: true });
  const metrics = performanceMetrics(history), current = history[history.length - 1];
  $('copsMetrics').textContent = t('cops.metrics', {
    time: fmt(current.t, 2), position: fmt(current.position), error: fmt(current.error),
    force: fmt(current.force), integral: fmt(current.integral), derivative: fmt(current.derivative),
    overshoot: fmt(metrics.overshoot * 100, 2), rise: fmt(metrics.riseTime, 2), settling: fmt(metrics.settlingTime, 2), itae: fmt(metrics.itae, 3)
  });
}

function rerun(preserveOptimization = false) {
  const optimization = preserveOptimization ? latestOptimization : null;
  stopRun();
  try { sim = createSimulation(config()); sim.run(); history = sim.history; resetAnalysis(); latestOptimization = optimization; render(); setStatus(t('cops.complete')); persist(); }
  catch (error) { setStatus(error.message); notify(t('cops.invalid')); }
}

function analyzeBode() {
  try {
    latestBode = bodeResponse(config()); drawBode(latestBode);
    const stability = routhStability(config()), polynomial = characteristicPolynomial(config());
    $('copsStabilityResult').textContent = t('cops.stability', {
      stable: stability.stable ? t('cops.stable') : t('cops.unstable'), margin: fmt(stability.margin, 5),
      crossover: fmt(latestBode.gainCrossover?.frequency, 4), phase: fmt(latestBode.phaseMargin, 2),
      gain: latestBode.gainMargin === null ? t('cops.unavailable') : fmt(latestBode.gainMargin, 3),
      delay: fmt(latestBode.delayMargin, 3), polynomial: polynomial.map(value => fmt(value, 5)).join(', ')
    });
  } catch (error) { $('copsStabilityResult').textContent = error.message; }
}

function drawBode(response) {
  const canvas = $('copsBodeCanvas'), ratio = window.devicePixelRatio || 1, width = Math.max(320, canvas.clientWidth || 800), height = 290;
  canvas.width = width * ratio; canvas.height = height * ratio; canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio); ctx.clearRect(0, 0, width, height);
  const pad = { left: 48, right: 14, top: 18, bottom: 32 }, w = width - 62, h = (height - 68) / 2;
  const rows = response.rows, fmin = Math.log10(rows[0].frequency), fmax = Math.log10(rows[rows.length - 1].frequency);
  const x = f => pad.left + (Math.log10(f) - fmin) / (fmax - fmin) * w;
  const dbValues = rows.map(row => row.db), phases = rows.map(row => row.unwrappedPhase * 180 / Math.PI);
  const dbMin = Math.min(-60, ...dbValues), dbMax = Math.max(20, ...dbValues), phaseMin = Math.min(-270, ...phases), phaseMax = Math.max(90, ...phases);
  const plot = (values, min, max, top, color, label) => {
    ctx.strokeStyle = '#314458'; ctx.fillStyle = '#91a4b7'; ctx.lineWidth = 1; ctx.font = '11px system-ui';
    ctx.strokeRect(pad.left, top, w, h); ctx.fillText(label, pad.left, top - 5);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    values.forEach((value, index) => {
      const px = x(rows[index].frequency), py = top + (max - value) / (max - min) * h;
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }); ctx.stroke();
    ctx.fillStyle = '#91a4b7'; ctx.fillText(fmt(max, 1), 3, top + 8); ctx.fillText(fmt(min, 1), 3, top + h);
  };
  plot(dbValues, dbMin, dbMax, pad.top, '#38d6c4', t('cops.magnitude'));
  plot(phases, phaseMin, phaseMax, pad.top + h + 28, '#79a7ff', t('cops.phase'));
  ctx.fillStyle = '#91a4b7'; ctx.fillText('0.01', pad.left, height - 8); ctx.fillText('100 rad/s', width - 70, height - 8);
}

function runOptimization() {
  stopRun(); const button = $('copsOptimizeBtn'); button.disabled = true;
  $('copsTuningResult').textContent = t('cops.optimizing');
  setTimeout(() => {
    try {
      latestOptimization = optimizePID(config(), { evaluations: 72, seed: Number($('copsSeed').value) });
      if (!latestOptimization.gains) throw new Error(t('cops.noOptimum'));
      ['copsKp', 'copsKi', 'copsKd'].forEach(id => { $(id).value = String(latestOptimization.gains[id.slice(4).toLowerCase()]); });
      $('copsAdaptive').checked = false; rerun(true); persist();
      $('copsTuningResult').textContent = t('cops.optimized', { cost: fmt(latestOptimization.cost, 4), evaluations: latestOptimization.evaluations, kp: fmt(latestOptimization.gains.kp), ki: fmt(latestOptimization.gains.ki), kd: fmt(latestOptimization.gains.kd), overshoot: fmt(latestOptimization.metrics.overshoot * 100, 2), settling: fmt(latestOptimization.metrics.settlingTime, 2) });
    } catch (error) { $('copsTuningResult').textContent = error.message; }
    finally { button.disabled = false; }
  }, 30);
}

function runRelay() {
  try {
    relayResult = relayTuning(config());
    $('copsApplyRelayBtn').hidden = !relayResult.gains;
    $('copsTuningResult').textContent = t('cops.relayResult', { ku: fmt(relayResult.ku, 3), tu: fmt(relayResult.tu, 3), amplitude: fmt(relayResult.amplitude, 4), kp: fmt(relayResult.gains?.kp, 3), ki: fmt(relayResult.gains?.ki, 3), kd: fmt(relayResult.gains?.kd, 3), message: relayResult.message });
  } catch (error) { $('copsTuningResult').textContent = error.message; }
}

function applyRelay() {
  if (!relayResult?.gains) return;
  $('copsKp').value = String(relayResult.gains.kp); $('copsKi').value = String(relayResult.gains.ki); $('copsKd').value = String(relayResult.gains.kd);
  $('copsAdaptive').checked = false; rerun(); persist(); $('copsTuningResult').textContent += ` ${t('cops.relayApplied')}`;
}

function applyPoles() {
  try {
    const result = polePlacement(config(), Number($('copsDesiredWn').value), Number($('copsDesiredZeta').value));
    $('copsKp').value = String(result.positionGain); $('copsKd').value = String(result.velocityGain); $('copsKi').value = '0'; $('copsAdaptive').checked = false;
    rerun(); persist(); $('copsTuningResult').textContent = t('cops.poleResult', { kp: fmt(result.positionGain), kd: fmt(result.velocityGain) });
  } catch (error) { $('copsTuningResult').textContent = error.message; }
}

function runRobustness() {
  const button = $('copsRobustnessBtn'); button.disabled = true; $('copsRobustnessResult').textContent = t('cops.sweeping');
  setTimeout(() => {
    try {
      latestRobustness = robustnessSweep(config(), { variation: Number($('copsVariation').value), grid: 5, maxOvershoot: Number($('copsMaxOvershoot').value) / 100, maxSettling: Number($('copsMaxSettling').value) });
      $('copsRobustnessResult').textContent = t('cops.robustnessResult', { passed: latestRobustness.passed, total: latestRobustness.total, worst: fmt(latestRobustness.worstOvershoot * 100, 2), settling: fmt(latestRobustness.maxObservedSettling, 2) });
      const wrap = $('copsRobustnessTable'), table = document.createElement('table');
      const head = document.createElement('thead'), header = document.createElement('tr');
      ['ωₙ', 'ζ', t('cops.overshootColumn'), t('cops.settlingColumn'), t('cops.finalErrorColumn'), t('cops.status')].forEach(text => { const th = document.createElement('th'); th.textContent = text; header.appendChild(th); }); head.appendChild(header); table.appendChild(head);
      const body = document.createElement('tbody');
      latestRobustness.rows.forEach(row => {
        const tr = document.createElement('tr');
        [fmt(row.wn, 3), fmt(row.zeta, 3), fmt(row.overshoot * 100, 2), fmt(row.settlingTime, 2), fmt(row.finalError, 5), row.pass ? t('tests.pass') : t('tests.fail')].forEach(text => { const td = document.createElement('td'); td.textContent = text; tr.appendChild(td); }); body.appendChild(tr);
      }); table.appendChild(body); wrap.replaceChildren(table);
    } catch (error) { $('copsRobustnessResult').textContent = error.message; }
    finally { button.disabled = false; }
  }, 30);
}

function exportData(kind) {
  try {
    if (history.length < 2) throw new Error(t('cops.runFirst'));
    const c = config(), metrics = performanceMetrics(history);
    if (kind === 'csv') downloadBlob(new Blob([timeSeriesCSV(history)], { type: 'text/csv;charset=utf-8' }), 'cops_timeseries.csv');
    if (kind === 'json') downloadBlob(new Blob([JSON.stringify({ config: c, metrics, history }, null, 2)], { type: 'application/json' }), 'cops_run.json');
    if (kind === 'bode') {
      if (!latestBode) latestBode = bodeResponse(c);
      downloadBlob(new Blob([frequencyCSV(latestBode)], { type: 'text/csv;charset=utf-8' }), 'cops_bode.csv');
    }
    if (kind === 'zip') {
      if (!latestBode) latestBode = bodeResponse(c);
      const files = {
        'cops/config.json': JSON.stringify(c, null, 2), 'cops/timeseries.csv': timeSeriesCSV(history),
        'cops/run.json': JSON.stringify({ config: c, metrics, history }, null, 2), 'cops/bode.csv': frequencyCSV(latestBode),
        'cops/stability.json': JSON.stringify({ routh: routhStability(c), bode: { phaseMargin: latestBode.phaseMargin, gainMargin: latestBode.gainMargin, delayMargin: latestBode.delayMargin } }, null, 2),
        'cops/robustness.json': JSON.stringify(latestRobustness, null, 2), 'cops/optimization.json': JSON.stringify(latestOptimization || { status: 'not run' }, null, 2),
        'cops/README.txt': 'COPS numerical simulation only. Semi-implicit Euler, dt=0.05 s. Derivative on filtered measurement, conditional integration anti-windup, deterministic seeded noise. No hardware control, physical validation, or safety certification.'
      };
      downloadBlob(createProjectZip(files), 'cops_audit.zip');
    }
    $('copsExportStatus').textContent = t('cops.exported');
  } catch (error) { $('copsExportStatus').textContent = error.message; notify(t('cops.exportFailed')); }
}

function restore(saved) {
  if (!saved || typeof saved !== 'object') return;
  saved = saved.values && typeof saved.values === 'object' ? saved.values : saved;
  CONTROL_IDS.forEach(id => {
    const rawKey = id.slice(4), key = rawKey.charAt(0).toLowerCase() + rawKey.slice(1);
    const aliases = { noise: 'noiseStd' };
    const value = saved[key] ?? saved[aliases[key]] ?? saved[id];
    if (value === undefined) return;
    const element = $(id);
    if (element.type === 'checkbox') element.checked = Boolean(value);
    else if (Number.isFinite(Number(value))) element.value = String(value);
  });
  RANGES.forEach(([id, output, digits]) => { $(output).textContent = Number($(id).value).toFixed(digits); });
}

export function initControlLab(load, save, toast) {
  loadSettings = load; saveSettings = save; notify = toast;
  restore(loadSettings());
  RANGES.forEach(([id, output, digits]) => $(id).addEventListener('input', () => { $(output).textContent = Number($(id).value).toFixed(digits); }));
  CONTROL_IDS.forEach(id => $(id).addEventListener('change', () => {
    stopRun();
    try {
      createSimulation(config()); sim = null; history = []; resetAnalysis(); $('copsMetrics').textContent = ''; persist(); setStatus(t('cops.settingsChanged'));
    } catch (error) { setStatus(error.message); notify(t('cops.invalid')); }
  }));
  $('copsRunBtn').addEventListener('click', startRun); $('copsStepBtn').addEventListener('click', step); $('copsResetBtn').addEventListener('click', reset);
  $('copsInjectBtn').addEventListener('click', () => { stopRun(); try { if (!sim) sim = createSimulation(config()); sim.inject(1); history = sim.history; render(); setStatus(t('cops.injected')); } catch (error) { setStatus(error.message); } });
  $('copsClearBtn').addEventListener('click', () => { if (sim) sim.clearDisturbance(); setStatus(t('cops.cleared')); });
  $('copsOptimizeBtn').addEventListener('click', runOptimization); $('copsRelayBtn').addEventListener('click', runRelay); $('copsApplyRelayBtn').addEventListener('click', applyRelay); $('copsPoleBtn').addEventListener('click', applyPoles);
  $('copsBodeBtn').addEventListener('click', analyzeBode); $('copsRobustnessBtn').addEventListener('click', runRobustness);
  [['copsExportCsvBtn', 'csv'], ['copsExportJsonBtn', 'json'], ['copsExportBodeBtn', 'bode'], ['copsExportZipBtn', 'zip']].forEach(([id, kind]) => $(id).addEventListener('click', () => exportData(kind)));
  document.addEventListener('qrt:pagechange', event => { if (event.detail.name === 'cops' && history.length) requestAnimationFrame(render); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopRun(); });
  reset();
}
