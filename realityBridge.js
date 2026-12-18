import { PHYSICS_STEPS, MATTER_SYSTEMS, PHYSICS_LIMITS, REFERENCES, physicalScaling } from './physicsGuide.js';
import { solveSchrodinger, analyticEnergies } from './solver.js';
import { downloadBlob, createProjectZip } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
let getState = () => null;
let latestReport = null;

export function initRealityBridge(stateProvider, notify) {
  getState = stateProvider;
  renderGuide();
  $('validationBtn').textContent = t('guide.validate');
  $('scaleBtn').addEventListener('click', () => {
    try {
      const state = getState();
      const mass = Number($('physicalMass').value);
      const scaling = physicalScaling(state.calibration, $('siUnit').value, mass);
      $('scaleResult').textContent = t('guide.scaleResult', {
        length: scaling.metresPerUnit.toExponential(4), momentum: scaling.momentumScale.toExponential(4),
        energy: scaling.energyScale.toExponential(4), energyEv: (scaling.energyScale / 1.602176634e-19).toExponential(4),
        time: scaling.timeScale.toExponential(4), unit: $('siUnit').value, mass: mass.toExponential(4)
      });
    } catch (error) { notify(error.message || t('guide.scaleError')); }
  });
  $('validationBtn').addEventListener('click', () => runValidation(notify));
  $('exportValidationBtn').addEventListener('click', () => {
    if (!latestReport) return;
    const files = { 'validation.json': JSON.stringify(latestReport, null, 2), 'validation.csv': validationCsv(latestReport) };
    downloadBlob(createProjectZip(files), 'qrt_validation_report.zip');
    notify(t('guide.reportDownloaded'));
  });
  renderServices();
}

function renderGuide() {
  const pipeline = $('guideSteps'); pipeline.replaceChildren();
  PHYSICS_STEPS.forEach(step => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'guide-step';
    const number = document.createElement('span'); number.className = 'guide-number'; number.textContent = step.number;
    const title = document.createElement('strong'); title.textContent = t(step.titleKey);
    const body = document.createElement('span'); body.textContent = t(step.bodyKey);
    const equation = document.createElement('code'); equation.textContent = step.equation;
    button.append(number, title, body, equation);
    button.addEventListener('click', () => document.querySelector(`[data-tab="${step.link}"]`)?.click());
    pipeline.appendChild(button);
  });
  const matters = $('matterGrid'); matters.replaceChildren();
  MATTER_SYSTEMS.forEach(system => {
    const article = document.createElement('article'); article.className = 'matter-item';
    const title = document.createElement('h4'); title.textContent = t(system.titleKey);
    const body = document.createElement('p'); body.textContent = t(system.bodyKey);
    const evidence = document.createElement('p'); evidence.className = 'evidence'; evidence.textContent = t(system.evidenceKey);
    const link = document.createElement('button'); link.type = 'button'; link.className = 'text-link'; link.textContent = t('guide.tryModel');
    link.addEventListener('click', () => {
      $('potentialSel').value = system.id; $('potentialSel').dispatchEvent(new Event('change'));
      document.querySelector('[data-tab="solver"]').click();
    });
    article.append(title, body, evidence, link); matters.appendChild(article);
  });
  const limits = $('guideLimits'); limits.replaceChildren();
  PHYSICS_LIMITS.forEach(key => { const item = document.createElement('li'); item.textContent = t(key); limits.appendChild(item); });
  const references = $('guideReferences'); references.replaceChildren();
  REFERENCES.forEach(reference => {
    const link = document.createElement('a'); link.href = reference.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const title = document.createElement('strong'); title.textContent = t(reference.titleKey);
    const detail = document.createElement('span'); detail.textContent = t(reference.detailKey);
    link.append(title, detail); references.appendChild(link);
  });
}

