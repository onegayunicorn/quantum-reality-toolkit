import { solveSchrodinger, analyticEnergies, calibrate, addNoise, observables, phaseTrajectories, seededRandom } from './solver.js';
import { PROJECT_FILES } from './projectFiles.js';
import { EXTENDED_PROJECT_FILES } from './extendedProjectFiles.js';
import { initDashboard, switchDashboardPage, updateOverview, setCalibrationFit, updateTestStat } from './dashboard.js';
import { createProjectZip, downloadBlob } from './projectExport.js';
import { initTimeLab, resetTimeLab } from './timeLab.js';
import { initRealityBridge } from './realityBridge.js';
import { initTunnelling } from './quantumTunnelling.js';
import { initQuantumComputing } from './quantumComputing.js';
import { initFieldLab, renderField } from './fieldLab.js';
import { initSensorLab } from './sensorLab.js';
import { runAdvancedChecks } from './advancedChecks.js';
import { initStateTransitionLab, runStateTransitionChecks } from './stateTransition.js';
import { STATE_TRANSITION_PROJECT_FILES } from './stateTransitionProject.js';
import { initControlLab } from './controlLab.js';
import { runCOPSChecks } from './controlEngine.js';
import { COPS_PROJECT_FILES } from './controlProject.js';
import { initAlchemyLab } from './alchemyLab.js';
import { runAlchemyChecks } from './alchemyEngine.js';
import { initAlchemyElementsLab, runAlchemyElementChecks } from './alchemyElementsLab.js';
import { initEntanglementLab } from './entanglementLab.js';
import { runEntanglementChecks } from './entanglementEngine.js';
import { runEvidenceChecks } from './evidenceGate.js';
import { ANALYTICS_PROJECT_FILES } from './analyticsProject.js';
import { initOppositeLab } from './oppositeLab.js';
import { runOppositeChecks } from './oppositeEngine.js';
import { OPPOSITE_PROJECT_FILES } from './oppositeProject.js';
import { initEvidenceLedgerLab, recordExperiment } from './evidenceLedgerLab.js';
import { runChecks as runLedgerChecks } from './evidenceLedger.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const fmt = (value, digits = 4) => Number.isFinite(value) ? value.toFixed(digits) : '—';
const COLORS = ['#38d6c4', '#79a7ff', '#b99af4', '#ef8c8c', '#f2b84b', '#77c98d', '#e595c5'];
const SETTINGS_KEY = 'qrt-dashboard-settings-v1';
const ALL_PROJECT_FILES = { ...PROJECT_FILES, ...EXTENDED_PROJECT_FILES, ...STATE_TRANSITION_PROJECT_FILES, ...COPS_PROJECT_FILES, ...ANALYTICS_PROJECT_FILES, ...OPPOSITE_PROJECT_FILES };

let solution = null;
let selectedState = 0;
let calibration = { a: 1, b: 0, r2: 1 };
let calPoints = [{ sim: 0, real: 0 }, { sim: 1, real: 1 }, { sim: 2, real: 2 }];
let noisyDensity = null;
let noiseKey = '';
let lastDetails = null;
let solveToken = 0;
let toastTimer;
let moduleSettings = { tunnelling: null, computing: null, field: null, sensors: null, transitions: null, cops: null, alchemy: null, entanglement: null, opposite: null };
const loadModule = name => moduleSettings[name];
const saveModule = (name, value) => { moduleSettings[name] = { ...moduleSettings[name], ...value }; saveSettings(); };

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

function params() {
  return { L: Number($('paramL').value), omega: Number($('paramOmega').value), V0: Number($('paramV0').value), a: Number($('paramA').value) };
}

function noiseSettings() {
  return { type: $('noiseType').value, strength: Number($('noiseSigma').value) };
}

function syncParamVisibility() {
  const type = $('potentialSel').value;
  $('ctlL').hidden = !['well', 'finitewell'].includes(type);
  $('ctlOmega').hidden = type !== 'harmonic';
  $('ctlV0').hidden = !['barrier', 'finitewell', 'doublewell'].includes(type);
  $('ctlA').hidden = type !== 'barrier';
}

