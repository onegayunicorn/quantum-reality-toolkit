// Solver-seeded classical vector field: q_dot=p, p_dot=-dV/dx.
// A seed changes only the displayed classical initial condition, never quantum state.
import { observables } from './solver.js';
import { createProjectZip, downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
let provider = () => null;
let selected = 0;
let fieldSeed = 1;
let latestFieldCsv = null;

export function seededVectorField(solution, stateIndex = 0, seed = 1, steps = 240) {
  if (!solution?.x?.length || !solution?.wavefuncs?.[stateIndex]) throw new Error('Solve a state first.');
  const o = observables(solution.x, solution.wavefuncs[stateIndex], solution.dx);
  let randomState = (Number(seed) >>> 0) || 1;
  const random = () => { randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0; return randomState / 4294967296; };
  const xmin = solution.x[0], xmax = solution.x[solution.x.length - 1];
  const extent = Math.max(Math.abs(xmin), Math.abs(xmax));
  const spacing = solution.dx;
  const potential = x => {
    if (x <= xmin || x >= xmax) return solution.Vals[x <= xmin ? 0 : solution.Vals.length - 1];
    const position = (x - xmin) / spacing, index = Math.floor(position), fraction = position - index;
    return solution.Vals[index] * (1 - fraction) + solution.Vals[Math.min(index + 1, solution.Vals.length - 1)] * fraction;
  };
  const force = x => {
    const h = spacing;
    const raw = -(potential(x + h) - potential(x - h)) / (2 * h);
    return Number.isFinite(raw) ? Math.max(-1000, Math.min(1000, raw)) : 0;
  };
  const margin = solution.potential === 'well' ? spacing * 2 : extent * .08;
  let q = xmin + margin + random() * Math.max(0, xmax - xmin - 2 * margin);
  if (solution.potential !== 'well') q = Math.max(xmin + margin, Math.min(xmax - margin, o.ex + (random() - .5) * extent * .3));
  let p = o.ep + (random() - .5) * Math.max(1, o.dp);
  const dt = Math.min(.015, extent / 500), trajectory = [[q, p]], vectors = [];
  let stopped = false;
  for (let i = 0; i < steps; i++) {
    p += force(q) * dt / 2;
    let nextQ = q + p * dt;
    // Infinite-wall reflection is a classical boundary model, not tunnelling.
    if (solution.potential === 'well' && (nextQ <= xmin + spacing || nextQ >= xmax - spacing)) {
      nextQ = Math.max(xmin + spacing, Math.min(xmax - spacing, nextQ));
      p = -p * .98;
    }
    q = nextQ; p += force(q) * dt / 2;
    if (!Number.isFinite(q) || !Number.isFinite(p) || Math.abs(q) > extent * 100 || Math.abs(p) > 1e6) { stopped = true; break; }
    trajectory.push([q, p]);
    if (i % 12 === 0) vectors.push({ q, p, fx: p, fy: force(q) });
  }
  const energy = trajectory.map(([x, momentum]) => .5 * momentum * momentum + potential(x));
  return { trajectory, vectors, potential, force, observables: o, initial: trajectory[0],
    energyStart: energy[0], energyEnd: energy[energy.length - 1], seed, extent, xmin, xmax, stopped };
}

export function initFieldLab(solutionProvider, getSelected, load = () => null, save = () => {}) {
  provider = solutionProvider; selected = getSelected;
  const saved = load();
  if (Number.isFinite(Number(saved?.seed))) fieldSeed = Math.max(1, Math.min(999999, Math.round(Number(saved.seed))));
  $('fieldSeed').value = String(fieldSeed); $('fieldSeedOut').textContent = String(fieldSeed);
  const persist = () => save({ seed: fieldSeed });
  $('fieldSeed').addEventListener('input', () => { fieldSeed = Number($('fieldSeed').value); $('fieldSeedOut').textContent = String(fieldSeed); renderField(); persist(); });
  $('fieldGrowBtn').addEventListener('click', () => { fieldSeed = fieldSeed % 999999 + 1; $('fieldSeed').value = String(fieldSeed); $('fieldSeedOut').textContent = String(fieldSeed); renderField(); persist(); });
  $('fieldExportBtn').addEventListener('click', exportField);
  renderField();
}

export function renderField() {
  const solution = provider();
  if (!solution) { $('fieldResult').textContent = t('field.noSolution'); $('fieldEquation').textContent = ''; latestFieldCsv = null; return; }
  try {
    const model = seededVectorField(solution, Math.min(selected(), solution.wavefuncs.length - 1), fieldSeed);
    const canvas = $('fieldCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const qLimit = Math.max(model.extent, ...model.trajectory.map(point => Math.abs(point[0]))) * 1.05;
    const pLimit = Math.max(2, ...model.trajectory.map(point => Math.abs(point[1]))) * 1.15;
    const X = q => 35 + (q + qLimit) / (2 * qLimit) * (W - 50), Y = p => H - 30 - (p + pLimit) / (2 * pLimit) * (H - 45);
    ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(35, Y(0)); ctx.lineTo(W - 15, Y(0)); ctx.moveTo(X(0), 15); ctx.lineTo(X(0), H - 30); ctx.stroke();
    model.vectors.forEach(v => {
      const x = X(v.q), y = Y(v.p), length = Math.hypot(v.fx / pLimit, v.fy / (qLimit * 10)) || 1;
      const dx = v.fx / pLimit / length * 12, dy = -v.fy / (qLimit * 10) / length * 12;
      ctx.strokeStyle = 'rgba(121,167,255,.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - dx / 2, y - dy / 2); ctx.lineTo(x + dx / 2, y + dy / 2); ctx.stroke();
    });
    ctx.strokeStyle = '#38d6c4'; ctx.lineWidth = 2; ctx.beginPath();
    model.trajectory.forEach(([q, p], i) => { if (!i) ctx.moveTo(X(q), Y(p)); else ctx.lineTo(X(q), Y(p)); }); ctx.stroke();
    ctx.fillStyle = '#f2b84b'; const first = model.trajectory[0]; ctx.beginPath(); ctx.arc(X(first[0]), Y(first[1]), 5, 0, Math.PI * 2); ctx.fill();
    $('fieldEquation').textContent = t('field.equationResult', { state: Math.min(selected(), solution.wavefuncs.length - 1) + 1,
      x: model.observables.ex.toFixed(4), p: model.observables.ep.toFixed(4), seed: fieldSeed,
      q: first[0].toFixed(4), initialP: first[1].toFixed(4), drift: Math.abs(model.energyEnd - model.energyStart).toExponential(3) });
    $('fieldResult').textContent = t(model.stopped ? 'field.stopped' : 'field.result', { potential: solution.potential, points: model.trajectory.length, extent: model.extent.toFixed(2) });
    latestFieldCsv = fieldCsv(model, solution);
  } catch (error) { $('fieldResult').textContent = error.message; latestFieldCsv = null; }
}

function fieldCsv(model, solution) {
  const rows = ['step,q,p,potential,force,classical_energy'];
  model.trajectory.forEach(([q, p], i) => rows.push([i, q, p, model.potential(q), model.force(q), .5 * p * p + model.potential(q)].join(',')));
  return { csv: rows.join('\n'), potential: solution.potential, seed: fieldSeed, model };
}

async function exportField() {
  if (!latestFieldCsv) { $('fieldResult').textContent = t('field.noSolution'); return; }
  try {
    const manifest = JSON.stringify({ format: 'qrt-vector-field-v1', created: new Date().toISOString(),
      potential: latestFieldCsv.potential, seed: latestFieldCsv.seed, initial: latestFieldCsv.model.initial,
      stopped: latestFieldCsv.model.stopped, method: 'classical velocity Verlet seeded by solver observables; not a hidden quantum variable' }, null, 2);
    downloadBlob(createProjectZip({ 'vector_field.csv': latestFieldCsv.csv, 'field_manifest.json': manifest }), 'qrt_vector_field.zip');
    $('fieldResult').textContent = t('field.exported');
  } catch (error) { $('fieldResult').textContent = error.message; }
}
