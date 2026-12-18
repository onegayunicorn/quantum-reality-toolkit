// Two-qubit state-vector laboratory. Pair labels are computational records only.
import { seededRandom } from './solver.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const c = (re = 0, im = 0) => ({ re, im });
const add = (a, b) => c(a.re + b.re, a.im + b.im);
const mul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const complex = value => typeof value === 'number' ? c(value) : value;
const magnitude2 = value => { const z = complex(value); return z.re ** 2 + z.im ** 2; };

export function normalizeState(state) {
  if (!Array.isArray(state) || state.length !== 4 || state.some(value => !Number.isFinite(magnitude2(value)))) throw new Error('A two-qubit state needs four finite complex amplitudes.');
  const norm = Math.sqrt(state.reduce((sum, value) => sum + magnitude2(value), 0));
  if (!(norm > 0) || !Number.isFinite(norm)) throw new Error('State norm must be finite and positive.');
  return state.map(value => { const z = complex(value); return c(z.re / norm, z.im / norm); });
}

export function bellState(kind = 'phi+') {
  const root = Math.SQRT1_2;
  const states = {
    'phi+': [c(root), c(), c(), c(root)],
    'phi-': [c(root), c(), c(), c(-root)],
    'psi+': [c(), c(root), c(root), c()],
    'psi-': [c(), c(root), c(-root), c()]
  };
  if (!states[kind]) throw new Error('Unknown Bell state.');
  return states[kind];
}

export function productState(a0, a1, b0, b1) {
  const normalizePair = (first, second) => {
    if (![first, second].every(value => Number.isFinite(magnitude2(value)))) throw new Error('Qubit amplitudes must be finite.');
    const a = complex(first), b = complex(second);
    const norm = Math.hypot(a.re, a.im, b.re, b.im);
    if (!(norm > 0)) throw new Error('Each qubit needs a non-zero state.');
    return [c(a.re / norm, a.im / norm), c(b.re / norm, b.im / norm)];
  };
  const a = normalizePair(a0, a1), b = normalizePair(b0, b1);
  return normalizeState([mul(a[0], b[0]), mul(a[0], b[1]), mul(a[1], b[0]), mul(a[1], b[1])]);
}

export function applyTwoQubitGate(state, gate) {
  const normalized = normalizeState(state), output = Array.from({ length: 4 }, () => c());
  const matrices = {
    h0: [[1, 0, 1, 0], [0, 1, 0, 1], [1, 0, -1, 0], [0, 1, 0, -1]],
    h1: [[1, 1, 0, 0], [1, -1, 0, 0], [0, 0, 1, 1], [0, 0, 1, -1]],
    cnot01: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0]],
    cnot10: [[1, 0, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0], [0, 1, 0, 0]],
    x0: [[0, 0, 1, 0], [0, 0, 0, 1], [1, 0, 0, 0], [0, 1, 0, 0]],
    x1: [[0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0]]
  };
  if (!matrices[gate]) throw new Error('Unknown gate.');
  const matrix = matrices[gate], factor = gate.startsWith('h') ? Math.SQRT1_2 : 1;
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    output[row] = add(output[row], c(matrix[row][col] * normalized[col].re * factor, matrix[row][col] * normalized[col].im * factor));
  }
  return normalizeState(output);
}

export function reducedDensity(state, qubit = 0) {
  const rho = Array.from({ length: 2 }, () => Array.from({ length: 2 }, () => c()));
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let environment = 0; environment < 2; environment++) {
    const row = qubit === 0 ? i * 2 + environment : environment * 2 + i;
    const col = qubit === 0 ? j * 2 + environment : environment * 2 + j;
    rho[i][j] = add(rho[i][j], mul(state[row], c(state[col].re, -state[col].im)));
  }
  return rho;
}

export function concurrence(state) {
  const [a, b, c1, d] = normalizeState(state);
  // Wootters concurrence for a pure two-qubit state: 2|ad-bc|.
  const determinant = add(mul(a, d), c(-mul(b, c1).re, -mul(b, c1).im));
  return Math.min(1, Math.max(0, 2 * Math.hypot(determinant.re, determinant.im)));
}