function bindRange(id, output, digits = 1, resolve = false) {
  $(id).addEventListener('input', () => { $(output).textContent = Number($(id).value).toFixed(digits); });
  if (resolve) $(id).addEventListener('change', runSolve);
}

bindRange('paramL', 'outL', 1, true);
bindRange('paramOmega', 'outOmega', 1, true);
bindRange('paramV0', 'outV0', 1, true);
bindRange('paramA', 'outA', 1, true);

document.querySelectorAll('.tab').forEach(button => {
  button.addEventListener('click', () => {
    switchDashboardPage(button.dataset.tab);
    if (button.dataset.tab === 'mapper') drawPhase();
    if (button.dataset.tab === 'simreal') drawNoise();
    if (button.dataset.tab === 'fields') renderField();
  });
});
$('potentialSel').addEventListener('change', () => { syncParamVisibility(); runSolve(); });
$('solveBtn').addEventListener('click', runSolve);
$('nGrid').addEventListener('change', runSolve);
$('nStates').addEventListener('change', runSolve);
$('stateSel').addEventListener('change', () => {
  selectedState = Number($('stateSel').value || 0);
  noisyDensity = null;
  renderField();
  drawWaves(); renderEnergyTable(); renderObservables(); drawNoise(); refreshOverview();
});

async function runSolve() {
  const token = ++solveToken;
  $('solveBtn').disabled = true;
  $('bootStatus').textContent = t('app.solving');
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (token !== solveToken) return;
  const started = performance.now();
  try {
    const type = $('potentialSel').value;
    const p = params();
    const nStates = Number($('nStates').value);
    $('overviewStates').value = String(nStates);
    solution = solveSchrodinger(type, p, Number($('nGrid').value), nStates);
    if (!solution.energies.length || !solution.wavefuncs.length) throw new Error('Empty solution');
    selectedState = Math.min(selectedState, solution.energies.length - 1);
    const selector = $('stateSel');
    selector.replaceChildren();
    solution.energies.forEach((energy, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = `n = ${index + 1}   E = ${fmt(energy, 5)}`;
      selector.appendChild(option);
    });
    selector.value = String(selectedState);
    const allObservables = solution.wavefuncs.map(psi => observables(solution.x, psi, solution.dx));
    const analytic = analyticEnergies(type, p, solution.energies.length);
    lastDetails = {
      potential: type, timestamp: Date.now(), duration: performance.now() - started,
      analytic, observables: allObservables, norm: allObservables[selectedState].norm
    };
    noisyDensity = null;
    $('analyticNote').textContent = analytic.length
      ? t('solver.analytic', { values: analytic.map(value => fmt(value, 4)).join(', ') })
      : t('solver.noAnalytic');
    drawWaves(); renderEnergyTable(); renderObservables(); drawNoise(); refreshOverview();
    resetTimeLab();
    renderField();
    saveSettings();
    try {
      await recordExperiment({
        module: 'quantum-solver',
        modelType: 'computation',
        equation: '-ħ²/2m ψ″ + V(x)ψ = Eψ (finite difference, natural units)',
        inputs: { potential: type, ...p, grid: Number($('nGrid').value), states: nStates },
        seed: null,
        result: { energies: solution.energies.slice(0, 5).map(value => Number(value.toFixed(8))), norm: lastDetails.norm },
        uncertainty: { note: 'discretisation error shown against analytic cases in the energy table' },
        status: 'CHECKED'
      });
    } catch (error) {
      console.warn('Solver receipt could not be recorded', error);
    }
  } catch (error) {
    console.error(error);
    $('energyTableWrap').textContent = t('solver.error');
    toast(t('solver.error'));
  } finally {
    if (token === solveToken) {
      $('solveBtn').disabled = false;
      $('bootStatus').textContent = t('app.ready');
    }
  }
}

