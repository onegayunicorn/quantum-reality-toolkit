import {
  gibbsFreeEnergy, arrheniusRate, clausiusClapeyron, stokesVelocity,
  michaelisMenten, radioactiveDecay, nuclearBindingEnergy, stoichiometricYield,
  classifyQualities, normalizeTria, transmutationCandidates, simulateFMO
} from './alchemyEngine.js';
import { downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const number = id => Number($(id).value);
const fmt = (value, digits = 7) => Number.isFinite(value) ? Number(value.toPrecision(digits)).toString() : '—';
let latest = { equations: [], nuclear: null, symbolic: null, fmo: null };
let load = () => null, save = () => {};

const FIELDS = {
  gibbs: [['deltaH', 'alchemy.deltaH', 10000, 'J/mol'], ['deltaS', 'alchemy.deltaS', 20, 'J/(mol·K)'], ['temperature', 'alchemy.temperature', 300, 'K']],
  arrhenius: [['prefactor', 'alchemy.prefactor', 32000, 's⁻¹'], ['activation', 'alchemy.activation', 50000, 'J/mol'], ['temperature', 'alchemy.temperature', 298.15, 'K']],
  clausius: [['pressure', 'alchemy.pressure', 101325, 'Pa'], ['t1', 'alchemy.t1', 300, 'K'], ['t2', 'alchemy.t2', 310, 'K'], ['enthalpy', 'alchemy.enthalpy', 40000, 'J/mol']],
  stokes: [['radius', 'alchemy.radius', 0.000001, 'm'], ['particleDensity', 'alchemy.particleDensity', 2000, 'kg/m³'], ['fluidDensity', 'alchemy.fluidDensity', 1000, 'kg/m³'], ['viscosity', 'alchemy.viscosity', 0.001, 'Pa·s']],
  michaelis: [['vmax', 'alchemy.vmax', 12, 'rate'], ['km', 'alchemy.km', 2, 'concentration'], ['substrate', 'alchemy.substrate', 2, 'concentration']],
  decay: [['atoms', 'alchemy.atoms', 1000, 'atoms'], ['halfLife', 'alchemy.halfLifeSeconds', 230904, 's'], ['elapsedSeconds', 'alchemy.elapsedSeconds', 230904, 's']]
};

function renderFields() {
  const wrap = $('alchemyInputs'); wrap.replaceChildren();
  for (const [id, labelKey, value, unit] of FIELDS[$('alchemyEquation').value]) {
    const label = document.createElement('label'); label.htmlFor = `alchemy-${id}`; label.textContent = `${t(labelKey)} (${unit})`;
    const input = document.createElement('input'); input.id = label.htmlFor; input.type = 'number'; input.step = 'any'; input.value = String(value);
    wrap.append(label, input);
  }
}
const values = () => Object.fromEntries(FIELDS[$('alchemyEquation').value].map(([id]) => [id, Number($(`alchemy-${id}`).value)]));

function solveEquation() {
  try {
    const kind = $('alchemyEquation').value, v = values(); let result;
    if (kind === 'gibbs') result = { deltaG_J_per_mol: gibbsFreeEnergy(v.deltaH, v.deltaS, v.temperature), spontaneous: gibbsFreeEnergy(v.deltaH, v.deltaS, v.temperature) < 0 };
    if (kind === 'arrhenius') result = { rate: arrheniusRate(v.prefactor, v.activation, v.temperature), units: 'same as prefactor' };
    if (kind === 'clausius') result = { finalPressure_Pa: clausiusClapeyron(v.pressure, v.t1, v.t2, v.enthalpy) };
    if (kind === 'stokes') result = stokesVelocity(v.radius, v.particleDensity, v.fluidDensity, v.viscosity);
    if (kind === 'michaelis') result = { rate: michaelisMenten(v.vmax, v.km, v.substrate) };
    if (kind === 'decay') result = radioactiveDecay(v.atoms, v.halfLife, v.elapsedSeconds);
    latest.equations = latest.equations.filter(item => item.kind !== kind);
    latest.equations.push({ kind, inputs: v, result });
    $('alchemyResult').textContent = JSON.stringify(result, null, 2);
    persist();
  } catch (error) { $('alchemyResult').textContent = t('alchemy.error', { message: error.message }); }
}

function runFmo() {
  const button = $('fmoRunBtn'); button.disabled = true; button.textContent = t('alchemy.running'); $('fmoResult').textContent = t('alchemy.running');
  setTimeout(() => {
    try {
      const config = { initialSite: Number($('fmoInitial').value), dephasing: number('fmoDephasing'), sinkRate: number('fmoSink'), duration: number('fmoDuration'), dt: number('fmoDt') };
      latest.fmo = simulateFMO(config); drawFmo(latest.fmo);
      const f = latest.fmo.final;
      $('fmoResult').textContent = t('alchemy.fmoResult', { efficiency: (100 * f.sink).toFixed(4), trace: latest.fmo.traceError.toExponential(3), purity: f.normalizedPurity.toFixed(6), entropy: f.entropy === null ? '—' : f.entropy.toFixed(5), steps: latest.fmo.steps });
      persist();
    } catch (error) { latest.fmo = null; $('fmoResult').textContent = t('alchemy.error', { message: error.message }); clearCanvas($('fmoCanvas')); }
    finally { button.disabled = false; button.textContent = t('alchemy.runFmo'); }
  }, 30);
}

function clearCanvas(canvas) { canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); }
function drawFmo(result) {
  const canvas = $('fmoCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, pad = { l: 55, r: 20, t: 25, b: 45 };
  ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, H - pad.b); ctx.lineTo(W - pad.r, H - pad.b); ctx.stroke();
  const colors = ['#38d6c4', '#79a7ff', '#f2b84b', '#ef8c8c', '#b99af4', '#77c98d', '#e595c5'];
  const maxTime = result.duration;
  for (let site = 0; site < 7; site++) {
    ctx.strokeStyle = colors[site]; ctx.lineWidth = site === 2 ? 2.5 : 1.5; ctx.beginPath();
    result.history.forEach((point, index) => {
      const x = pad.l + point.t / maxTime * (W - pad.l - pad.r), y = H - pad.b - Math.max(0, point.populations[site]) * (H - pad.t - pad.b);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }); ctx.stroke();
  }
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText(t('alchemy.timeAxis'), W - 90, H - 12); ctx.fillText(t('alchemy.populationAxis'), 8, 16);
}

