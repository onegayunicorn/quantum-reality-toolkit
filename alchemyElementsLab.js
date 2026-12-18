import {
  ELEMENTS, describeSpecies, symbolicMapping, calculateElementSpectrum,
  validateElementLibrary, hydrogenicEnergyEv, rydbergTransitionEv,
  bohrRadiusM, orbitalAngularMomentum, photonEnergyEv, calculateElementTransition
} from './quantumElements.js';
import { mapElementToAlchemy } from './alchemyElementBridge.js';
import { downloadBlob } from './projectExport.js';
import { recordExperiment, renderEvidenceLedger } from './evidenceLedgerLab.js';
import { receipt, verify } from './evidenceLedger.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
let loadSettings = () => null, saveSettings = () => {}, notify = () => {};
let latest = null;
let latestRecord = null;

function compact(result) {
  if (!result) return null;
  const { species, ...rest } = result;
  return { ...rest, species: {
    formula: species.formula, symbol: species.symbol, atomicNumber: species.atomicNumber, charge: species.charge,
    electronCount: species.electronCount, configuration: species.configuration,
    orbital: species.orbital, zeff: species.zeff, shielding: species.shielding,
    zeffByOrbital: species.zeffByOrbital, model: species.model,
    configurationSource: species.configurationSource
  } };
}

function occupiedOrbitals(symbol, charge) {
  return Object.keys(describeSpecies(symbol, charge).zeffByOrbital);
}

function renderElementOptions() {
  const select = $('qeElement');
  const previous = select.value || 'C';
  select.replaceChildren();
  for (const element of ELEMENTS) {
    const option = document.createElement('option');
    option.value = element.symbol;
    option.textContent = `${element.atomicNumber} · ${element.symbol} · ${element.name}`;
    select.appendChild(option);
  }
  select.value = ELEMENTS.some(element => element.symbol === previous) ? previous : 'C';
}

function renderOrbitals() {
  const select = $('qeOrbital');
  const previous = select.value;
  let orbitals = [];
  try { orbitals = occupiedOrbitals($('qeElement').value, Number($('qeCharge').value)); }
  catch { orbitals = []; }
  select.replaceChildren();
  for (const orbital of orbitals) {
    const option = document.createElement('option'); option.value = orbital; option.textContent = orbital;
    select.appendChild(option);
  }
  const element = ELEMENTS.find(item => item.symbol === $('qeElement').value);
  const preferred = element?.atomicNumber >= 21 && element?.atomicNumber <= 30 ? '3d' :
    element?.atomicNumber >= 39 && element?.atomicNumber <= 48 ? '4d' :
    element?.atomicNumber >= 72 && element?.atomicNumber <= 80 ? '5d' : orbitals[0];
  select.value = orbitals.includes(previous) ? previous : orbitals.includes(preferred) ? preferred : orbitals[0] || '';
  select.disabled = !orbitals.length;
  $('qeOrbitalHint').textContent = orbitals.length ? t('alchemyElements.orbitalHint') : t('alchemyElements.noOrbitals');
}

function controls() {
  const c = {
    symbol: $('qeElement').value, charge: Number($('qeCharge').value), orbital: $('qeOrbital').value,
    initial: Number($('qeInitial').value), final: Number($('qeFinal').value), massNumber: Number($('qeMassNumber').value),
    classical: $('qeClassical').value, tria: $('qeTria').value, exactAtomicMassU: null
  };
  const element = ELEMENTS.find(item => item.symbol === c.symbol);
  const massText = $('nuclearMass').value.trim();
  // Average atomic mass is never promoted to an exact isotope mass. The
  // nuclear mapper must explicitly match both Z and A before its mass is used.
  if (element && Number($('nuclearZ').value) === element.atomicNumber &&
      Number($('nuclearA').value) === c.massNumber && massText) {
    c.exactAtomicMassU = Number(massText);
    if (!Number.isFinite(c.exactAtomicMassU) || c.exactAtomicMassU <= 0) {
      throw new Error(t('alchemyElements.exactMassError'));
    }
  }
  return c;
}