function refreshOverview() {
  if (!solution || !lastDetails) return;
  setCalibrationFit(calibration);
  updateOverview(solution, selectedState, { ...calibration, points: calPoints }, noiseSettings(), {
    ...lastDetails, norm: observables(solution.x, solution.wavefuncs[selectedState], solution.dx).norm
  });
}

function renderTable(target, headers, rows, selected = -1) {
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  headers.forEach(text => { const th = document.createElement('th'); th.textContent = text; headRow.appendChild(th); });
  thead.appendChild(headRow); table.appendChild(thead);
  const tbody = document.createElement('tbody');
  rows.forEach((values, index) => {
    const row = document.createElement('tr');
    if (index === selected) row.className = 'sel';
    values.forEach(value => { const cell = document.createElement('td'); cell.textContent = String(value); row.appendChild(cell); });
    tbody.appendChild(row);
  });
  table.appendChild(tbody); target.replaceChildren(table);
}

function renderEnergyTable() {
  if (!solution || !lastDetails) return;
  const rows = solution.energies.map((energy, index) => {
    const analytic = lastDetails.analytic[index];
    const error = analytic ? Math.abs(energy - analytic) / Math.abs(analytic) * 100 : null;
    return [index + 1, fmt(energy, 5), analytic ? fmt(analytic, 5) : '—', error === null ? '—' : `${fmt(error, 2)}%`];
  });
  renderTable($('energyTableWrap'), [t('overview.state'), t('solver.numeric'), t('solver.analyticColumn'), t('solver.errorColumn')], rows, selectedState);
}

function renderObservables() {
  if (!solution) return;
  const psi = solution.wavefuncs[selectedState];
  const o = observables(solution.x, psi, solution.dx);
  const { a, b } = calibration;
  const unit = $('siUnit').value;
  const unitMetres = { m: 1, nm: 1e-9, 'µm': 1e-6 }[unit] ?? 1;
  const lengthMetres = Math.abs(a) * unitMetres;
  const hbar = 1.054571817e-34;
  const momentumScale = lengthMetres > 0 ? hbar / lengthMetres : NaN;
  const physical = value => Number.isFinite(value) ? value.toExponential(4) : '—';
  const rows = [
    ['⟨x⟩', fmt(o.ex, 5), `${fmt(a * o.ex + b, 5)} ${unit}`],
    ['Δx', fmt(o.dx, 5), `${fmt(Math.abs(a) * o.dx, 5)} ${unit}`],
    ['⟨p⟩', fmt(o.ep, 5), `${physical(o.ep * momentumScale)} kg·m/s`],
    ['Δp', fmt(o.dp, 5), `${physical(o.dp * momentumScale)} kg·m/s`],
    ['Δx·Δp', fmt(o.uncertainty, 5), `${physical(o.uncertainty * hbar)} J·s`],
    ['⟨x²⟩', fmt(o.ex2, 5), `${fmt(a * a * o.ex2 + 2 * a * b * o.ex + b * b, 5)} ${unit}²`]
  ];
  renderTable($('obsTable'), [t('map.observable'), t('map.natural'), t('map.calibrated')], rows);
  $('obsResult').textContent = t('map.result', {
    state: selectedState + 1, energy: fmt(solution.energies[selectedState], 5), norm: fmt(o.norm, 6),
    a: a.toExponential(3), b: b.toExponential(3), r2: fmt(calibration.r2, 4)
  });
}

function axes(ctx, width, height, pad) {
  ctx.strokeStyle = '#314458'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, height - pad.b); ctx.lineTo(width - pad.r, height - pad.b); ctx.stroke();
}

