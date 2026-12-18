// Independent counterfactual engine. No global constants are mutated.
import { analyticTransmission } from './quantumTunnelling.js';
import { REAL_CONSTANTS, OPPOSITE_CONSTANTS } from './oppositeConstants.js';
export { REAL_CONSTANTS, OPPOSITE_CONSTANTS } from './oppositeConstants.js';
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const finite = (...values) => values.every(Number.isFinite);
export function assertConstants(config) {
  if (!config || !finite(config.G, config.c, config.h, config.e) || config.c === 0 || config.h === 0) throw new Error('Constants must be finite and nonzero.');
  return { ...config };
}

// Two-body radial equation: x is separation from a fixed central mass M.
// a = -G*M/x^2; positive G attracts toward x=0, negative G repels outward.
export function gravityTrajectory(options, config = REAL_CONSTANTS) {
  const { centralMass = 1, testMass = 1, x0 = 10, v0 = 0, dt = .01, steps = 1000, softening = 0, massRule = 'none', speedScale = 1 } = options;
  const constants = assertConstants(config);
  if (!finite(centralMass, testMass, x0, v0, dt, softening, speedScale) || centralMass <= 0 || testMass <= 0 || x0 <= 0 || dt <= 0 || softening < 0 || speedScale <= 0) throw new Error('Require positive masses, separation, dt and speed scale.');
  if (!Number.isInteger(steps) || steps < 1 || steps > 200000) throw new Error('Steps must be an integer from 1 to 200000.');
  let x = x0, v = v0;
  const rows = [{ t: 0, x, v, a: 0, effectiveMass: testMass }];
  for (let step = 1; step <= steps; step++) {
    const speed = Math.abs(v);
    const effectiveMass = massRule === 'linear-decrease' ? Math.max(.05 * testMass, testMass * (1 - speed / speedScale)) : testMass;
    // The force divided by inertial test mass m cancels m. Effective mass is
    // reported separately: this toy rule must not be called relativistic mass.
    const a = -constants.G * centralMass * testMass / ((x * x + softening * softening) * effectiveMass);
    v += a * dt; x += v * dt;
    if (!finite(x, v) || x <= 0) throw new Error('Trajectory reached the singularity or became non-finite; increase softening or reduce dt.');
    rows.push({ t: step * dt, x, v, a, effectiveMass });
  }
  return { rows, config: constants, model: 'fixed central mass; semi-implicit Euler; x>0' };
}

// Complex propagation with m=1 and dimensionless hbarScale.
// i*hbar*dpsi/dt = -(hbar^2/2)d2psi/dx2, so the evolution coefficient
// is hbarScale/2 after dividing by hbar. Energy scales as hbarScale^2.
// Raw 1/hbar_SI is never substituted because its units are incompatible.
export function schrodinger1D(options, config = REAL_CONSTANTS) {
  assertConstants(config);
  const { xMin = -10, xMax = 10, nx = 161, duration = 1, steps = 80, x0 = 0, p0 = 0, sigma = 1, hbarScale = 1 } = options;
  if (!finite(xMin, xMax, duration, x0, p0, sigma, hbarScale) || !(xMax > xMin) || !(sigma > 0) || !(duration > 0) || !(hbarScale > 0)) throw new Error('Invalid domain, packet, duration or hbar scale.');
  if (!Number.isInteger(nx) || nx < 33 || nx > 401 || nx % 2 === 0) throw new Error('nx must be an odd integer from 33 to 401.');
  if (!Number.isInteger(steps) || steps < 1 || steps > 400) throw new Error('Steps must be an integer from 1 to 400.');
  const n = nx - 2, dx = (xMax - xMin) / (nx - 1), dt = duration / steps;
  const x = Float64Array.from({ length: nx }, (_, i) => xMin + i * dx);
  let re = new Float64Array(nx), im = new Float64Array(nx), norm = 0;
  for (let i = 1; i < nx - 1; i++) {
    const envelope = Math.exp(-((x[i] - x0) ** 2) / (4 * sigma * sigma));
    re[i] = envelope * Math.cos(p0 * x[i] / hbarScale); im[i] = envelope * Math.sin(p0 * x[i] / hbarScale);
    norm += (re[i] ** 2 + im[i] ** 2) * dx;
  }
  norm = Math.sqrt(norm);
  if (!(norm > 0)) throw new Error('The initial packet is outside the domain.');
  for (let i = 0; i < nx; i++) { re[i] /= norm; im[i] /= norm; }
  const diagonal = Float64Array.from({ length: n }, () => hbarScale / (dx * dx));
  const off = Float64Array.from({ length: n - 1 }, () => -.5 * hbarScale / (dx * dx));
  const frames = [], times = [], norms = [], energies = [];
  const record = (time) => {
    frames.push({ re: re.slice(), im: im.slice() }); times.push(time);
    let total = 0, energy = 0;
    for (let i = 0; i < n; i++) {
      const index = i + 1, r = re[index], q = im[index];
      let hr = diagonal[i] * r, hi = diagonal[i] * q;
      if (i > 0) { hr += off[i - 1] * re[index - 1]; hi += off[i - 1] * im[index - 1]; }
      if (i < n - 1) { hr += off[i] * re[index + 1]; hi += off[i] * im[index + 1]; }
      total += (r * r + q * q) * dx; energy += (r * hr + q * hi) * dx;
    }
    norms.push(total); energies.push(hbarScale * energy / total);
  };
  record(0);
  for (let step = 1; step <= steps; step++) {
    const rhsRe = new Float64Array(n), rhsIm = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const index = i + 1, r = re[index], q = im[index];
      let hr = diagonal[i] * r, hi = diagonal[i] * q;
      if (i > 0) { hr += off[i - 1] * re[index - 1]; hi += off[i - 1] * im[index - 1]; }
      if (i < n - 1) { hr += off[i] * re[index + 1]; hi += off[i] * im[index + 1]; }
      rhsRe[i] = r + dt * hi / 2; rhsIm[i] = q - dt * hr / 2;
    }
    const next = solveTridiagonal(diagonal, off, dt, rhsRe, rhsIm);
    re = new Float64Array(nx); im = new Float64Array(nx);
    for (let i = 0; i < n; i++) { re[i + 1] = next.re[i]; im[i + 1] = next.im[i]; }
    record(step * dt);
  }
  const maxNormDrift = Math.max(...norms.map(value => Math.abs(value - 1)));
  const maxEnergyDrift = Math.max(...energies.map(value => Math.abs(value - energies[0])));
  return { x, dx, dt, duration, times, frames, norms, energies, maxNormDrift, maxEnergyDrift,
    stable: maxNormDrift < 1e-8 && maxEnergyDrift < 1e-7 && norms.every(Number.isFinite), hbarScale };
}

