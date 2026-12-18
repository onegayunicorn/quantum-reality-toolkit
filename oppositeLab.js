import { REAL_CONSTANTS, OPPOSITE_CONSTANTS, gravityTrajectory, schrodinger1D, waveStatistics, barrierComparison, validateDivergences } from './oppositeEngine.js';
import { downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const number = id => Number($(id).value);
const fmt = (value, digits = 6) => Number.isFinite(value) ? Number(value.toPrecision(digits)).toString() : '—';
let latest = null, load = () => null, save = () => {};

function options() {
  return {
    gravity: { centralMass: number('oppCentralMass'), testMass: number('oppTestMass'), x0: number('oppX0'), v0: number('oppV0'), dt: number('oppDt'), steps: number('oppSteps'), softening: number('oppSoftening'), massRule: $('oppMassRule').value, speedScale: number('oppSpeedScale') },
    wave: { xMin: -10, xMax: 10, nx: number('oppGrid'), duration: number('oppDuration'), steps: number('oppWaveSteps'), x0: number('oppPacketX'), p0: number('oppMomentum'), sigma: number('oppSigma'), hbarScale: number('oppHbarScale') },
    barrier: { height: number('oppBarrierHeight'), width: number('oppBarrierWidth'), energy: number('oppBarrierEnergy') }
  };
}

function controls() {
  const ids = ['oppCentralMass','oppTestMass','oppX0','oppV0','oppDt','oppSteps','oppSoftening','oppMassRule','oppSpeedScale','oppGrid','oppDuration','oppWaveSteps','oppPacketX','oppMomentum','oppSigma','oppHbarScale','oppBarrierHeight','oppBarrierWidth','oppBarrierEnergy'];
  return Object.fromEntries(ids.map(id => [id, $(id).value]));
}
function restoreControls(saved) {
  if (!saved) return;
  for (const [id, value] of Object.entries(saved)) if ($(id) && ['INPUT','SELECT'].includes($(id).tagName)) $(id).value = String(value);
}
function persist() {
  try {
    // Persist settings and compact diagnostics, never full wavefunction frames.
    const compact = latest ? { format: latest.format, created: latest.created, input: latest.input,
      summary: { realFinalX: latest.real.gravity.rows.at(-1).x, oppositeFinalX: latest.opposite.gravity.rows.at(-1).x,
        realFinalSigma: latest.realStats.at(-1).sigma, oppositeFinalSigma: latest.oppositeStats.at(-1).sigma,
        normDrift: latest.opposite.wave.maxNormDrift, energyDrift: latest.opposite.wave.maxEnergyDrift,
        baselineBarrier: latest.real.barrier.baseline, oppositeBarrier: latest.opposite.barrier.counterfactual },
      gravityValidation: { ...latest.gravityValidation, rows: latest.gravityValidation.rows.filter((_, index) => index % 10 === 0 || index === latest.gravityValidation.rows.length - 1).slice(-501) },
      waveValidation: { ...latest.waveValidation, rows: latest.waveValidation.rows.filter((_, index) => index % 4 === 0 || index === latest.waveValidation.rows.length - 1).slice(-101) },
      audit: latest.audit
    } : null;
    save({ controls: controls(), latest: compact });
  } catch (error) { console.warn('Opposite lab settings could not be saved', error); }
}

function runComparison() {
  const button = $('oppRunBtn'); button.disabled = true; $('oppResult').textContent = t('opposite.running');
  setTimeout(() => {
    try {
      const input = options(), real = {}, opposite = {};
      real.gravity = gravityTrajectory(input.gravity, REAL_CONSTANTS); opposite.gravity = gravityTrajectory(input.gravity, OPPOSITE_CONSTANTS);
      real.wave = schrodinger1D({ ...input.wave, hbarScale: 1 }, REAL_CONSTANTS); opposite.wave = schrodinger1D(input.wave, OPPOSITE_CONSTANTS);
      real.barrier = barrierComparison(input.barrier.height, input.barrier.width, input.barrier.energy, false);
      opposite.barrier = barrierComparison(input.barrier.height, input.barrier.width, input.barrier.energy, OPPOSITE_CONSTANTS.enableQuantumTunnelling);
      const realStats = waveStatistics(real.wave), oppositeStats = waveStatistics(opposite.wave);
      const gravityValidation = validateDivergences(real.gravity.rows.map(row => row.x), opposite.gravity.rows.map(row => row.x));
      const waveValidation = validateDivergences(realStats.map(row => row.sigma), oppositeStats.map(row => row.sigma));
      latest = { format: 'qrt-opposite-reality-v1', created: new Date().toISOString(), input, real, opposite, realStats, oppositeStats, gravityValidation, waveValidation,
        audit: { physicalUniverseClaim: false, rawInvertedHSubstituted: false, baselineConstantsMutated: false, negativeCMeansBackwardTime: false } };
      $('oppResult').textContent = t('opposite.result', { realX: fmt(real.gravity.rows.at(-1).x), oppositeX: fmt(opposite.gravity.rows.at(-1).x), realSigma: fmt(realStats.at(-1).sigma), oppositeSigma: fmt(oppositeStats.at(-1).sigma), norm: opposite.wave.maxNormDrift.toExponential(2), energy: opposite.wave.maxEnergyDrift.toExponential(2) });
      $('oppBarrierResult').textContent = t('opposite.barrierResult', { baseline: fmt(real.barrier.baseline), opposite: fmt(opposite.barrier.counterfactual) });
      drawComparison(); renderTable(); persist();
    } catch (error) { latest = null; $('oppResult').textContent = t('opposite.error', { message: error.message }); clearPlots(); }
    finally { button.disabled = false; }
  }, 30);
}

function drawComparison() {
  if (!latest) return;
  drawSeries($('oppGravityCanvas'), latest.real.gravity.rows.map(row => row.x), latest.opposite.gravity.rows.map(row => row.x), t('opposite.positionAxis'));
  drawSeries($('oppWaveCanvas'), latest.realStats.map(row => row.sigma), latest.oppositeStats.map(row => row.sigma), t('opposite.sigmaAxis'));
}
function clearPlots() { for (const id of ['oppGravityCanvas','oppWaveCanvas']) $(id).getContext('2d').clearRect(0, 0, $(id).width, $(id).height); }
function drawSeries(canvas, real, opposite, yLabel) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, pad = { l: 58, r: 20, t: 28, b: 42 };
  ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, H - pad.b); ctx.lineTo(W - pad.r, H - pad.b); ctx.stroke();
  const values = [...real, ...opposite].filter(Number.isFinite); if (!values.length) return;
  let min = Math.min(...values), max = Math.max(...values); if (min === max) { min -= 1; max += 1; }
  const margin = (max - min) * .08; min -= margin; max += margin;
  const plot = (data, color) => { ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.beginPath(); data.forEach((value, index) => { const x = pad.l + index / Math.max(1, data.length - 1) * (W - pad.l - pad.r), y = H - pad.b - (value - min) / (max - min) * (H - pad.t - pad.b); if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke(); };
  plot(real, '#38d6c4'); plot(opposite, '#f2b84b');
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText(t('opposite.baseline'), pad.l + 8, pad.t + 4); ctx.fillStyle = '#f2b84b'; ctx.fillText(t('opposite.counterfactual'), pad.l + 115, pad.t + 4); ctx.fillStyle = '#91a4b7'; ctx.fillText(yLabel, 8, 16); ctx.fillText(t('opposite.sampleAxis'), W - 90, H - 12);
}
function renderTable() {
  const wrap = $('oppDivergenceTable'); wrap.replaceChildren();
  if (!latest) return;
  const table = document.createElement('table'), head = document.createElement('thead'), row = document.createElement('tr');
  for (const label of [t('opposite.sample'), t('opposite.baseline'), t('opposite.counterfactual'), t('opposite.difference')]) { const th = document.createElement('th'); th.textContent = label; row.appendChild(th); }
  head.appendChild(row); table.appendChild(head); const body = document.createElement('tbody');
  const stride = Math.max(1, Math.floor(latest.gravityValidation.rows.length / 12));
  latest.gravityValidation.rows.filter((_, index) => index % stride === 0 || index === latest.gravityValidation.rows.length - 1).forEach(item => {
    const tr = document.createElement('tr'); for (const value of [item.index, fmt(item.baseline), fmt(item.opposite), fmt(item.absoluteDifference)]) { const td = document.createElement('td'); td.textContent = String(value); tr.appendChild(td); } body.appendChild(tr);
  });
  table.appendChild(body); wrap.appendChild(table);
}
function exportCsv() {
  if (!latest) { $('oppExportStatus').textContent = t('opposite.noResults'); return; }
  const rows = ['model,sample,baseline,counterfactual,absolute_difference'];
  latest.gravityValidation.rows.forEach(row => rows.push(['gravity_x', row.index, row.baseline, row.opposite, row.absoluteDifference].join(',')));
  latest.waveValidation.rows.forEach(row => rows.push(['wave_sigma', row.index, row.baseline, row.opposite, row.absoluteDifference].join(',')));
  downloadBlob(new Blob([rows.join('\n')], { type: 'text/csv' }), 'opposite_reality_divergences.csv');
  downloadBlob(new Blob([JSON.stringify(latest, null, 2)], { type: 'application/json' }), 'opposite_reality_audit.json');
  $('oppExportStatus').textContent = t('opposite.exported');
}

export function initOppositeLab(loadSettings, saveSettings) {
  load = loadSettings; save = saveSettings;
  const restored = load(); restoreControls(restored?.controls);
  if (restored?.latest?.format === 'qrt-opposite-reality-v1') {
    latest = restored.latest;
    if (latest.real?.wave && latest.opposite?.wave) {
      $('oppResult').textContent = t('opposite.restored'); drawComparison(); renderTable();
    } else if (latest.summary) {
      const s = latest.summary;
      $('oppResult').textContent = t('opposite.restoredSummary', { realX: fmt(s.realFinalX), oppositeX: fmt(s.oppositeFinalX), realSigma: fmt(s.realFinalSigma), oppositeSigma: fmt(s.oppositeFinalSigma), norm: s.normDrift.toExponential(2), energy: s.energyDrift.toExponential(2) });
      $('oppBarrierResult').textContent = t('opposite.barrierResult', { baseline: fmt(s.baselineBarrier), opposite: fmt(s.oppositeBarrier) });
      renderTable();
    }
  }
  $('oppRunBtn').addEventListener('click', runComparison); $('oppExportBtn').addEventListener('click', exportCsv);
}