function drawWaves() {
  if (!solution) return;
  const canvas = $('waveCanvas'), ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, pad = { l: 48, r: 18, t: 20, b: 38 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  ctx.clearRect(0, 0, W, H);
  const { x, wavefuncs, Vals, energies } = solution;
  const X = index => pad.l + index / (x.length - 1) * plotW;
  let vMax = 0, psiMax = 0;
  Vals.forEach(value => { if (value < 200) vMax = Math.max(vMax, value); });
  wavefuncs.forEach(psi => psi.forEach(value => { psiMax = Math.max(psiMax, Math.abs(value)); }));
  const eMax = Math.max(...energies);
  const vScaleMax = Math.max(vMax, eMax * 1.4, 1);
  const Yv = value => H - pad.b - Math.min(value, vScaleMax) / vScaleMax * plotH * .38;
  axes(ctx, W, H, pad);
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace';
  ctx.fillText(t('solver.xAxis'), W - 55, H - 12);
  ctx.fillText(x[0].toFixed(1), pad.l, H - 12);
  ctx.fillText(x[x.length - 1].toFixed(1), W - pad.r - 35, H - 12);
  ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 2.5; ctx.beginPath();
  Vals.forEach((value, index) => { const px = X(index), py = Yv(value); if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
  ctx.stroke();
  const waveH = plotH * .52;
  wavefuncs.forEach((psi, state) => {
    const baseline = pad.t + (state + .5) * waveH / wavefuncs.length;
    const amplitude = waveH / wavefuncs.length * .38;
    ctx.strokeStyle = COLORS[state % COLORS.length]; ctx.lineWidth = state === selectedState ? 3 : 1.4;
    ctx.globalAlpha = state === selectedState ? 1 : .58; ctx.beginPath();
    psi.forEach((value, index) => {
      const py = baseline - value / (psiMax || 1) * amplitude;
      if (index === 0) ctx.moveTo(X(index), py); else ctx.lineTo(X(index), py);
    });
    ctx.stroke(); ctx.globalAlpha = 1;
  });
  const psi = wavefuncs[selectedState];
  ctx.strokeStyle = '#91a4b7'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]); ctx.beginPath();
  psi.forEach((value, index) => {
    const py = H - pad.b - value * value / (psiMax * psiMax || 1) * plotH * .34;
    if (index === 0) ctx.moveTo(X(index), py); else ctx.lineTo(X(index), py);
  });
  ctx.stroke(); ctx.setLineDash([]);
}

function renderCalRows() {
  const wrap = $('calRows'); wrap.replaceChildren();
  calPoints.forEach((point, index) => {
    const row = document.createElement('div'); row.className = 'calRow';
    const fields = [['sim', 'cal.simValue'], ['real', 'cal.realValue']].map(([key, labelKey]) => {
      const wrapper = document.createElement('div');
      const label = document.createElement('label'); label.textContent = t(labelKey); label.htmlFor = `cal-${key}-${index}`;
      const input = document.createElement('input'); input.id = label.htmlFor; input.type = 'number'; input.step = 'any'; input.value = point[key];
      input.addEventListener('input', () => { calPoints[index][key] = Number(input.value) || 0; updateCalibration(); });
      wrapper.append(label, input); return wrapper;
    });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'iconBtn'; remove.textContent = '×';
    remove.setAttribute('aria-label', t('cal.remove')); remove.disabled = calPoints.length <= 1;
    remove.addEventListener('click', () => { calPoints.splice(index, 1); renderCalRows(); saveSettings(); });
    row.append(...fields, remove); wrap.appendChild(row);
  });
  updateCalibration();
}

function updateCalibration() {
  try {
    calibration = calibrate(calPoints.map(point => point.sim), calPoints.map(point => point.real));
    $('calResult').textContent = t('cal.result', {
      a: calibration.a.toExponential(5), b: calibration.b.toExponential(5), unit: $('siUnit').value,
      r2: fmt(calibration.r2, 5), count: calPoints.length
    });
    renderObservables(); refreshOverview(); saveSettings();
  } catch (error) {
    console.error(error); $('calResult').textContent = t('cal.error'); toast(t('cal.error'));
  }
}

$('addCalBtn').addEventListener('click', () => {
  const last = calPoints[calPoints.length - 1] || { sim: 0, real: 0 };
  calPoints.push({ sim: last.sim + 1, real: last.real + calibration.a }); renderCalRows(); saveSettings();
});
$('presetCalBtn').addEventListener('click', () => {
  calPoints = [{ sim: 0, real: 0 }, { sim: 1, real: 1 }, { sim: 2, real: 2 }, { sim: 5, real: 5 }];
  $('siUnit').value = 'nm'; renderCalRows(); saveSettings();
});
$('siUnit').addEventListener('change', () => { updateCalibration(); saveSettings(); });

$('noiseSigma').addEventListener('input', () => {
  $('outSigma').textContent = Number($('noiseSigma').value).toFixed(2);
  noisyDensity = null; refreshOverview(); saveSettings();
});
$('noiseSigma').addEventListener('change', () => drawNoise(true));
$('noiseType').addEventListener('change', () => { noisyDensity = null; drawNoise(true); refreshOverview(); saveSettings(); });
$('noiseBtn').addEventListener('click', () => drawNoise(true));

function drawNoise(force = false) {
  if (!solution) return;
  const settings = noiseSettings();
  const key = `${selectedState}-${settings.type}-${settings.strength}`;
  const clean = Array.from(solution.wavefuncs[selectedState], value => value * value);
  if (force || !noisyDensity || key !== noiseKey) {
    noisyDensity = addNoise(clean, settings.type, settings.strength, seededRandom(Number($('randomSeed')?.value || 42))); noiseKey = key;
  }
  const canvas = $('noiseCanvas'), ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, pad = { l: 48, r: 18, t: 20, b: 38 };
  ctx.clearRect(0, 0, W, H); axes(ctx, W, H, pad);
  const maxV = Math.max(...clean, ...noisyDensity) * 1.15 || 1;
  const X = index => pad.l + index / (clean.length - 1) * (W - pad.l - pad.r);
  const Y = value => H - pad.b - value / maxV * (H - pad.t - pad.b);
  [['#38d6c4', clean, 2.5], ['#ef8c8c', noisyDensity, 1.4]].forEach(([color, data, width]) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    data.forEach((value, index) => { if (index === 0) ctx.moveTo(X(index), Y(value)); else ctx.lineTo(X(index), Y(value)); }); ctx.stroke();
  });
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText(t('noise.legend'), pad.l + 8, pad.t + 15);
  const integrate = data => {
    let norm = 0, ex = 0;
    data.forEach((value, index) => { norm += value * solution.dx; ex += value * solution.x[index] * solution.dx; });
    return { norm, ex: norm ? ex / norm : 0 };
  };
  const cleanStats = integrate(clean), noisyStats = integrate(noisyDensity);
  $('noiseResult').textContent = t('noise.result', {
    clean: fmt(cleanStats.ex, 5), noisy: fmt(noisyStats.ex, 5), norm: fmt(noisyStats.norm, 4),
    model: settings.type, strength: settings.strength.toFixed(2)
  });
}

