// Dependency-free CommonJS project for Node 14+. Strings are exported into ZIP.
const constants = `// Frozen SI and counterfactual sets; validators never mutate them.
const RealConstants = Object.freeze({ G: 6.67430e-11, c: 299792458, h: 6.62607015e-34, hbar: 1.054571817e-34, e: -1.602176634e-19 });
const OppositeConstants = Object.freeze({ G: -6.67430e-11, c: -299792458, h: 1 / 6.62607015e-34, hbar: 1 / 1.054571817e-34, e: 1.602176634e-19, enableRelativisticMassIncrease: false, enableQuantumTunnelling: true });
// Raw 1/h has units (J s)^-1 and is NOT a valid hbar replacement.
function validateConstants(config) {
  if (!config || ![config.G, config.c, config.h, config.e].every(Number.isFinite) || config.c === 0 || config.h === 0) throw new Error('Invalid constant set.');
  return Object.freeze(Object.assign({}, config));
}
module.exports = { RealConstants, OppositeConstants, validateConstants };
`;

const solver = `// Correctly signed gravity and unitary complex Schrodinger solvers.
const { RealConstants, validateConstants } = require('./oppositeConstants');
function gravityTrajectory(options, constants) {
  const config = validateConstants(constants || RealConstants);
  const centralMass = options.centralMass, testMass = options.testMass === undefined ? 1 : options.testMass;
  const x0 = options.x0, v0 = options.v0 || 0, dt = options.dt, steps = options.steps;
  const softening = options.softening || 0, massRule = options.massRule || 'none', speedScale = options.speedScale || 1;
  if (![centralMass, testMass, x0, v0, dt, softening, speedScale].every(Number.isFinite) || centralMass <= 0 || testMass <= 0 || x0 <= 0 || dt <= 0 || softening < 0 || speedScale <= 0) throw new Error('Invalid gravity inputs.');
  if (!Number.isInteger(steps) || steps < 1 || steps > 200000) throw new Error('Invalid steps.');
  let x = x0, v = v0; const rows = [{ t: 0, x, v }];
  for (let step = 1; step <= steps; step++) {
    const effectiveMass = massRule === 'linear-decrease' ? Math.max(0.05 * testMass, testMass * (1 - Math.abs(v) / speedScale)) : testMass;
    // a=-G*M*m/(r^2*m_eff). Positive G attracts toward the origin.
    const a = -config.G * centralMass * testMass / ((x * x + softening * softening) * effectiveMass);
    v += a * dt; x += v * dt;
    if (!Number.isFinite(x) || !Number.isFinite(v) || x <= 0) throw new Error('Singular or non-finite trajectory.');
    rows.push({ t: step * dt, x, v, effectiveMass });
  }
  return rows;
}
// m=1 and dimensionless hbarScale. Evolution coefficient is hbarScale/2;
// physical kinetic energy scales as hbarScale^2. Crank-Nicolson is unitary.
function schrodinger1D(options) {
  const xMin = options.xMin === undefined ? -10 : options.xMin, xMax = options.xMax === undefined ? 10 : options.xMax;
  const nx = options.nx || 121, duration = options.duration || 0.5, steps = options.steps || 40;
  const x0 = options.x0 || 0, p0 = options.p0 || 0, sigma = options.sigma || 1, hbarScale = options.hbarScale || 1;
  if (!(xMax > xMin) || !(sigma > 0) || !(duration > 0) || !(hbarScale > 0) || !Number.isInteger(nx) || nx < 33 || nx > 401 || nx % 2 === 0 || !Number.isInteger(steps) || steps < 1 || steps > 400) throw new Error('Invalid wave inputs.');
  const dx = (xMax - xMin) / (nx - 1), dt = duration / steps, n = nx - 2;
  const x = new Float64Array(nx); let re = new Float64Array(nx), im = new Float64Array(nx), norm = 0;
  for (let i = 0; i < nx; i++) x[i] = xMin + i * dx;
  for (let i = 1; i < nx - 1; i++) { const envelope = Math.exp(-Math.pow(x[i] - x0, 2) / (4 * sigma * sigma)); re[i] = envelope * Math.cos(p0 * x[i] / hbarScale); im[i] = envelope * Math.sin(p0 * x[i] / hbarScale); norm += (re[i] * re[i] + im[i] * im[i]) * dx; }
  norm = Math.sqrt(norm); if (!(norm > 0)) throw new Error('Packet outside domain.');
  for (let i = 0; i < nx; i++) { re[i] /= norm; im[i] /= norm; }
  const diagonal = new Float64Array(n), off = new Float64Array(n - 1);
  for (let i = 0; i < n; i++) diagonal[i] = hbarScale / (dx * dx);
  for (let i = 0; i < n - 1; i++) off[i] = -0.5 * hbarScale / (dx * dx);
  const frames = [{ re: re.slice(), im: im.slice() }], norms = [1], energies = [];
  function record() {
    let total = 0, energy = 0;
    for (let i = 0; i < n; i++) { const j = i + 1, r = re[j], q = im[j]; let hr = diagonal[i] * r, hi = diagonal[i] * q; if (i > 0) { hr += off[i - 1] * re[j - 1]; hi += off[i - 1] * im[j - 1]; } if (i < n - 1) { hr += off[i] * re[j + 1]; hi += off[i] * im[j + 1]; } total += (r * r + q * q) * dx; energy += (r * hr + q * hi) * dx; }
    norms.push(total); energies.push(hbarScale * energy / total);
  }
  record();
  for (let step = 0; step < steps; step++) {
    const rhsRe = new Float64Array(n), rhsIm = new Float64Array(n);
    for (let i = 0; i < n; i++) { const j = i + 1; let hr = diagonal[i] * re[j], hi = diagonal[i] * im[j]; if (i > 0) { hr += off[i - 1] * re[j - 1]; hi += off[i - 1] * im[j - 1]; } if (i < n - 1) { hr += off[i] * re[j + 1]; hi += off[i] * im[j + 1]; } rhsRe[i] = re[j] + dt * hi / 2; rhsIm[i] = im[j] - dt * hr / 2; }
    const next = solveSystem(diagonal, off, dt, rhsRe, rhsIm); re = new Float64Array(nx); im = new Float64Array(nx);
    for (let i = 0; i < n; i++) { re[i + 1] = next.re[i]; im[i + 1] = next.im[i]; }
    frames.push({ re: re.slice(), im: im.slice() }); record();
  }
  const maxNormDrift = Math.max.apply(null, norms.map(value => Math.abs(value - 1)));
  const maxEnergyDrift = Math.max.apply(null, energies.map(value => Math.abs(value - energies[0])));
  return { x, dx, frames, norms, energies, maxNormDrift, maxEnergyDrift, stable: maxNormDrift < 1e-8 && maxEnergyDrift < 1e-7 };
}
function solveSystem(diagonal, off, dt, rhsRe, rhsIm) {
  const n = diagonal.length, dR = new Float64Array(n), dI = new Float64Array(n), cR = new Float64Array(n), cI = new Float64Array(n);
  function div(a, b, r, i) { const d = r * r + i * i; return [(a * r + b * i) / d, (b * r - a * i) / d]; }
  for (let i = 0; i < n; i++) { dR[i] = 1; dI[i] = dt * diagonal[i] / 2; }
  let q = div(0, dt * off[0] / 2, dR[0], dI[0]); cR[0] = q[0]; cI[0] = q[1];
  for (let i = 1; i < n; i++) { const li = dt * off[i - 1] / 2, pr = -li * cI[i - 1], pi = li * cR[i - 1]; dR[i] -= pr; dI[i] -= pi; if (i < n - 1) { q = div(0, dt * off[i] / 2, dR[i], dI[i]); cR[i] = q[0]; cI[i] = q[1]; } }
  const yR = new Float64Array(n), yI = new Float64Array(n), outR = new Float64Array(n), outI = new Float64Array(n);
  q = div(rhsRe[0], rhsIm[0], dR[0], dI[0]); yR[0] = q[0]; yI[0] = q[1];
  for (let i = 1; i < n; i++) { const li = dt * off[i - 1] / 2, pr = -li * yI[i - 1], pi = li * yR[i - 1]; q = div(rhsRe[i] - pr, rhsIm[i] - pi, dR[i], dI[i]); yR[i] = q[0]; yI[i] = q[1]; }
  outR[n - 1] = yR[n - 1]; outI[n - 1] = yI[n - 1];
  for (let i = n - 2; i >= 0; i--) { const pr = cR[i] * outR[i + 1] - cI[i] * outI[i + 1], pi = cR[i] * outI[i + 1] + cI[i] * outR[i + 1]; outR[i] = yR[i] - pr; outI[i] = yI[i] - pi; }
  return { re: outR, im: outI };
}
function waveStatistics(result) {
  return result.frames.map(function(frame, index) { let norm = 0, mean = 0, second = 0; for (let i = 0; i < result.x.length; i++) { const p = frame.re[i] * frame.re[i] + frame.im[i] * frame.im[i]; norm += p * result.dx; mean += result.x[i] * p * result.dx; second += result.x[i] * result.x[i] * p * result.dx; } mean /= norm; return { time: index, sigma: Math.sqrt(Math.max(0, second / norm - mean * mean)), norm }; });
}
module.exports = { gravityTrajectory, schrodinger1D, waveStatistics };
`;