function renderServices() {
  const wrap = $('serviceStatus'); wrap.replaceChildren();
  const services = [
    { name: t('guide.service.engine'), ok: true, detail: t('guide.service.local') },
    { name: t('guide.service.charts'), ok: typeof window.Chart === 'function', detail: typeof window.Chart === 'function' ? t('guide.service.ready') : t('guide.service.fallback') },
    { name: t('guide.service.storage'), ok: Boolean(window.miniappsAI?.storage), detail: window.miniappsAI?.storage ? t('guide.service.persistent') : t('guide.service.memory') },
    { name: t('guide.service.network'), ok: true, detail: t('guide.service.offline') }
  ];
  services.forEach(service => {
    const row = document.createElement('div'); row.className = 'service-row';
    const dot = document.createElement('span'); dot.className = `service-dot${service.ok ? '' : ' warn'}`;
    const name = document.createElement('strong'); name.textContent = service.name;
    const detail = document.createElement('span'); detail.textContent = service.detail;
    row.append(dot, name, detail); wrap.appendChild(row);
  });
}

async function runValidation(notify) {
  const state = getState(); if (!state?.solution) { notify(t('time.noSolution')); return; }
  const button = $('validationBtn'); button.disabled = true; button.textContent = t('guide.validating');
  $('convergenceResult').textContent = t('guide.validating');
  try {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const runs = [120, 200, 320].map(grid => {
      const started = performance.now();
      const solution = solveSchrodinger(state.potential, state.params, grid, Math.min(3, Number($('nStates').value)));
      const analytic = analyticEnergies(state.potential, state.params, solution.energies.length);
      return { grid, energies: Array.from(solution.energies), analytic, durationMs: performance.now() - started,
        errorPercent: analytic.length ? Math.max(...solution.energies.map((energy, index) => Math.abs(energy - analytic[index]) / Math.abs(analytic[index]) * 100)) : null };
    });
    latestReport = { format: 'qrt-validation-v1', created: new Date().toISOString(), potential: state.potential,
      params: state.params, method: 'finite difference, Dirichlet endpoints, Lanczos with full reorthogonalisation', runs };
    renderValidation(latestReport); $('exportValidationBtn').disabled = false;
  } catch (error) { console.error(error); $('convergenceResult').textContent = t('guide.validationError'); notify(t('guide.validationError')); }
  finally { button.disabled = false; button.textContent = t('guide.validate'); }
}

function renderValidation(report) {
  const wrap = $('convergenceResult'); wrap.replaceChildren();
  const table = document.createElement('table');
  const head = document.createElement('thead'); const row = document.createElement('tr');
  [t('guide.grid'), t('guide.groundEnergyShort'), t('guide.error'), t('guide.durationShort')].forEach(text => { const th = document.createElement('th'); th.textContent = text; row.appendChild(th); });
  head.appendChild(row); table.appendChild(head);
  const body = document.createElement('tbody');
  report.runs.forEach(run => {
    const tr = document.createElement('tr');
    [run.grid, run.energies[0]?.toFixed(7) ?? '—', run.errorPercent === null ? t('guide.numericOnly') : `${run.errorPercent.toFixed(4)}%`, `${run.durationMs.toFixed(1)} ms`].forEach(value => { const td = document.createElement('td'); td.textContent = String(value); tr.appendChild(td); });
    body.appendChild(tr);
  });
  table.appendChild(body); wrap.appendChild(table);
  const note = document.createElement('p'); note.className = 'note';
  const finest = report.runs[report.runs.length - 1], coarse = report.runs[0];
  note.textContent = t('guide.convergenceNote', { difference: Math.abs(finest.energies[0] - coarse.energies[0]).toExponential(3) });
  wrap.appendChild(note);
}

function validationCsv(report) {
  const rows = ['grid,ground_energy,analytic_ground_energy,error_percent,duration_ms'];
  report.runs.forEach(run => rows.push([run.grid, run.energies[0], run.analytic[0] ?? '', run.errorPercent ?? '', run.durationMs].join(',')));
  return rows.join('\n');
}