function equationCatalog() {
  return [
    { name: 'hydrogenic_energy', formula: 'Eₙ = −Ry·Z_eff²/n²', units: 'eV' },
    { name: 'rydberg_transition', formula: 'E_i − E_f = Ry·Z_eff²·(1/n_f² − 1/n_i²)', units: 'eV' },
    { name: 'signed_transition', formula: 'ΔE = E_f − E_i = −(E_i − E_f)', units: 'eV' },
    { name: 'bohr_radius', formula: 'rₙ = a₀·n²/Z_eff', units: 'm' },
    { name: 'orbital_angular_momentum', formula: 'L = ħ√[l(l+1)]', units: 'J·s' },
    { name: 'photon_energy', formula: 'E = hf', units: 'eV' }
  ];
}

function renderCatalog() {
  const wrap = $('qeEquationCatalog'); wrap.replaceChildren();
  for (const equation of equationCatalog()) {
    const row = document.createElement('div'); row.className = 'qeEquationRow';
    const name = document.createElement('strong'); name.textContent = equation.name;
    const formula = document.createElement('code'); formula.textContent = equation.formula;
    const units = document.createElement('span'); units.textContent = equation.units;
    row.append(name, formula, units); wrap.appendChild(row);
  }
}

async function recordRun(bridge, c) {
  const result = bridge.quantum;
  const quantum = await recordExperiment({
    module: 'alchemy-element-library', modelType: 'computation',
    equation: 'E_i − E_f = Ry·Z_eff²·(1/n_f² − 1/n_i²); ΔE = E_f − E_i; Z_eff = Z − S(Slater)',
    inputs: { symbol: c.symbol, charge: c.charge, orbital: c.orbital, initial: c.initial, final: c.final },
    seed: null,
    result: { formula: result.species.formula, zeff: result.species.zeff, signedDeltaEv: result.signedDeltaEv,
      photonEv: result.photonEv, wavelengthM: result.wavelengthM, configuration: result.species.configuration,
      configurationSource: result.species.configurationSource },
    uncertainty: result.uncertainty,
    status: 'CHECKED'
  });
  const engine = await recordExperiment({
    module: 'alchemy-element-bridge', modelType: 'computation',
    equation: 'Δm = Z·m_H + (A−Z)·m_n − m_atom; m_product = m_reactant/M_reactant × M_product',
    inputs: { z: bridge.engine.nuclear.inputs.z, a: bridge.engine.nuclear.inputs.a,
      exactAtomicMassU: bridge.engine.nuclear.inputs.atomicMassU, product: bridge.engine.product.symbol,
      reactantMassG: bridge.engine.stoichiometry.inputs.reactantMassG },
    seed: null,
    result: { nuclearStatus: bridge.engine.nuclear.status, nuclear: bridge.engine.nuclear.result,
      theoreticalMolarConversionG: bridge.engine.stoichiometry.result },
    uncertainty: { note: t('alchemyElements.bridgeReceiptNote') },
    status: bridge.engine.nuclear.status === 'computed' ? 'CHECKED' : 'PROPOSED'
  });
  const symbolic = await recordExperiment({
    module: 'alchemy-element-bridge', modelType: 'hypothesis',
    equation: 'explicit symbolic vectors and atomic-number candidate list; independent of quantum outputs',
    inputs: { symbol: c.symbol, classical: c.classical, tria: c.tria, targetZ: bridge.engine.product.atomicNumber },
    seed: null,
    result: { mapping: bridge.symbolic.mapping, qualities: bridge.symbolic.qualities,
      tria: bridge.symbolic.tria, pathway: bridge.engine.pathway },
    uncertainty: { note: t('alchemyElements.bridgeSymbolicNote') },
    status: 'PROPOSED'
  });
  if (!quantum?.id || !engine?.id || !symbolic?.id) throw new Error(t('alchemyElements.receiptError'));
  latestRecord = { quantum, engine, symbolic };
  renderEvidenceLedger();
}