export function entanglementEntropy(state) {
  const rho = reducedDensity(normalizeState(state), 0);
  const a = rho[0][0].re, d = rho[1][1].re, offDiagonal = magnitude2(rho[0][1]);
  const discriminant = Math.max(0, (a - d) ** 2 + 4 * offDiagonal);
  const root = Math.sqrt(discriminant), trace = a + d;
  const eigenvalues = [(trace + root) / 2, (trace - root) / 2].map(value => value / trace);
  return -eigenvalues.filter(p => p > 1e-14).reduce((sum, p) => sum + p * Math.log2(p), 0);
}

export function jointProbabilities(state, basisA = 'z', basisB = 'z') {
  const root = Math.SQRT1_2;
  const bases = {
    z: [[c(1), c()], [c(), c(1)]],
    x: [[c(root), c(root)], [c(root), c(-root)]],
    // Rows are the bra vectors of the +1 and -1 Y eigenstates.
    y: [[c(root), c(0, -root)], [c(root), c(0, root)]]
  };
  if (!bases[basisA] || !bases[basisB]) throw new Error('Measurement basis must be x, y, or z.');
  const transform = (input, qubit, basis) => {
    const output = Array.from({ length: 4 }, () => c()), matrix = bases[basis];
    for (let index = 0; index < 4; index++) {
      const outputBit = qubit === 0 ? Math.floor(index / 2) : index % 2;
      for (let inputBit = 0; inputBit < 2; inputBit++) {
        const source = qubit === 0 ? inputBit * 2 + index % 2 : Math.floor(index / 2) * 2 + inputBit;
        output[index] = add(output[index], mul(matrix[outputBit][inputBit], input[source]));
      }
    }
    return output;
  };
  const transformed = transform(transform(normalizeState(state), 0, basisA), 1, basisB);
  const labels = ['00', '01', '10', '11'];
  return labels.map((label, index) => ({ label, probability: magnitude2(transformed[index]) }));
}

export function measurePair(state, shots = 1000, seed = 42, basisA = 'z', basisB = 'z') {
  if (!Number.isInteger(shots) || shots < 1 || shots > 100000) throw new Error('Shots must be from 1 to 100000.');
  const probabilities = jointProbabilities(state, basisA, basisB), random = seededRandom(seed), counts = { '00': 0, '01': 0, '10': 0, '11': 0 };
  for (let shot = 0; shot < shots; shot++) {
    let sample = random(), selected = '11';
    for (const item of probabilities) { sample -= item.probability; if (sample <= 0) { selected = item.label; break; } }
    counts[selected]++;
  }
  const plus = outcome => outcome[0] === '0' ? 1 : -1;
  const correlation = Object.entries(counts).reduce((sum, [outcome, count]) => sum + plus(outcome[0]) * plus(outcome[1]) * count, 0) / shots;
  return { shots, seed, basisA, basisB, counts, probabilities, correlation };
}

export function quantumChsh(state, shots = 5000, seed = 42) {
  // Optimal singlet settings: A in {0,pi/2}, B in {pi/4,-pi/4}; S=E00+E01+E10-E11.
  const settings = [[0, Math.PI / 4], [0, -Math.PI / 4], [Math.PI / 2, Math.PI / 4], [Math.PI / 2, -Math.PI / 4]];
  const signs = [1, 1, 1, -1];
  const rotatedRows = settings.map(([a, b], index) => rotatedMeasurement(state, a, b, shots, seed + index * 7919, signs[index]));
  const S = rotatedRows.reduce((sum, row) => sum + row.weight * row.correlation, 0);
  const idealS = rotatedRows.reduce((sum, row) => sum + row.weight * row.idealCorrelation, 0);
  return { rows: rotatedRows, S, idealS, shots, seed, bound: 2 };
}