function solveTridiagonal(diagonal, off, dt, rhsRe, rhsIm) {
  const n = diagonal.length, dRe = new Float64Array(n), dIm = new Float64Array(n), cRe = new Float64Array(n), cIm = new Float64Array(n);
  const divide = (a, b, denominatorRe, denominatorIm) => {
    const denominator = denominatorRe ** 2 + denominatorIm ** 2;
    return [(a * denominatorRe + b * denominatorIm) / denominator, (b * denominatorRe - a * denominatorIm) / denominator];
  };
  for (let i = 0; i < n; i++) {
    dRe[i] = 1; dIm[i] = dt * diagonal[i] / 2;
    if (i < n - 1) dIm[i] = dt * diagonal[i] / 2;
  }
  let q = divide(0, dt * off[0] / 2, dRe[0], dIm[0]); cRe[0] = q[0]; cIm[0] = q[1];
  for (let i = 1; i < n; i++) {
    const lowerRe = 0, lowerIm = dt * off[i - 1] / 2;
    const pr = lowerRe * cRe[i - 1] - lowerIm * cIm[i - 1], pi = lowerRe * cIm[i - 1] + lowerIm * cRe[i - 1];
    dRe[i] -= pr; dIm[i] -= pi;
    if (i < n - 1) { q = divide(0, dt * off[i] / 2, dRe[i], dIm[i]); cRe[i] = q[0]; cIm[i] = q[1]; }
  }
  const yRe = new Float64Array(n), yIm = new Float64Array(n), outRe = new Float64Array(n), outIm = new Float64Array(n);
  q = divide(rhsRe[0], rhsIm[0], dRe[0], dIm[0]); yRe[0] = q[0]; yIm[0] = q[1];
  for (let i = 1; i < n; i++) {
    const lowerIm = dt * off[i - 1] / 2;
    const pr = -lowerIm * yIm[i - 1], pi = lowerIm * yRe[i - 1];
    q = divide(rhsRe[i] - pr, rhsIm[i] - pi, dRe[i], dIm[i]); yRe[i] = q[0]; yIm[i] = q[1];
  }
  outRe[n - 1] = yRe[n - 1]; outIm[n - 1] = yIm[n - 1];
  for (let i = n - 2; i >= 0; i--) {
    const pr = cRe[i] * outRe[i + 1] - cIm[i] * outIm[i + 1], pi = cRe[i] * outIm[i + 1] + cIm[i] * outRe[i + 1];
    outRe[i] = yRe[i] - pr; outIm[i] = yIm[i] - pi;
  }
  return { re: outRe, im: outIm };
}