async function runElementModel() {
  const button = $('qeRunBtn'); button.disabled = true;
  latestRecord = null;
  latest = null;
  $('qeResult').textContent = t('alchemy.running');
  try {
    const c = controls();
    if (![c.initial, c.final].every(value => Number.isInteger(value) && value >= 1 && value <= 12)) throw new Error(t('alchemyElements.levelError'));
    if (c.initial === c.final) throw new Error(t('alchemyElements.sameLevel'));
    if (!Number.isInteger(c.charge) || c.charge < -10 || c.charge > 10) throw new Error(t('alchemyElements.chargeError'));
    const element = ELEMENTS.find(item => item.symbol === c.symbol);
    if (!element) throw new Error(t('alchemyElements.elementError'));
    if (!Number.isInteger(c.massNumber) || c.massNumber < element.atomicNumber) throw new Error(t('alchemyElements.massError'));
    const bridge = mapElementToAlchemy(c);
    latest = { ...compact(bridge.quantum), alchemyEngine: bridge.engine,
      symbolicEngine: bridge.symbolic, symbolicMapping: bridge.symbolic.mapping,
      equations: [...equationCatalog(), ...bridge.equations], controls: c };
    $('qeResult').textContent = JSON.stringify(latest, null, 2);
    let receiptError = false;
    try { await recordRun(bridge, c); }
    catch (error) {
      receiptError = true; latestRecord = null;
      console.warn('Element receipts could not be recorded', error); notify(t('alchemyElements.receiptError'));
    }
    saveSettings({ elementLatest: latest, elementControls: c, elementReceiptIds: latestRecord ? {
      quantum: latestRecord.quantum.id, engine: latestRecord.engine.id, symbolic: latestRecord.symbolic.id
    } : null });
    const nuclearPending = bridge.engine.nuclear.status !== 'computed';
    $('qeExportStatus').textContent = t(receiptError ? 'alchemyElements.completeWithoutReceipt' :
      nuclearPending ? 'alchemyElements.completeNuclearPending' : 'alchemyElements.complete');
  } catch (error) {
    latest = null; latestRecord = null;
    let errorControls = null;
    try { errorControls = controls(); } catch { errorControls = null; }
    saveSettings({ elementLatest: null, elementControls: errorControls, elementReceiptIds: null });
    $('qeResult').textContent = t('alchemy.error', { message: error.message });
    $('qeExportStatus').textContent = '';
  } finally { button.disabled = false; }
}

function matchesLatest(c) {
  return Boolean(latest?.species && latest?.controls) && JSON.stringify(c) === JSON.stringify(latest.controls);
}

function exportElementJson() {
  if (!latest) { $('qeExportStatus').textContent = t('alchemyElements.runFirst'); return; }
  if (!matchesLatest(controls())) { $('qeExportStatus').textContent = t('alchemyElements.rerunRequired'); return; }
  const payload = {
    format: 'qrt.alchemy-elements/2', appVersion: '1.3.0', created: new Date().toISOString(),
    policy: t('alchemyElements.exportPolicy'), result: latest, receipts: latestRecord
  };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), 'alchemy-element-mapping-v1.3.0.json');
  $('qeExportStatus').textContent = t('alchemy.exported');
}

async function copyElementReceipt() {
  if (!latestRecord?.quantum || !latestRecord?.engine || !latestRecord?.symbolic) {
    $('qeExportStatus').textContent = t('alchemyElements.runFirst'); return;
  }
  if (!latest || !matchesLatest(controls())) { $('qeExportStatus').textContent = t('alchemyElements.rerunRequired'); return; }
  const integrity = await Promise.all(Object.values(latestRecord).map(record => verify(record)));
  if (integrity.some(result => !result.ok)) { $('qeExportStatus').textContent = t('alchemyElements.receiptInvalid'); return; }
  const body = [receipt(latestRecord.quantum), '', t('alchemyElements.engineReceipt'), receipt(latestRecord.engine),
    '', t('alchemyElements.symbolicReceipt'), receipt(latestRecord.symbolic)].join('\n');
  try {
    await navigator.clipboard.writeText(body);
    $('qeExportStatus').textContent = t('evidenceLedger.copied');
  } catch {
    $('qeExportStatus').textContent = t('evidenceLedger.copyFailed');
  }
}

