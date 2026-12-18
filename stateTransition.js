// State Transition Lab: explicit FSM rules, bounded aggregation, Bell statistics,
// and hypothesis audits. No result here is presented as evidence of a new physical law.
import { seededRandom } from './solver.js';
import { createProjectZip, downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const CHSH_SETTINGS = [[0, Math.PI / 4], [0, 3 * Math.PI / 4], [Math.PI / 2, Math.PI / 4], [Math.PI / 2, 3 * Math.PI / 4]];
let provider = () => null;
let save = () => {};
let latest = null;
let rules = [];
let transitionLog = [];
let mirrorRows = [];
let currentState = 'ready';
let force = 1;
let density = 1;
let macroCells = 8;
let microPerCell = 2;
let meshVariant = 'aligned';
let visibility = .8;
let machineSteps = 100;
let machineSeed = 42;

export const DEFAULT_RULES = [
  { id: 'excite', from: 'ready', to: 'excited', requiredForce: 1, minimumForce: 0, weight: 1, enabled: true },
  { id: 'relax', from: 'excited', to: 'ready', requiredForce: 0, minimumForce: 0, weight: 1, enabled: true },
  { id: 'ionize', from: 'excited', to: 'ionized', requiredForce: 3, minimumForce: 2.5, weight: 0.5, enabled: true },
  { id: 'recombine', from: 'ionized', to: 'ready', requiredForce: 0, minimumForce: 0, weight: 1, enabled: true }
];

export function cloneRules(source = DEFAULT_RULES) {
  return source.map(rule => ({ ...rule }));
}

export function eligibleRules(state, appliedForce, ruleSet = rules) {
  if (!Number.isFinite(appliedForce) || appliedForce < 0) throw new Error('Force must be finite and non-negative.');
  return ruleSet.filter(rule => rule.enabled && rule.from === state && appliedForce >= rule.requiredForce && appliedForce >= rule.minimumForce);
}

export function chooseTransition(state, appliedForce, randomValue, ruleSet = rules) {
  const candidates = eligibleRules(state, appliedForce, ruleSet);
  if (!candidates.length) return null;
  if (!Number.isFinite(randomValue) || randomValue < 0 || randomValue >= 1) throw new Error('Random value must be in [0, 1).');
  const total = candidates.reduce((sum, rule) => sum + Math.max(0, Number(rule.weight) || 0), 0);
  if (!(total > 0)) throw new Error('Eligible rules need a positive total weight.');
  let target = Math.max(0, Math.min(1 - Number.EPSILON, randomValue)) * total;
  for (const rule of candidates) {
    target -= Math.max(0, Number(rule.weight) || 0);
    if (target < 0) return rule;
  }
  return candidates[candidates.length - 1];
}

export function applyTransition(state, appliedForce, randomValue, ruleSet = rules) {
  const rule = chooseTransition(state, appliedForce, randomValue, ruleSet);
  return rule ? { state: rule.to, rule: rule.id, from: state, force: appliedForce } : { state, rule: null, from: state, force: appliedForce };
}

export function runTransitionMachine(ruleSet, initialState, appliedForce, steps, seed) {
  if (!Number.isInteger(steps) || steps < 1 || steps > 100000) throw new Error('Steps must be an integer from 1 to 100000.');
  if (!ruleSet.some(rule => rule.from === initialState)) throw new Error('Initial state has no defined rules.');
  const random = seededRandom(seed);
  const counts = { [initialState]: 1 };
  const history = [{ step: 0, state: initialState, rule: 'initial', force: appliedForce }];
  let state = initialState, blocked = 0;
  for (let step = 1; step <= steps; step++) {
    const result = applyTransition(state, appliedForce, random(), ruleSet);
    if (!result.rule) { blocked++; history.push({ step, ...result }); continue; }
    state = result.state;
    counts[state] = (counts[state] || 0) + 1;
    history.push({ step, ...result });
  }
  return { initialState, appliedForce, steps, seed, finalState: state, counts, blocked, history };
}

export function aggregateGrid(values, microPerCell = 2, density = 1) {
  if (!Array.isArray(values) || !values.length || values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Grid densities must be finite and non-negative.');
  if (!Number.isInteger(microPerCell) || microPerCell < 1 || microPerCell > 64) throw new Error('Aggregation factor must be from 1 to 64.');
  if (!Number.isFinite(density) || density <= 0) throw new Error('Density must be positive.');
  const size = Math.ceil(values.length / microPerCell), coarse = [];
  for (let cell = 0; cell < size; cell++) {
    let sum = 0;
    const count = Math.min(microPerCell, values.length - cell * microPerCell);
    for (let j = 0; j < count; j++) sum += values[cell * microPerCell + j];
    coarse.push(sum * density);
  }
  const fineTotal = values.reduce((sum, value) => sum + value, 0), coarseTotal = coarse.reduce((sum, value) => sum + value, 0);
  const roundTrip = coarse.flatMap((value, cell) => Array(Math.min(microPerCell, values.length - cell * microPerCell)).fill(value / density / Math.min(microPerCell, values.length - cell * microPerCell)));
  return { coarse, size, density, fineTotal, coarseTotal, retained: 0, roundTripError: Math.max(...values.map((value, i) => Math.abs(value - roundTrip[i]))) };
}

export function mirrorMesh(values, variant = 'aligned') {
  if (!Array.isArray(values) || values.length < 2 || values.some(value => !Number.isFinite(value))) throw new Error('A finite mesh is required.');
  const reflected = [...values].reverse();
  const compared = variant === 'offset' ? values.slice(1) : values;
  const reference = variant === 'offset' ? reflected.slice(0, -1) : reflected;
  const errors = compared.map((value, i) => Math.abs(value - reference[i]));
  const scale = Math.max(1e-15, ...values.map(value => Math.abs(value)));
  const integrity = Math.max(0, 1 - errors.reduce((sum, error) => sum + error, 0) / (compared.length * scale));
  return { integrity, maxError: Math.max(...errors), meanError: errors.reduce((sum, error) => sum + error, 0) / errors.length, pass: integrity >= .8, variant };
}

export function localHiddenVariableShot(angleA, angleB, lambda) {
  const a = Math.cos(angleA - lambda) >= 0 ? 1 : -1;
  const b = Math.cos(angleB - lambda) >= 0 ? -1 : 1;
  return { a, b, product: a * b };
}

export function quantumCorrelation(angleA, angleB) {
  return -Math.cos(angleA - angleB);
}

export function chshFromCorrelations(correlations) {
  return correlations[0] - correlations[1] + correlations[2] + correlations[3];
}

export function runBellExperiment(model, shots, seed, coupling = 0) {
  if (!['local', 'quantum', 'signal', 'density'].includes(model)) throw new Error('Unknown Bell model.');
  if (!Number.isInteger(shots) || shots < 100 || shots > 100000) throw new Error('Shots must be from 100 to 100000.');
  if (!Number.isInteger(seed) || seed < 1 || seed > 999999 || !Number.isFinite(coupling)) throw new Error('Seed must be from 1 to 999999 and coupling must be finite.');
  const random = seededRandom(seed), rows = [];
  for (const [a, b] of CHSH_SETTINGS) {
    let sum = 0, bobPlus = 0, alicePlus = 0;
    for (let shot = 0; shot < shots; shot++) {
      const lambda = random() * 2 * Math.PI;
      let product, outcomeB;
      if (model === 'quantum') {
        const pSame = (1 + quantumCorrelation(a, b)) / 2;
        const same = random() < pSame;
        const outcomeA = random() < .5 ? -1 : 1;
        outcomeB = same ? outcomeA : -outcomeA;
        product = outcomeA * outcomeB;
        alicePlus += outcomeA === 1 ? 1 : 0;
      } else {
        const local = localHiddenVariableShot(a, b, lambda);
        product = local.product;
        outcomeB = local.b;
        alicePlus += local.a === 1 ? 1 : 0;
        if (model === 'signal') {
          // Deliberately nonlocal toy: Bob's angle depends on Alice's outcome.
          // This permits communication and is not a proposed physical mechanism.
          const shifted = localHiddenVariableShot(a, b + coupling * local.a, lambda);
          outcomeB = shifted.b; product = local.a * outcomeB;
        }
        if (model === 'density') {
          // Proposed density patch: sign responses make positive density
          // rescaling inert; only the small lambda drift can act.
          const perturbation = coupling * local.a * Math.sin(a);
          const updatedLambda = (lambda + .05 * perturbation) % (2 * Math.PI);
          const shifted = localHiddenVariableShot(a, b, updatedLambda);
          outcomeB = shifted.b; product = local.a * outcomeB;
        }
      }
      sum += product; bobPlus += outcomeB === 1 ? 1 : 0;
    }
    rows.push({ a, b, correlation: sum / shots, standardError: Math.sqrt(Math.max(0, 1 - (sum / shots) ** 2) / shots), bobPlus: bobPlus / shots, alicePlus: alicePlus / shots, shots });
  }
  const correlations = rows.map(row => row.correlation), S = chshFromCorrelations(correlations);
  const quantumRows = CHSH_SETTINGS.map(([a, b]) => quantumCorrelation(a, b));
  const quantumS = chshFromCorrelations(quantumRows);
  const marginalsDiffer = Math.abs(rows[0].bobPlus - rows[2].bobPlus) + Math.abs(rows[1].bobPlus - rows[3].bobPlus);
  const aliceMarginalsDiffer = Math.abs(rows[0].alicePlus - rows[1].alicePlus) + Math.abs(rows[2].alicePlus - rows[3].alicePlus);
  const analyticLocal = CHSH_SETTINGS.map(([a, b]) => { const delta = Math.abs(a - b); return -1 + 2 * Math.min(delta, 2 * Math.PI - delta) / Math.PI; });
  const hoeffding999 = Math.sqrt(2 * Math.log(16000) / shots);
  return { model, shots, seed, coupling, rows, correlations, S, quantumS, analyticLocal, analyticLocalS: chshFromCorrelations(analyticLocal), hoeffding999, classicalBound: 2, violates: Math.abs(S) > 2, significantLocalViolation: model === 'local' && Math.abs(S) > 2 + hoeffding999, marginalsDiffer, aliceMarginalsDiffer, finiteShotCaveat: true };
}

export function scalingAudit(massRatio = 1e-9, frequencyRatio = 1e6, empiricalRatio = 1e-4) {
  if (![massRatio, frequencyRatio, empiricalRatio].every(value => Number.isFinite(value) && value > 0)) throw new Error('Ratios must be positive finite numbers.');
  const predicted = Math.sqrt(massRatio) * frequencyRatio;
  const beta = (Math.log(empiricalRatio) - .5 * Math.log(massRatio)) / Math.log(frequencyRatio);
  const attenuation = empiricalRatio / predicted;
  return { massRatio, frequencyRatio, empiricalRatio, predicted, beta, attenuation, fittedPrediction: Math.sqrt(massRatio) * frequencyRatio ** beta, status: 'unvalidated-ansatz' };
}

export function interferenceExperiment(visibility, phases = 101) {
  if (!Number.isInteger(phases) || phases < 3) throw new Error('At least three phases are required.');
  if (!Number.isFinite(visibility) || visibility < 0 || visibility > 1) throw new Error('Visibility must be from 0 to 1.');
  const points = Array.from({ length: phases }, (_, i) => {
    const phase = i / (phases - 1) * 2 * Math.PI;
    return { phase, probability: .5 * (1 + visibility * Math.cos(phase)) };
  });
  // The last phase repeats the first, so averages use the unique phases only.
  const period = points.slice(0, phases - 1);
  const portMean = period.reduce((sum, point) => sum + point.probability, 0) / period.length;
  const totalNorm = period.reduce((sum, point) => sum + point.probability + (1 - point.probability), 0) / period.length;
  return { visibility, points, min: Math.min(...points.map(point => point.probability)), max: Math.max(...points.map(point => point.probability)), portMean, totalNorm };
}

function field(id, key, value, onInput, options = {}) {
  const label = document.createElement('label'); label.htmlFor = id; label.textContent = t(key);
  const input = document.createElement(options.select ? 'select' : 'input'); input.id = id;
  if (options.select) {
    Object.entries(options.select).forEach(([value, text]) => { const option = document.createElement('option'); option.value = value; option.textContent = t(text); input.appendChild(option); });
    input.value = value;
  } else { input.type = 'number'; input.value = value; input.step = options.step || 'any'; if (options.min !== undefined) input.min = options.min; if (options.max !== undefined) input.max = options.max; }
  input.addEventListener('input', () => { const value = options.select ? input.value : Number(input.value); if (options.select || Number.isFinite(value)) onInput(value); persist(); });
  const wrap = document.createElement('div'); wrap.append(label, input); return wrap;
}

function persist() {
  save({ rules: cloneRules(rules), force, density, macroCells, microPerCell, meshVariant, currentState, visibility, machineSteps, machineSeed });
}

function renderRules() {
  const wrap = $('sttRules'); wrap.replaceChildren();
  rules.forEach((rule, index) => {
    const row = document.createElement('div'); row.className = 'stt-rule';
    const enabled = document.createElement('input'); enabled.type = 'checkbox'; enabled.checked = rule.enabled; enabled.setAttribute('aria-label', t('stt.ruleEnabled', { rule: rule.id }));
    enabled.addEventListener('change', () => { rule.enabled = enabled.checked; persist(); });
    const name = document.createElement('strong'); name.textContent = `${rule.from} → ${rule.to}`;
    const required = document.createElement('input'); required.type = 'number'; required.min = '0'; required.step = '.1'; required.value = rule.requiredForce; required.setAttribute('aria-label', t('stt.requiredForce', { rule: rule.id }));
    required.addEventListener('input', () => { rule.requiredForce = Math.max(0, Number(required.value) || 0); persist(); });
    const minimum = document.createElement('input'); minimum.type = 'number'; minimum.min = '0'; minimum.step = '.1'; minimum.value = rule.minimumForce; minimum.setAttribute('aria-label', t('stt.minimumForce', { rule: rule.id }));
    minimum.addEventListener('input', () => { rule.minimumForce = Math.max(0, Number(minimum.value) || 0); persist(); });
    const weight = document.createElement('input'); weight.type = 'number'; weight.min = '0'; weight.step = '.1'; weight.value = rule.weight; weight.setAttribute('aria-label', t('stt.ruleWeight', { rule: rule.id }));
    weight.addEventListener('input', () => { rule.weight = Math.max(0, Number(weight.value) || 0); persist(); });
    row.append(enabled, name, required, minimum, weight); wrap.appendChild(row);
  });
}

function renderTransition() {
  try {
    // A single deterministic preview uses the midpoint of the unit interval.
    const preview = applyTransition(currentState, force, .5, rules);
    transitionLog = [preview, ...transitionLog].slice(0, 8);
    $('sttTransitionResult').textContent = t('stt.transitionResult', { from: currentState, force: force.toFixed(2), to: preview.state, rule: preview.rule || t('stt.blocked'), eligible: eligibleRules(currentState, force).length });
    const body = $('sttLogBody'); body.replaceChildren();
    transitionLog.forEach(entry => { const row = document.createElement('tr'); [entry.from, entry.force.toFixed(2), entry.rule || t('stt.blocked'), entry.state].forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.appendChild(cell); }); body.appendChild(row); });
    currentState = preview.state;
    persist();
  } catch (error) { $('sttTransitionResult').textContent = error.message; }
}