$('stepSize').addEventListener('input', () => {
  $('outStep').textContent = Number($('stepSize').value).toFixed(2); drawPhase(); saveSettings();
});
function drawPhase() {
  const dt = Number($('stepSize').value);
  const { sym, eul, eSym, eEul, e0 } = phaseTrajectories(dt, 500);
  const canvas = $('phaseCanvas'), ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, pad = { l: 48, r: 18, t: 20, b: 38 };
  ctx.clearRect(0, 0, W, H); axes(ctx, W, H, pad);
  const limit = 2.4;
  const X = q => pad.l + (q + limit) / (2 * limit) * (W - pad.l - pad.r);
  const Y = p => H - pad.b - (p + limit) / (2 * limit) * (H - pad.t - pad.b);
  ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(X(-limit), Y(0)); ctx.lineTo(X(limit), Y(0)); ctx.moveTo(X(0), Y(-limit)); ctx.lineTo(X(0), Y(limit)); ctx.stroke();
  const plot = (points, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.beginPath(); let drawing = false;
    points.forEach(point => {
      const px = X(point[0]), py = Y(point[1]);
      const inside = px >= pad.l && px <= W - pad.r && py >= pad.t && py <= H - pad.b;
      if (inside && drawing) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      drawing = inside;
    }); ctx.stroke();
  };
  plot(sym, '#38d6c4'); plot(eul, '#ef8c8c');
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText('q →', W - 50, H - 12); ctx.fillText('p ↑', 10, pad.t + 5);
  $('phaseResult').textContent = t('manifold.result', {
    e0: fmt(e0, 4), sym: fmt(eSym, 4), symDrift: fmt(Math.abs(eSym - e0) / e0 * 100, 3),
    euler: fmt(eEul, 4), eulerDrift: fmt(Math.abs(eEul - e0) / e0 * 100, 2), dt, steps: 500
  });
}