const tester = `const { RealConstants, OppositeConstants } = require('./oppositeConstants');
const { gravityTrajectory, schrodinger1D, waveStatistics } = require('./solver');
function approxEqual(a, b, eps) { return Math.abs(a - b) <= (eps === undefined ? 1e-6 : eps); }
function last(array) { return array[array.length - 1]; }
function testRepulsiveGravity() { const options = { centralMass: 1e12, testMass: 1, x0: 10, v0: 0, dt: 0.001, steps: 100, softening: 0.01 }; const real = last(gravityTrajectory(options, RealConstants)), opposite = last(gravityTrajectory(options, OppositeConstants)); const pass = real.x < 10 && real.v < 0 && opposite.x > 10 && opposite.v > 0; console.log(pass ? 'PASS' : 'FAIL', 'gravity direction', real.x, opposite.x); return pass; }
function testSchrodingerSpread() { const result = schrodinger1D({ xMin: -30, xMax: 30, nx: 401, duration: 0.1, steps: 100, sigma: 1, hbarScale: 2 }); const stats = waveStatistics(result), measured = last(stats).sigma, expected = Math.sqrt(1 + Math.pow(2 * 0.1 / 2, 2)); const pass = result.stable && stats.every(s => approxEqual(s.norm, 1, 1e-8)) && Math.abs(measured - expected) < 5e-5; console.log(pass ? 'PASS' : 'FAIL', 'unitary Gaussian spread', measured, expected); return pass; }
function runAll() { const results = [testRepulsiveGravity(), testSchrodingerSpread()]; if (results.some(pass => !pass)) process.exitCode = 1; else console.log('All opposite-reality checks passed.'); return results; }
if (require.main === module) runAll();
module.exports = { approxEqual, testRepulsiveGravity, testSchrodingerSpread, runAll };
`;