export function waveStatistics(result) {
  return result.times.map((time, frameIndex) => {
    const frame = result.frames[frameIndex]; let norm = 0, mean = 0, second = 0;
    for (let i = 0; i < result.x.length; i++) {
      const probability = frame.re[i] ** 2 + frame.im[i] ** 2;
      norm += probability * result.dx; mean += result.x[i] * probability * result.dx; second += result.x[i] ** 2 * probability * result.dx;
    }
    mean /= norm; return { time, sigma: Math.sqrt(Math.max(0, second / norm - mean * mean)), mean, norm };
  });
}

export function barrierComparison(height, width, energy, toggle = true) {
  const baseline = analyticTransmission(height, width, energy);
  const complementary = toggle ? 1 - baseline : baseline;
  return { baseline, counterfactual: complementary, model: 'explicit complement rule; not a Schrödinger solution', validProbability: complementary >= 0 && complementary <= 1 };
}

export function validateDivergences(baseline, opposite) {
  if (baseline.length !== opposite.length || !baseline.length || ![...baseline, ...opposite].every(Number.isFinite)) throw new Error('Comparison series must be nonempty, finite, and equal in length.');
  const rows = baseline.map((point, index) => ({ index, baseline: point, opposite: opposite[index], absoluteDifference: Math.abs(point - opposite[index]) }));
  const maxDifference = Math.max(...rows.map(row => row.absoluteDifference));
  return { rows, maxDifference, diverged: maxDifference > 1e-9, independentBaseline: true };
}

export function runOppositeChecks() {
  const results = [], run = (name, callback) => { try { results.push({ ...callback(), name }); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_opposite_gravity_direction', () => {
    const options = { centralMass: 1e12, x0: 10, v0: 0, dt: .001, steps: 100 };
    const real = gravityTrajectory(options, REAL_CONSTANTS).rows.at(-1), opposite = gravityTrajectory(options, OPPOSITE_CONSTANTS).rows.at(-1);
    const pass = real.x < 10 && real.v < 0 && opposite.x > 10 && opposite.v > 0;
    return { name, pass, detail: t('tests.oppositeGravity', { real: real.x, opposite: opposite.x }) };
  });
  run('test_opposite_wave_unitarity', () => {
    const options = { nx: 121, steps: 40, duration: .5, p0: 1 };
    const real = schrodinger1D(options), opposite = schrodinger1D({ ...options, hbarScale: 2 }, OPPOSITE_CONSTANTS);
    const stats = waveStatistics(opposite), pass = real.stable && opposite.stable && stats.at(-1).sigma > stats[0].sigma;
    return { name, pass, detail: t('tests.oppositeWave', { norm: opposite.maxNormDrift, energy: opposite.maxEnergyDrift, sigma: stats.at(-1).sigma }) };
  });
  run('test_opposite_independent_validation', () => {
    const config = assertConstants(OPPOSITE_CONSTANTS), before = config.G;
    const comparison = validateDivergences([1, 2, 3], [1, 4, 2]);
    const pass = comparison.diverged && OPPOSITE_CONSTANTS.G === before && Object.isFrozen(OPPOSITE_CONSTANTS);
    return { name, pass, detail: t('tests.oppositeValidation', { difference: comparison.maxDifference }) };
  });
  run('test_opposite_barrier_complement', () => {
    const result = barrierComparison(5, 1, 2), expected = 1 - analyticTransmission(5, 1, 2);
    return { name, pass: Math.abs(result.counterfactual - expected) < 1e-12 && result.baseline !== result.counterfactual, detail: t('tests.oppositeBarrier', { baseline: result.baseline, opposite: result.counterfactual }) };
  });
  run('test_opposite_gaussian_analytic', () => {
    const hbarScale = 2, duration = .1, sigma = 1;
    const result = schrodinger1D({ xMin: -30, xMax: 30, nx: 401, duration, steps: 100, p0: 0, sigma, hbarScale });
    const measured = waveStatistics(result).at(-1).sigma;
    const expected = Math.sqrt(sigma * sigma + (hbarScale * duration / (2 * sigma)) ** 2);
    const error = Math.abs(measured - expected);
    return { name: 'test_opposite_gaussian_analytic', pass: result.stable && error < 5e-5, detail: t('tests.oppositeGaussian', { measured, expected, error }) };
  });
  run('test_opposite_input_guards', () => {
    let rejected = 0;
    for (const callback of [() => gravityTrajectory({ centralMass: 1, x0: 0, dt: .1, steps: 2 }), () => schrodinger1D({ nx: 120 }), () => validateDivergences([1, NaN], [1, 2]), () => assertConstants({ ...REAL_CONSTANTS, c: 0 })]) {
      try { callback(); } catch { rejected++; }
    }
    return { name: 'test_opposite_input_guards', pass: rejected === 4, detail: t('tests.oppositeGuards', { rejected }) };
  });
  return results;
}