let currentFile = 'README.md';
function renderFileTree() {
  const wrap = $('fileTree'); wrap.replaceChildren();
  Object.keys(ALL_PROJECT_FILES).forEach(name => {
    const button = document.createElement('button'); button.type = 'button'; button.className = `fileBtn${name === currentFile ? ' active' : ''}`;
    button.textContent = name; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(name === currentFile));
    button.addEventListener('click', () => { currentFile = name; renderFileTree(); showFile(); }); wrap.appendChild(button);
  });
}
function showFile() { $('codeFileName').textContent = currentFile; $('codeView').textContent = ALL_PROJECT_FILES[currentFile]; $('copyMsg').textContent = ''; }
$('copyCodeBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(ALL_PROJECT_FILES[currentFile]);
    $('copyMsg').textContent = t('code.copied', { file: currentFile });
  } catch {
    $('copyMsg').textContent = t('code.copyFailed');
  }
});
$('downloadCodeBtn').addEventListener('click', () => {
  downloadBlob(new Blob([ALL_PROJECT_FILES[currentFile]], { type: 'text/plain;charset=utf-8' }), currentFile.split('/').pop());
  $('copyMsg').textContent = t('code.downloaded', { file: currentFile });
});
$('downloadProjectBtn').addEventListener('click', () => {
  try {
    downloadBlob(createProjectZip(ALL_PROJECT_FILES), 'quantum_reality_toolkit.zip');
    $('copyMsg').textContent = t('code.projectDownloaded');
  } catch (error) {
    console.error(error);
    $('copyMsg').textContent = t('code.projectFailed');
  }
});