function exportSpectrumCsv() {
  if (!latest) { $('qeExportStatus').textContent = t('alchemyElements.runFirst'); return; }
  try {
    const c = controls();
    if (!matchesLatest(c)) throw new Error(t('alchemyElements.rerunRequired'));
    const spectrum = calculateElementSpectrum({ ...c, final: Math.min(c.initial, c.final), maxN: Math.max(c.initial, c.final) });
    const rows = ['initial_n,final_n,process,photon_eV,wavelength_m'];
    for (const line of spectrum.transitions) rows.push([line.initial, line.final, line.process, line.photonEv, line.wavelengthM].join(','));
    downloadBlob(new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }), `element-spectrum-${c.symbol}-v1.3.0.csv`);
    $('qeExportStatus').textContent = t('alchemy.exported');
  } catch (error) { $('qeExportStatus').textContent = t('alchemy.error', { message: error.message }); }
}

function updateNuclearLink() {
  const c = controls();
  const element = ELEMENTS.find(item => item.symbol === c.symbol);
  const product = ELEMENTS.find(item => item.symbol === 'Au');
  if (!element || !product) return;
  $('nuclearZ').value = String(element.atomicNumber);
  $('nuclearA').value = String(Number($('qeMassNumber').value) || Math.round(element.atomicMassU));
  $('nuclearMass').value = '';
  $('nuclearMass').placeholder = t('alchemyElements.exactMassPlaceholder');
  $('converterReactantMm').value = String(element.atomicMassU);
  $('converterProductMm').value = String(product.atomicMassU);
  $('nuclearMass').focus();
  notify(t('alchemyElements.isotopeWarning'));
}

export function runAlchemyElementChecks() {
  const results = [];
  const run = (name, callback) => { try { results.push({ ...callback(), name }); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_element_library_118', () => {
    const validation = validateElementLibrary();
    return { name, pass: validation.ok, detail: validation.ok ? t('tests.elementLibrary', { count: ELEMENTS.length }) : validation.errors.join('; ') };
  });
  run('test_element_slater_vectors', () => {
    const carbon = describeSpecies('C', 0, '2p'), helium = describeSpecies('He', 0, '1s');
    const pass = Math.abs(carbon.zeff - 3.25) < 1e-12 && Math.abs(helium.zeff - 1.7) < 1e-12;
    return { name, pass, detail: t('tests.elementSlater', { carbon: carbon.zeff, helium: helium.zeff }) };
  });
  run('test_element_hydrogen_transition', () => {
    const result = calculateElementTransition({ symbol: 'H', charge: 0, orbital: '1s', initial: 3, final: 2 });
    const pass = Math.abs(result.photonEv - 1.8896796004158334) < 1e-12 && Math.abs(result.wavelengthM - 6.561122764193301e-7) < 1e-15 && result.process === 'emission';
    return { name, pass, detail: t('tests.elementTransition', { energy: result.photonEv, wavelength: result.wavelengthM }) };
  });
  run('test_element_ion_policy', () => {
    const fe2 = describeSpecies('Fe', 2, '3d'), oxide = describeSpecies('O', -2, '2p');
    const pass = fe2.configuration === '1s2 2s2 2p6 3s2 3p6 3d6' && oxide.electronCount === 10 && oxide.configuration.endsWith('2p6');
    return { name, pass, detail: t('tests.elementIons', { iron: fe2.configuration, oxygen: oxide.configuration }) };
  });
  run('test_element_evidence_separation', () => {
    const mapping = symbolicMapping('Au'), quantum = calculateElementTransition({ symbol: 'Au', charge: 0, orbital: '6s', initial: 2, final: 1 });
    const pass = mapping.modelType === 'hypothesis' && mapping.physicalClaim === false && quantum.uncertainty.type === 'model approximation' && !String(quantum.species.model).includes('exact multi');
    return { name, pass, detail: t('tests.elementEvidence') };
  });
  run('test_element_equation_vectors', () => {
    const pass = Math.abs(hydrogenicEnergyEv(1, 1) + 13.605693122994) < 1e-12 &&
      Math.abs(rydbergTransitionEv(2, 1, 1) - 10.2042698422455) < 1e-12 &&
      Math.abs(bohrRadiusM(1, 1) - 5.29177210903e-11) < 1e-23 &&
      orbitalAngularMomentum(0) === 0 && Math.abs(photonEnergyEv(1e15) - 4.135667696) < 1e-8;
    return { name, pass, detail: t('tests.elementEquations') };
  });
  return results;
}