function calculateNuclear() {
  try {
    const binding = nuclearBindingEnergy(number('nuclearZ'), number('nuclearA'), number('nuclearMass'));
    const decay = radioactiveDecay(1, number('isotopeHalfLife') * 3600, number('isotopeTime') * 3600);
    const parentMass = 196.967213713, daughterMass = 196.966568812, qValue = (parentMass - daughterMass) * 931.49410242;
    latest.nuclear = { binding, hg197: { halfLifeHours: number('isotopeHalfLife'), elapsedHours: number('isotopeTime'), remainingFraction: decay.remaining, daughterFraction: decay.daughter, activityPerInitialAtom: decay.activity, electronCaptureQMeV: qValue, parentMassU: parentMass, daughterMassU: daughterMass } };
    $('nuclearResult').textContent = JSON.stringify(latest.nuclear, null, 2); persist();
  } catch (error) { $('nuclearResult').textContent = t('alchemy.error', { message: error.message }); }
}

function convertSymbolic() {
  try {
    const qualities = classifyQualities(number('qualityHot'), number('qualityWet'));
    const tria = normalizeTria(number('triaSulfur'), number('triaMercury'), number('triaSalt'));
    latest.symbolic = { qualities, tria, pathway: transmutationCandidates(80, 79), disclaimer: t('alchemy.symbolicDisclaimer') };
    $('symbolicResult').textContent = JSON.stringify(latest.symbolic, null, 2); persist();
  } catch (error) { $('symbolicResult').textContent = t('alchemy.error', { message: error.message }); }
}

function convertStoichiometry() {
  try {
    const result = { theoreticalYieldGrams: stoichiometricYield(number('converterMass'), number('converterReactantMm'), number('converterProductMm'), number('converterReactantCoeff'), number('converterProductCoeff')) };
    latest.converter = result;
    $('converterResult').textContent = JSON.stringify(result, null, 2);
    persist();
  } catch (error) { $('converterResult').textContent = t('alchemy.error', { message: error.message }); }
}

function persist() {
  try {
    const compact = { ...latest, fmo: latest.fmo ? { ...latest.fmo, history: latest.fmo.history.filter((_, index) => index % 10 === 0 || index === latest.fmo.history.length - 1).slice(-401) } : null };
    save({ latest: compact, controls: { equation: $('alchemyEquation').value, fmoInitial: $('fmoInitial').value, fmoDephasing: $('fmoDephasing').value, fmoSink: $('fmoSink').value, fmoDuration: $('fmoDuration').value, fmoDt: $('fmoDt').value } });
  } catch (error) { console.warn('Alchemy settings could not be saved', error); }
}

function exportJson() {
  const payload = { format: 'qrt-alchemy-audit-v1', created: new Date().toISOString(), physicalEquations: 'SI unless field names state otherwise', symbolicMappingsArePhysicalClaims: false, ...latest };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'alchemy_results.json');
  $('alchemyExportStatus').textContent = t('alchemy.exported');
}
function exportFmo() {
  if (!latest.fmo) { $('alchemyExportStatus').textContent = t('alchemy.noFmo'); return; }
  const rows = ['time_ps,site_1,site_2,site_3,site_4,site_5,site_6,site_7,trace,sink,purity'];
  latest.fmo.history.forEach(point => rows.push([point.t, ...point.populations, point.trace, point.sink, point.purity].join(',')));
  downloadBlob(new Blob([rows.join('\n')], { type: 'text/csv' }), 'fmo_lindblad.csv'); $('alchemyExportStatus').textContent = t('alchemy.exported');
}

export function initAlchemyLab(loadSettings, saveSettings) {
  load = loadSettings; save = saveSettings;
  const restored = load();
  if (restored?.controls) for (const [id, value] of Object.entries(restored.controls)) if ($(id)) $(id).value = String(value);
  if (restored?.latest && typeof restored.latest === 'object') latest = { ...latest, ...restored.latest };
  renderFields(); $('alchemyEquation').addEventListener('change', renderFields);
  $('alchemySolveBtn').addEventListener('click', solveEquation); $('fmoRunBtn').addEventListener('click', runFmo);
  $('nuclearBtn').addEventListener('click', calculateNuclear); $('isotopeBtn').addEventListener('click', calculateNuclear);
  $('qualityBtn').addEventListener('click', convertSymbolic); $('triaBtn').addEventListener('click', convertSymbolic);
  $('converterBtn').addEventListener('click', convertStoichiometry);
  $('alchemyExportBtn').addEventListener('click', exportJson); $('alchemyFmoCsvBtn').addEventListener('click', exportFmo);
  if (latest.fmo) drawFmo(latest.fmo);
}