$('runTestsBtn').addEventListener('click', async () => {
  $('runTestsBtn').disabled = true;
  try {
  const results = [];
  const run = (name, callback) => { try { results.push(callback()); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_infinite_well', () => {
    const sol = solveSchrodinger('well', { L: 1, omega: 1, V0: 5, a: .5 }, 200, 3);
    const analytic = [1, 2, 3].map(n => n * n * Math.PI * Math.PI / 2);
    const error = Math.max(...sol.energies.map((energy, index) => Math.abs(energy - analytic[index]) / analytic[index]));
    return { name: 'test_infinite_well', pass: error < .03, detail: t('tests.wellDetail', { actual: sol.energies.map(value => fmt(value, 3)).join(', '), expected: analytic.map(value => fmt(value, 3)).join(', '), error: (error * 100).toFixed(2) }) };
  });
  run('test_calibration', () => {
    const fit = calibrate([0, 1, 2, 3], [0, 1e-9, 2e-9, 3e-9]);
    return { name: 'test_calibration', pass: Math.abs(fit.a - 1e-9) / 1e-9 < 1e-6 && Math.abs(fit.b) < 1e-15, detail: t('tests.calDetail', { a: fit.a.toExponential(3), b: fit.b.toExponential(3) }) };
  });
  run('test_noise', () => {
    const noisy = addNoise(new Float64Array(20000).fill(1), 'gaussian', .05, seededRandom(42));
    const mean = noisy.reduce((sum, value) => sum + value, 0) / noisy.length;
    const sd = Math.sqrt(noisy.reduce((sum, value) => sum + (value - mean) ** 2, 0) / noisy.length);
    return { name: 'test_noise', pass: sd > .04 && sd < .06, detail: t('tests.noiseDetail', { sd: fmt(sd, 4) }) };
  });
  run('test_harmonic', () => {
    const sol = solveSchrodinger('harmonic', { L: 2, omega: 1, V0: 5, a: .5 }, 200, 3);
    const error = Math.max(...sol.energies.map((energy, index) => Math.abs(energy - (index + .5))));
    const norms = sol.wavefuncs.map(psi => observables(sol.x, psi, sol.dx).norm);
    return { name: 'test_harmonic', pass: error < .05 && norms.every(norm => Math.abs(norm - 1) < 1e-6), detail: t('tests.harmonicDetail', { actual: sol.energies.map(value => fmt(value, 3)).join(', '), norms: norms.map(value => fmt(value, 6)).join(', ') }) };
  });
  try {
    const x = Float64Array.from({ length: 201 }, (_, index) => -5 + index * .05);
    const psi = Array.from(x, value => ({ re: Math.exp(-value * value) * Math.cos(2 * value), im: Math.exp(-value * value) * Math.sin(2 * value) }));
    const o = observables(x, psi, .05);
    results.push({ name: 'test_complex_momentum', pass: Math.abs(o.ep - 2) < .02, detail: t('tests.momentumDetail', { actual: fmt(o.ep, 5), expected: '2.00000' }) });
  } catch (error) { results.push({ name: 'test_complex_momentum', pass: false, detail: String(error) }); }
  run('test_dirichlet_boundaries', () => {
    const sol = solveSchrodinger('harmonic', { L: 2, omega: 1, V0: 5, a: .5 }, 160, 2);
    const boundary = Math.abs(sol.wavefuncs[0][0]) + Math.abs(sol.wavefuncs[0][sol.x.length - 1]);
    return { name: 'test_dirichlet_boundaries', pass: boundary < 1e-12, detail: t('tests.boundaryDetail', { value: boundary.toExponential(2) }) };
  });
  results.push(...await Promise.all(runAdvancedChecks()));
  results.push(...runStateTransitionChecks());
  results.push(...runCOPSChecks());
  results.push(...runAlchemyChecks());
  results.push(...runAlchemyElementChecks());
  results.push(...runEntanglementChecks());
  results.push(...runEvidenceChecks());
  results.push(...runOppositeChecks());
  results.push(...runLedgerChecks());
  if (window.qrtPublisherChecks) results.push(...await window.qrtPublisherChecks());
  const wrap = $('testResults'); wrap.replaceChildren(); $('testsEmpty').hidden = true;
  const badge = document.createElement('p');
  badge.className = 'note';
  badge.textContent = `${t('app.title')} · v1.3.0 · ${location.origin}`;
  wrap.appendChild(badge);
  results.forEach(result => {
    const item = document.createElement('div'); item.className = `testItem ${result.pass ? 'pass' : 'fail'}`;
    const heading = document.createElement('strong'); heading.textContent = `${result.pass ? t('tests.pass') : t('tests.fail')}  ${result.name}`;
    const detail = document.createElement('p'); detail.textContent = result.detail; item.append(heading, detail); wrap.appendChild(item);
  });
  updateTestStat(results);
  const failedTests = results.filter(item => !item.pass);
  console.info('[QRT self-test]', { version: '1.3.0', host: location.hostname || 'local', passed: results.length - failedTests.length, failed: failedTests.length, total: results.length, failures: failedTests.map(item => item.name) });
  try {
    await recordExperiment({
      module: 'tests',
      modelType: 'computation',
      equation: `browser test suite v1.3.0 (${results.length} checks)`,
      inputs: { build: location.href, userAgent: navigator.userAgent.slice(0, 160) },
      seed: 130,
      result: { passed: results.filter(item => item.pass).length, failed: results.filter(item => !item.pass).length, total: results.length },
      uncertainty: { note: 'test assertions only; not a physical measurement' },
      status: results.every(item => item.pass) ? 'CHECKED' : 'REJECTED'
    });
  } catch (error) {
    console.warn('Test receipt could not be recorded', error);
  }
  } catch (error) {
    console.error(error);
    toast(t('app.error'));
  } finally {
    $('runTestsBtn').disabled = false;
  }
});