function rotateY(state, angle, qubit) {
  const cosine = Math.cos(angle / 2), sine = Math.sin(angle / 2), output = Array.from({ length: 4 }, () => c());
  for (let index = 0; index < 4; index++) {
    const bit = qubit === 0 ? Math.floor(index / 2) : index % 2;
    const partner = qubit === 0 ? (1 - bit) * 2 + index % 2 : Math.floor(index / 2) * 2 + 1 - bit;
    const own = state[index], other = state[partner];
    // R_y(-angle) = [[cos,sin],[-sin,cos]].
    output[index] = bit === 0
      ? c(cosine * own.re + sine * other.re, cosine * own.im + sine * other.im)
      : c(-sine * other.re + cosine * own.re, -sine * other.im + cosine * own.im);
  }
  return normalizeState(output);
}

function rotatedMeasurement(state, angleA, angleB, shots, seed, weight) {
  const rotated = rotateY(rotateY(normalizeState(state), -angleA, 0), -angleB, 1);
  const result = measurePair(rotated, shots, seed);
  const ideal = Object.entries(result.probabilities).reduce((sum, item) => {
    const signA = item.label[0] === '0' ? 1 : -1, signB = item.label[1] === '0' ? 1 : -1;
    return sum + signA * signB * item.probability;
  }, 0);
  return { ...result, angleA, angleB, weight, idealCorrelation: ideal };
}

export function appendHashRecord(records, payload, sha256) {
  const previous = records.length ? records[records.length - 1].hash : '0'.repeat(64);
  const body = JSON.stringify({ sequence: records.length + 1, previous, payload });
  return [...records, { sequence: records.length + 1, previous, payload, hash: sha256(body), body }];
}

export function verifyHashChain(records, sha256) {
  let previous = '0'.repeat(64);
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    const canonical = JSON.stringify({ sequence: record.sequence, previous, payload: record.payload });
    if (record.sequence !== index + 1 || record.previous !== previous || record.body !== canonical || record.hash !== sha256(canonical)) {
      return { valid: false, failedAt: index + 1 };
    }
    previous = record.hash;
  }
  return { valid: true, failedAt: null, count: records.length };
}

export function runEntanglementChecks() {
  const results = [];
  const run = (name, callback) => { try { results.push(callback()); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_entanglement_bell_metrics', () => {
    const bell = bellState('phi+'), product = productState(c(1), c(), c(1), c());
    const created = applyTwoQubitGate(applyTwoQubitGate(productState(c(1), c(), c(1), c()), 'h0'), 'cnot01');
    const pass = Math.abs(concurrence(bell) - 1) < 1e-12 && Math.abs(entanglementEntropy(bell) - 1) < 1e-12 && concurrence(product) < 1e-12 && Math.abs(concurrence(created) - 1) < 1e-12;
    return { name, pass, detail: t('tests.entanglementBell', { bell: concurrence(bell), product: concurrence(product), created: concurrence(created) }) };
  });
  run('test_entanglement_probabilities_chsh', () => {
    const singlet = bellState('psi-'), z = jointProbabilities(singlet), chsh = quantumChsh(singlet, 3000, 42);
    const pass = Math.abs(z[1].probability - 0.5) < 1e-12 && Math.abs(z[2].probability - 0.5) < 1e-12 && Math.abs(chsh.idealS + 2 * Math.SQRT2) < 1e-9;
    return { name, pass, detail: t('tests.entanglementChsh', { ideal: chsh.idealS, sampled: chsh.S }) };
  });
  run('test_entanglement_hash_chain', () => {
    const fakeSha = value => String(value.length).padStart(64, '0');
    const records = appendHashRecord([], { event: 'simulated pair' }, fakeSha);
    const valid = verifyHashChain(records, fakeSha).valid;
    const tampered = verifyHashChain([{ ...records[0], payload: { event: 'changed' } }], fakeSha).valid;
    return { name, pass: valid && !tampered, detail: t('tests.entanglementHash', { valid, tampered }) };
  });
  return results;
}
