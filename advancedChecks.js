import { rectangularBarrier, analyticTransmission, resonanceEnergies, barrierWavefunction } from './quantumTunnelling.js';
import { normalizeQubit, blochVector, measurementProbabilities, rotateQubit, sampleQubit } from './quantumComputing.js';
import { sensorResponse } from './sensorLab.js';
import { seededVectorField } from './fieldLab.js';
import { solveSchrodinger, observables } from './solver.js';
import { simulateEvolution } from './dynamics.js';
import { describeSpecies } from './quantumElements.js';
import { mapElementToAlchemy } from './alchemyElementBridge.js';
import { welchSpectrum } from './sensorAnalysis.js';
import { sha256 } from './sha256.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const c = (re = 0, im = 0) => ({ re, im });

export function runAdvancedChecks() {
  const results = [];
  const run = (name, callback) => {
    try {
      const result = callback();
      if (result && typeof result.then === 'function') {
        results.push(result.then(item => ({ ...item, name })).catch(error => ({ name, pass: false, detail: String(error) })));
      } else results.push({ ...result, name });
    } catch (error) { results.push({ name, pass: false, detail: String(error) }); }
  };
  run('test_tunnelling_flux', () => {
    const cases = [{ height: 5, width: 1, energy: 2 }, { height: 5, width: 1, energy: 8 }, { height: 10, width: 2, energy: 12 }];
    const models = cases.map(rectangularBarrier);
    const error = Math.max(...models.map(model => model.fluxError));
    return { name: 'test_tunnelling_flux', pass: error < 1e-8, detail: t('tests.tunnelFlux', { error: error.toExponential(2), values: models.map(model => model.transmission.toFixed(6)).join(', ') }) };
  });
  run('test_tunnelling_analytic', () => {
    const cases = [{ height: 5, width: 1, energy: 2 }, { height: 5, width: 1, energy: 5 }, { height: 5, width: 1, energy: 8 }];
    const error = Math.max(...cases.map(parameters => Math.abs(rectangularBarrier(parameters).transmission - analyticTransmission(parameters.height, parameters.width, parameters.energy))));
    return { name: 'test_tunnelling_analytic', pass: error < 1e-7, detail: t('tests.tunnelAnalytic', { error: error.toExponential(2) }) };
  });
  run('test_tunnelling_critical', () => {
    const model = rectangularBarrier({ height: 5, width: 1, energy: 5 });
    const expected = 1 / (1 + 5 / 2);
    const epsilon = 1e-7, a = model.a;
    const wave = barrierWavefunction(model, [-a - epsilon, -a, a, a + epsilon]);
    const continuity = Math.hypot(wave[0].re - wave[1].re, wave[0].im - wave[1].im, wave[2].re - wave[3].re, wave[2].im - wave[3].im);
    return { name: 'test_tunnelling_critical', pass: Math.abs(model.transmission - expected) < 1e-10 && model.fluxError < 1e-10 && continuity < 1e-5,
      detail: t('tests.criticalDetail', { transmission: model.transmission.toFixed(8), error: model.fluxError.toExponential(2) }) };
  });
  run('test_tunnelling_resonance', () => {
    const width = 2, height = 3, resonance = resonanceEnergies(width, height, 1)[0].energy;
    const transmission = rectangularBarrier({ height, width, energy: resonance }).transmission;
    return { name: 'test_tunnelling_resonance', pass: Math.abs(transmission - 1) < 1e-8, detail: t('tests.resonanceDetail', { energy: resonance.toFixed(6), T: transmission.toFixed(8) }) };
  });
  run('test_qubit_rotation', () => {
    const zero = normalizeQubit(c(1), c(0));
    const plus = rotateQubit(zero, 'y', Math.PI / 2);
    const probabilities = measurementProbabilities(plus), vector = blochVector(plus);
    const pass = Math.abs(probabilities.zero - .5) < 1e-10 && Math.abs(vector[0] - 1) < 1e-10 && Math.abs(Math.hypot(...vector) - 1) < 1e-10;
    return { name: 'test_qubit_rotation', pass, detail: t('tests.qubitDetail', { p0: probabilities.zero.toFixed(6), x: vector[0].toFixed(6), norm: Math.hypot(...vector).toFixed(6) }) };
  });
  run('test_qubit_sampling', () => {
    const qubit = normalizeQubit(c(Math.SQRT1_2), c(Math.SQRT1_2));
    const first = sampleQubit(qubit, 1000, 42), second = sampleQubit(qubit, 1000, 42);
    return { name: 'test_qubit_sampling', pass: first.zeros === second.zeros && Math.abs(first.zeroFrequency - .5) < .08, detail: t('tests.qubitSampling', { zeros: first.zeros, ones: first.ones }) };
  });
  run('test_sensor_response', () => {
    const input = { acceleration: [0, 0, 1], rotation: [0, 0, 0], time: 1 };
    const first = sensorResponse({ q: 0, v: 0, time: 0 }, input, .01);
    const second = sensorResponse({ q: 0, v: 0, time: 0 }, input, .01);
    const rest = sensorResponse({ q: 0, v: 0, time: 0 }, { acceleration: [0, 0, 0], rotation: [0, 0, 0], time: 0 }, .01);
    return { name: 'test_sensor_response', pass: first.q === second.q && first.q !== rest.q && Number.isFinite(first.q), detail: t('tests.sensorDetail', { driven: first.q.toExponential(3), rest: rest.q.toExponential(3) }) };
  });
  run('test_sensor_zero_time', () => {
    const input = { acceleration: [0, 0, 1], rotation: [0, 0, 0], time: 0 };
    const result = sensorResponse({ q: 0, v: 0, time: 0 }, input, .01);
    return { name: 'test_sensor_zero_time', pass: result.q === 0 && result.v === 0 && result.drive === 0, detail: t('tests.sensorDetail', { driven: result.q.toExponential(3), rest: 0 }) };
  });
  run('test_welch_tone', () => {
    const samples = Array.from({ length: 512 }, (_, index) => {
      const time = index / 50;
      return { time, wallTime: time, source: 'synthetic', magnetic: [Math.sin(2 * Math.PI * 5 * time), 0, 0] };
    });
    const spectrum = welchSpectrum(samples, { source: 'synthetic', channel: 'x' });
    return { name: 'test_welch_tone', pass: Math.abs(spectrum.peakFrequency - 5) < .3,
      detail: t('tests.spectrumDetail', { peak: spectrum.peakFrequency.toFixed(3), count: spectrum.count }) };
  });
  run('test_vector_seed', () => {
    const solution = solveSchrodinger('harmonic', { L: 2, omega: 1, V0: 5, a: .5 }, 120, 1);
    const a = seededVectorField(solution, 0, 42, 30), b = seededVectorField(solution, 0, 42, 30), cField = seededVectorField(solution, 0, 43, 30);
    const same = a.trajectory.every((point, i) => point[0] === b.trajectory[i][0] && point[1] === b.trajectory[i][1]);
    const different = a.trajectory[0][0] !== cField.trajectory[0][0] || a.trajectory[0][1] !== cField.trajectory[0][1];
    return { name: 'test_vector_seed', pass: same && different, detail: t('tests.fieldDetail', { seed: 42, points: a.trajectory.length }) };
  });
  run('test_sha256', () => {
    const empty = sha256(''), abc = sha256('abc');
    const pass = empty === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' &&
      abc === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    return { name: 'test_sha256', pass, detail: `empty=${empty.slice(0, 12)}… abc=${abc.slice(0, 12)}…` };
  });
  run('test_tdse_split_frame_observables', async () => {
    const solution = solveSchrodinger('harmonic', { L: 2, omega: 1, V0: 5, a: .5 }, 200, 1);
    const evolved = await simulateEvolution(solution, { initial: 'packet', x0: -1, p0: 2, sigma: .3, duration: .2, steps: 4 });
    const splitNorms = evolved.frames.map(frame => observables(solution.x, frame, solution.dx).norm);
    const first = evolved.frames[0];
    const split = observables(solution.x, first, solution.dx);
    const perPoint = observables(solution.x, Array.from(solution.x, (_, index) => ({ re: first.re[index], im: first.im[index] })), solution.dx);
    const sameObservables = ['ex', 'ep', 'dx', 'dp', 'norm'].every(key => Math.abs(split[key] - perPoint[key]) < 1e-12);
    const pass = evolved.frames.length === 5 && sameObservables && splitNorms.every(norm => Math.abs(norm - 1) < 1e-8) && Math.abs(split.ep - 2) < .02;
    return { name, pass, detail: t('tests.tdseSplitFrame', { frames: evolved.frames.length, drift: evolved.maxNormDrift.toExponential(2), momentum: split.ep.toFixed(5) }) };
  });
  run('test_explicit_ion_configuration', () => {
    const lanthanum = describeSpecies('La', 1, '6s', '[Xe] 6s2');
    let rejected = false;
    try { describeSpecies('La', 1, '6s', '[Xe] 5d1 6s2'); } catch { rejected = true; }
    const pass = lanthanum.configuration.endsWith('6s2') && lanthanum.configurationSource === 'explicit user-supplied configuration' && rejected;
    return { name, pass, detail: t('tests.explicitIon', { configuration: lanthanum.configuration, rejected }) };
  });
  run('test_alchemy_element_bridge', () => {
    const pending = mapElementToAlchemy({ symbol: 'C', massNumber: 12, orbital: '2p', initial: 3, final: 2 });
    const computed = mapElementToAlchemy({ symbol: 'C', massNumber: 12, exactAtomicMassU: 12, orbital: '2p', initial: 3, final: 2, classical: 'Earth', tria: 'Salt' });
    const pass = pending.engine.nuclear.status === 'needs-exact-isotope-mass' && pending.engine.nuclear.result === null &&
      Math.abs(computed.engine.nuclear.result.totalMeV - 92.16173687328998) < 1e-9 &&
      Math.abs(computed.engine.stoichiometry.result - 16.399134127050207) < 1e-9 &&
      computed.engine.pathway.physicalClaim === false && computed.symbolic.physicalClaim === false &&
      computed.symbolic.qualities.element === 'Earth' && computed.symbolic.tria.weights.join(',') === '0,0,1';
    return { name, pass, detail: t('tests.alchemyBridge', { binding: computed.engine.nuclear.result.totalMeV.toFixed(6), yieldGrams: computed.engine.stoichiometry.result.toFixed(6) }) };
  });
  return results;
}