const validator = `const { RealConstants, OppositeConstants } = require('./oppositeConstants');
const { gravityTrajectory, schrodinger1D, waveStatistics } = require('./solver');
function compareGravity() { const options = { centralMass: 1e12, testMass: 1, x0: 10, v0: 0, dt: 0.001, steps: 1000, softening: 0.01 }; const real = gravityTrajectory(options, RealConstants), opposite = gravityTrajectory(options, OppositeConstants); console.log('sample,t,x_real,x_opposite,abs_difference'); real.forEach((point, i) => { if (i % 100 === 0 || i === real.length - 1) console.log([i, point.t, point.x, opposite[i].x, Math.abs(point.x - opposite[i].x)].join(',')); }); return { real, opposite }; }
function compareQuantum() { const options = { xMin: -20, xMax: 20, nx: 201, duration: 0.2, steps: 40, sigma: 1 }; const real = waveStatistics(schrodinger1D(options)), opposite = waveStatistics(schrodinger1D(Object.assign({}, options, { hbarScale: 2 }))); console.log('sigma_real_initial', real[0].sigma, 'sigma_real_final', real[real.length - 1].sigma); console.log('sigma_opposite_initial', opposite[0].sigma, 'sigma_opposite_final', opposite[opposite.length - 1].sigma); return { real, opposite }; }
if (require.main === module) { const command = process.argv[2]; if (command === 'gravity') compareGravity(); else if (command === 'quantum') compareQuantum(); else { console.log('Usage: node validator.js gravity|quantum'); process.exitCode = 2; } }
module.exports = { compareGravity, compareQuantum };
`;

export const OPPOSITE_PROJECT_FILES = {
  'opposite-reality/package.json': JSON.stringify({ name: 'opposite-reality-validation', version: '1.0.0', private: true, engines: { node: '>=14' }, scripts: { test: 'node tester.js', 'validate:gravity': 'node validator.js gravity', 'validate:quantum': 'node validator.js quantum' } }, null, 2),
  'opposite-reality/oppositeConstants.js': constants,
  'opposite-reality/solver.js': solver,
  'opposite-reality/tester.js': tester,
  'opposite-reality/validator.js': validator,
  'opposite-reality/README.md': '# Opposite Reality Validation\n\nNode 14+: npm test; node validator.js gravity; node validator.js quantum.\n\nCounterfactual numerical models only. Negative c is not proof of backward time. Raw 1/h_SI has incompatible units and is never inserted into Schrodinger’s equation. hbarScale is a separate dimensionless experiment. The browser complement tunnelling rule is not a physical solver.\n\nThe original paste was rejected: its gravity sign was wrong, its real update was diffusion, it mutated shared constants, and renormalisation hid norm errors. This project uses correct signs, complex Crank–Nicolson propagation, immutable configurations, and analytic Gaussian checks.\n'
};