export function initAlchemyElementsLab(load, save, toast = () => {}) {
  loadSettings = load;
  saveSettings = value => save({ ...load(), ...value });
  notify = toast;
  renderElementOptions(); renderCatalog();
  const restored = loadSettings();
  if (restored?.elementControls) {
    const c = restored.elementControls;
    if (ELEMENTS.some(element => element.symbol === c.symbol)) $('qeElement').value = c.symbol;
    if (Number.isInteger(c.charge) && c.charge >= -10 && c.charge <= 10) $('qeCharge').value = String(c.charge);
    if (Number.isInteger(c.initial) && c.initial >= 1 && c.initial <= 12) $('qeInitial').value = String(c.initial);
    if (Number.isInteger(c.final) && c.final >= 1 && c.final <= 12) $('qeFinal').value = String(c.final);
    if (Number.isInteger(c.massNumber) && c.massNumber > 0) $('qeMassNumber').value = String(c.massNumber);
    if (['Fire','Air','Water','Earth','Unassigned'].includes(c.classical)) $('qeClassical').value = c.classical;
    if (['Sulfur','Mercury','Salt','Unassigned'].includes(c.tria)) $('qeTria').value = c.tria;
    const element = ELEMENTS.find(item => item.symbol === c.symbol);
    if (element && Number.isFinite(c.exactAtomicMassU) && c.exactAtomicMassU > 0) {
      $('nuclearZ').value = String(element.atomicNumber);
      $('nuclearA').value = String(c.massNumber);
      $('nuclearMass').value = String(c.exactAtomicMassU);
    }
  }
  const restoredReceiptIds = restored?.elementReceiptIds || null;
  if (restored?.elementLatest?.controls) {
    latest = restored.elementLatest;
    $('qeResult').textContent = JSON.stringify(latest, null, 2);
  } else if (restored?.elementLatest) {
    latest = null;
    $('qeResult').textContent = t('alchemyElements.receiptExpired');
  }
  renderOrbitals();
  if (latest?.species?.orbital && [...$('qeOrbital').options].some(option => option.value === latest.species.orbital)) $('qeOrbital').value = latest.species.orbital;
  $('qeElement').addEventListener('change', () => {
    const element = ELEMENTS.find(item => item.symbol === $('qeElement').value);
    $('qeMassNumber').value = String(Math.round(element.atomicMassU)); renderOrbitals();
  });
  $('qeCharge').addEventListener('change', renderOrbitals);
  $('qeRunBtn').addEventListener('click', runElementModel);
  $('qeExportBtn').addEventListener('click', exportElementJson);
  $('qeSpectrumBtn').addEventListener('click', exportSpectrumCsv);
  $('qeReceiptBtn').addEventListener('click', copyElementReceipt);
  $('qeNuclearLinkBtn').addEventListener('click', updateNuclearLink);
  if (restoredReceiptIds?.quantum && restoredReceiptIds?.engine && restoredReceiptIds?.symbolic) {
    import('./evidenceLedger.js').then(async ledger => {
      await ledger.load();
      const quantum = ledger.list().find(record => record.id === restoredReceiptIds.quantum);
      const engine = ledger.list().find(record => record.id === restoredReceiptIds.engine);
      const symbolic = ledger.list().find(record => record.id === restoredReceiptIds.symbolic);
      if (quantum && engine && symbolic) {
        const integrity = await Promise.all([quantum, engine, symbolic].map(record => verify(record)));
        if (integrity.every(result => result.ok)) latestRecord = { quantum, engine, symbolic };
        else $('qeExportStatus').textContent = t('alchemyElements.receiptInvalid');
      } else $('qeExportStatus').textContent = t('alchemyElements.receiptExpired');
    }).catch(error => {
      console.warn('Element receipts could not be restored', error);
      $('qeExportStatus').textContent = t('alchemyElements.receiptExpired');
    });
  } else if (latest) $('qeExportStatus').textContent = t('alchemyElements.receiptExpired');
}