function drawInterference(points, visibility) {
  const canvas = $('sttInterferenceCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(35, H - 28); ctx.lineTo(W - 15, H - 28); ctx.moveTo(35, 15); ctx.lineTo(35, H - 28); ctx.stroke();
  ctx.strokeStyle = '#38d6c4'; ctx.lineWidth = 2; ctx.beginPath();
  points.forEach((point, i) => { const x = 35 + i / (points.length - 1) * (W - 50), y = H - 28 - point.probability * (H - 50); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText(`V=${visibility.toFixed(2)}`, W - 90, 25);
}

function renderScaling(audit) {
  $('sttScalingResult').textContent = t('stt.scalingResult', { predicted: audit.predicted.toExponential(4), empirical: audit.empiricalRatio.toExponential(2), beta: audit.beta.toFixed(6), attenuation: audit.attenuation.toExponential(4), fitted: audit.fittedPrediction.toExponential(4) });
}

function renderBell(result) {
  const body = $('sttBellBody'); body.replaceChildren();
  result.rows.forEach((row, index) => {
    const tr = document.createElement('tr');
    [`${row.a.toFixed(3)}, ${row.b.toFixed(3)}`, row.correlation.toFixed(5), row.standardError.toFixed(5), quantumCorrelation(row.a, row.b).toFixed(5), row.bobPlus.toFixed(4)].forEach(value => { const td = document.createElement('td'); td.textContent = value; tr.appendChild(td); }); body.appendChild(tr);
  });
  $('sttBellResult').textContent = t(result.model === 'signal' ? 'stt.signalResult' : 'stt.bellResult', { model: t(`stt.models.${result.model}`), S: result.S.toFixed(5), absS: Math.abs(result.S).toFixed(5), quantum: result.quantumS.toFixed(5), local: result.analyticLocalS.toFixed(5), bound: result.hoeffding999.toFixed(5), shots: result.shots, signal: result.marginalsDiffer.toFixed(5), caveat: t(result.violates ? 'stt.finiteViolation' : 'stt.withinBound') });
}

function renderGrid() {
  try {
    const values = Array.from({ length: macroCells * microPerCell }, (_, i) => .5 + .5 * Math.sin(i * .7) ** 2);
    const grid = aggregateGrid(values, microPerCell, density), mirror = mirrorMesh(grid.coarse, meshVariant);
    mirrorRows = [mirror];
    $('sttGridResult').textContent = t('stt.gridResult', { fine: values.length, coarse: grid.size, micro: microPerCell, fineTotal: grid.fineTotal.toFixed(5), coarseTotal: grid.coarseTotal.toFixed(5), retained: grid.retained, roundTrip: grid.roundTripError.toExponential(2), integrity: mirror.integrity.toFixed(4), status: mirror.pass ? t('stt.pass') : t('stt.fail') });
    const body = $('sttMeshBody'); body.replaceChildren();
    const tr = document.createElement('tr'); [meshVariant, mirror.integrity.toFixed(5), mirror.maxError.toExponential(3), mirror.pass ? t('stt.pass') : t('stt.fail')].forEach(value => { const td = document.createElement('td'); td.textContent = value; tr.appendChild(td); }); body.appendChild(tr);
  } catch (error) { $('sttGridResult').textContent = error.message; }
}

function exportLab() {
  if (!latest?.bell || !latest?.scaling) { $('sttExportStatus').textContent = t('stt.exportFirst'); return; }
  try {
    const files = {
      'bell_results.json': JSON.stringify(latest.bell, null, 2),
      'scaling_audit.json': JSON.stringify(latest.scaling, null, 2),
      'transition_batch.json': JSON.stringify(latest.machine || null, null, 2),
      'interference.json': JSON.stringify(latest.interference || null, null, 2),
      'transition_rules.json': JSON.stringify({ rules, force, density, currentState }, null, 2),
      'README.txt': t('stt.exportReadme')
    };
    downloadBlob(createProjectZip(files), 'state_transition_audit.zip');
    $('sttExportStatus').textContent = t('stt.exported');
  } catch (error) { $('sttExportStatus').textContent = error.message; }
}

export function initStateTransitionLab(load = () => null, persist = () => {}) {
  provider = load; save = persist;
  const saved = provider();
  if (saved && typeof saved === 'object') {
    if (Array.isArray(saved.rules) && saved.rules.length && saved.rules.every(rule => rule && ['id', 'from', 'to'].every(key => typeof rule[key] === 'string') && ['requiredForce', 'minimumForce', 'weight'].every(key => Number.isFinite(Number(rule[key]))) && typeof rule.enabled === 'boolean')) rules = cloneRules(saved.rules);
    else rules = cloneRules();
    for (const key of ['force', 'density', 'macroCells', 'microPerCell']) if (Number.isFinite(Number(saved[key]))) saved[key] = Number(saved[key]);
    force = Number.isFinite(Number(saved.force)) ? Math.max(0, Number(saved.force)) : 1; density = Number.isFinite(Number(saved.density)) ? Math.max(.001, Number(saved.density)) : 1;
    macroCells = Math.max(2, Math.min(64, Math.round(Number(saved.macroCells) || 8)));
    microPerCell = Number.isFinite(Number(saved.microPerCell)) ? Math.max(1, Math.min(16, Math.round(Number(saved.microPerCell)))) : 2;
    meshVariant = saved.meshVariant === 'offset' ? 'offset' : 'aligned'; currentState = typeof saved.currentState === 'string' && rules.some(rule => rule.from === saved.currentState || rule.to === saved.currentState) ? saved.currentState : 'ready';
    visibility = Number.isFinite(Number(saved.visibility)) ? Math.max(0, Math.min(1, Number(saved.visibility))) : .8;
    machineSteps = Number.isFinite(Number(saved.machineSteps)) ? Math.max(1, Math.min(100000, Math.round(Number(saved.machineSteps)))) : 100;
    machineSeed = Number.isFinite(Number(saved.machineSeed)) ? Math.max(1, Math.min(999999, Math.round(Number(saved.machineSeed)))) : 42;
  } else rules = cloneRules();
  renderRules();
  const machineControls = $('sttMachineControls'), gridControls = $('sttGridControls');
  machineControls.replaceChildren(); gridControls.replaceChildren();
  machineControls.append(
    field('sttForce', 'stt.force', force, value => { if (Number.isFinite(value)) force = Math.max(0, value); }),
    field('sttMachineSteps', 'stt.steps', machineSteps, value => { machineSteps = Math.max(1, Math.min(100000, Math.round(value))); }, { min: 1, max: 100000, step: 1 }),
    field('sttMachineSeed', 'stt.seed', machineSeed, value => { machineSeed = Math.max(1, Math.min(999999, Math.round(value))); }, { min: 1, max: 999999, step: 1 })
  );
  gridControls.append(
    field('sttDensity', 'stt.density', density, value => { density = Math.max(.001, value); renderGrid(); }, { min: .001 }),
    field('sttMacroCells', 'stt.macroCells', macroCells, value => { macroCells = Math.max(2, Math.min(64, Math.round(value))); renderGrid(); }, { min: 2, max: 64, step: 1 }),
    field('sttMicroPerCell', 'stt.microPerCell', microPerCell, value => { microPerCell = Math.max(1, Math.min(16, Math.round(value))); renderGrid(); }, { min: 1, max: 16, step: 1 }),
    field('sttMeshVariant', 'stt.meshVariant', meshVariant, value => { meshVariant = value; renderGrid(); }, { select: { aligned: 'stt.aligned', offset: 'stt.offset' } })
  );
  $('sttStepBtn').addEventListener('click', renderTransition);
  $('sttRunMachineBtn').addEventListener('click', () => {
    try {
      const result = runTransitionMachine(rules, currentState, force, machineSteps, machineSeed);
      latest = { ...latest, machine: result };
      $('sttTransitionResult').textContent = t('stt.batchResult', { steps: result.steps, final: result.finalState, blocked: result.blocked, counts: Object.entries(result.counts).map(([state, count]) => `${state}=${count}`).join(', ') });
      transitionLog = result.history.slice(-8).reverse(); currentState = result.finalState;
      const body = $('sttLogBody'); body.replaceChildren();
      transitionLog.forEach(entry => { const row = document.createElement('tr'); [entry.from || 'initial', Number(entry.force).toFixed(2), entry.rule || t('stt.blocked'), entry.state].forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.appendChild(cell); }); body.appendChild(row); });
      persist();
    } catch (error) { $('sttTransitionResult').textContent = error.message; }
  });
  $('sttGridBtn').addEventListener('click', renderGrid);
  $('sttResetMachineBtn').addEventListener('click', () => { currentState = 'ready'; transitionLog = []; renderRules(); renderTransition(); persist(); });
  $('sttBellBtn').addEventListener('click', () => {
    try {
      const model = $('sttBellModel').value, shots = Number($('sttShots').value), seed = Number($('sttSeed').value), coupling = Number($('sttCoupling').value);
      const bell = runBellExperiment(model, shots, seed, coupling); latest = { ...latest, bell }; renderBell(bell);
    } catch (error) { $('sttBellResult').textContent = error.message; }
  });
  const updateScaling = () => { try { const scaling = scalingAudit(Number($('sttMassRatio').value), Number($('sttFrequencyRatio').value), Number($('sttEmpiricalRatio').value)); latest = { ...latest, scaling }; renderScaling(scaling); } catch (error) { $('sttScalingResult').textContent = error.message; } };
  ['sttMassRatio', 'sttFrequencyRatio', 'sttEmpiricalRatio'].forEach(id => $(id).addEventListener('input', updateScaling));
  $('sttVisibility').value = String(visibility); $('sttVisibilityOut').textContent = visibility.toFixed(2);
  $('sttVisibility').addEventListener('input', () => { visibility = Number($('sttVisibility').value); $('sttVisibilityOut').textContent = visibility.toFixed(2); const result = interferenceExperiment(visibility); latest = { ...latest, interference: result }; drawInterference(result.points, visibility); $('sttInterferenceResult').textContent = t('stt.interferenceResult', { min: result.min.toFixed(4), max: result.max.toFixed(4), norm: result.totalNorm.toFixed(4), visibility: visibility.toFixed(2) }); persist(); });
  $('sttExportBtn').addEventListener('click', exportLab);
  const interference = interferenceExperiment(visibility); latest = { ...latest, interference }; drawInterference(interference.points, visibility);
  $('sttInterferenceResult').textContent = t('stt.interferenceResult', { min: interference.min.toFixed(4), max: interference.max.toFixed(4), norm: interference.totalNorm.toFixed(4), visibility: visibility.toFixed(2) });
  updateScaling(); renderGrid();
  $('sttTransitionResult').textContent = t('stt.ready'); $('sttBellResult').textContent = t('stt.bellReady');
}

export function runStateTransitionChecks() {
  const results = [], run = (name, callback) => { try { results.push({ ...callback(), name }); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_stt_force_rules', () => {
    const set = cloneRules(), low = eligibleRules('excited', 1, set), high = eligibleRules('excited', 3, set);
    const pass = low.length === 1 && low[0].id === 'relax' && high.some(rule => rule.id === 'ionize');
    return { name, pass, detail: t('tests.sttForce', { low: low.map(rule => rule.id).join(','), high: high.map(rule => rule.id).join(',') }) };
  });
  run('test_stt_deterministic_seed', () => {
    const set = cloneRules(), a = runTransitionMachine(set, 'ready', 3, 100, 42), b = runTransitionMachine(set, 'ready', 3, 100, 42);
    const pass = JSON.stringify(a.history) === JSON.stringify(b.history);
    return { name, pass, detail: t('tests.sttSeed', { final: a.finalState, blocked: a.blocked }) };
  });
  run('test_stt_bounded_aggregation', () => {
    const grid = aggregateGrid(Array(64).fill(1), 2, 1), again = aggregateGrid(grid.coarse, 2, 1);
    const partial = aggregateGrid([1, 1, 1, 1, 1], 2, 1), scaled = aggregateGrid([1, 1, 1], 2, 2);
    const pass = grid.coarse.length === 32 && again.coarse.length === 16 && grid.coarseTotal === 64 && partial.coarseTotal === 5 && partial.retained === 0 && Math.abs(scaled.roundTripError) < 1e-12;
    return { name, pass, detail: t('tests.sttGrid', { size: again.size, total: grid.coarseTotal }) };
  });
  run('test_stt_mirror_mesh', () => {
    const aligned = mirrorMesh([1, 2, 3, 2, 1], 'aligned'), offset = mirrorMesh([1, 2, 3, 4], 'offset');
    return { name, pass: aligned.pass && !offset.pass, detail: t('tests.sttMirror', { aligned: aligned.integrity.toFixed(4), offset: offset.integrity.toFixed(4) }) };
  });
  run('test_stt_local_chsh', () => {
    const result = runBellExperiment('local', 20000, 42);
    return { name, pass: Math.abs(Math.abs(result.S) - 2) < .08, detail: t('tests.sttBell', { S: result.S.toFixed(5), model: 'local' }) };
  });
  run('test_stt_quantum_chsh', () => {
    const result = runBellExperiment('quantum', 30000, 42);
    return { name, pass: Math.abs(Math.abs(result.S) - 2 * Math.SQRT2) < .08, detail: t('tests.sttBell', { S: result.S.toFixed(5), model: 'quantum' }) };
  });
  run('test_stt_signal_detected', () => {
    const result = runBellExperiment('signal', 5000, 42, Math.PI / 2);
    return { name, pass: result.marginalsDiffer > .25, detail: t('tests.sttSignal', { signal: result.marginalsDiffer.toFixed(4), S: result.S.toFixed(4) }) };
  });
  run('test_stt_density_feedback_audit', () => {
    const result = runBellExperiment('density', 20000, 42, .15);
    return { name, pass: Math.abs(Math.abs(result.S) - 2) < .08 && result.marginalsDiffer < .08, detail: t('tests.sttDensity', { S: result.S.toFixed(5), signal: result.marginalsDiffer.toFixed(5) }) };
  });
  run('test_stt_marginal_audit', () => {
    const local = runBellExperiment('local', 5000, 42), quantum = runBellExperiment('quantum', 5000, 42);
    return { name, pass: local.marginalsDiffer < .08 && quantum.marginalsDiffer < .08 && quantum.aliceMarginalsDiffer < .08, detail: t('tests.sttMarginals', { local: local.marginalsDiffer.toFixed(4), quantum: quantum.marginalsDiffer.toFixed(4) }) };
  });
  run('test_stt_scaling_arithmetic', () => {
    const result = scalingAudit();
    return { name, pass: Math.abs(result.predicted - 10 ** 1.5) < 1e-10 && Math.abs(result.beta - 1 / 12) < 1e-10 && Math.abs(result.fittedPrediction / result.empiricalRatio - 1) < 1e-9, detail: t('tests.sttScaling', { predicted: result.predicted.toFixed(4), beta: result.beta.toFixed(6) }) };
  });
  run('test_stt_interference_norm', () => {
    const result = interferenceExperiment(.8);
    return { name, pass: Math.abs(result.totalNorm - 1) < 1e-12 && Math.abs(result.portMean - .5) < 1e-12 && Math.abs(result.min - .1) < 1e-12 && Math.abs(result.max - .9) < 1e-12, detail: t('tests.sttInterference', { norm: result.totalNorm.toFixed(5), min: result.min.toFixed(3), max: result.max.toFixed(3) }) };
  });
  return results;
}