async function loadSettings() {
  try {
    const raw = await window.miniappsAI?.storage?.getItem(SETTINGS_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved !== 'object' || !saved) return;
    if (saved.potential && [...$('potentialSel').options].some(option => option.value === saved.potential)) $('potentialSel').value = saved.potential;
    ['paramL', 'paramOmega', 'paramV0', 'paramA', 'nGrid', 'nStates', 'siUnit', 'noiseType', 'noiseSigma', 'stepSize'].forEach(id => {
      const legacyKeys = { paramL: 'L', paramOmega: 'omega', paramV0: 'V0', paramA: 'a' };
      const value = saved[id] !== undefined ? saved[id] : saved[legacyKeys[id]];
      if (value === undefined) return;
      const element = $(id);
      if (element.tagName !== 'SELECT' || [...element.options].some(option => option.value === String(value))) {
        element.value = String(value);
      }
    });
    if (Array.isArray(saved.calPoints) && saved.calPoints.length && saved.calPoints.every(point => point && Number.isFinite(point.sim) && Number.isFinite(point.real))) calPoints = saved.calPoints;
    if (saved.modules && typeof saved.modules === 'object') moduleSettings = { ...moduleSettings, ...saved.modules };
    ['paramL', 'paramOmega', 'paramV0', 'paramA'].forEach(id => $(id).dispatchEvent(new Event('input')));
    $('noiseSigma').dispatchEvent(new Event('input')); $('stepSize').dispatchEvent(new Event('input'));
  } catch (error) { console.warn('Settings could not be loaded', error); }
}

async function saveSettings() {
  try {
    const settings = { potential: $('potentialSel').value, calPoints, modules: moduleSettings, paramL: $('paramL').value, paramOmega: $('paramOmega').value, paramV0: $('paramV0').value, paramA: $('paramA').value, nGrid: $('nGrid').value, nStates: $('nStates').value, siUnit: $('siUnit').value, noiseType: $('noiseType').value, noiseSigma: $('noiseSigma').value, stepSize: $('stepSize').value };
    await window.miniappsAI?.storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) { console.warn('Settings could not be saved', error); }
}

async function init() {
  await loadSettings();
  syncParamVisibility(); initDashboard(); renderCalRows(); renderFileTree(); showFile(); drawPhase();
  initTimeLab(() => solution, toast);
  initRealityBridge(() => ({ solution, calibration, potential: $('potentialSel').value, params: params() }), toast);
  initTunnelling(() => loadModule('tunnelling'), value => saveModule('tunnelling', value));
  initQuantumComputing(() => loadModule('computing'), value => saveModule('computing', value));
  initFieldLab(() => solution, () => selectedState, () => loadModule('field'), value => saveModule('field', value));
  initSensorLab(() => loadModule('sensors'), value => saveModule('sensors', value));
  initStateTransitionLab(() => loadModule('transitions'), value => saveModule('transitions', value));
  initControlLab(() => loadModule('cops'), value => saveModule('cops', value), toast);
  initAlchemyLab(() => loadModule('alchemy'), value => saveModule('alchemy', value));
  initEntanglementLab(() => loadModule('entanglement'), value => saveModule('entanglement', value));
  initOppositeLab(() => loadModule('opposite'), value => saveModule('opposite', value));
  await initEvidenceLedgerLab(toast);
  initAlchemyElementsLab(() => loadModule('alchemy'), value => saveModule('alchemy', value), toast);
  await runSolve();
  renderField();
  saveSettings();
  document.documentElement.dataset.appReady = 'true';
}

init().catch(error => {
  console.error(error); $('bootStatus').textContent = t('app.error'); toast(t('app.error'));
});
