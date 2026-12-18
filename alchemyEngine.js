// Validated physical equations and explicitly symbolic alchemical mappings.
// SI units are used at this API boundary unless a function name states otherwise.
export const R_GAS = 8.31446261815324;
export const AVOGADRO = 6.02214076e23;
export const ATOMIC_MASS_UNIT_MEV = 931.49410242;
export const HYDROGEN_ATOMIC_MASS_U = 1.00782503223;
export const NEUTRON_MASS_U = 1.00866491595;
export const CM_TO_RAD_PER_PS = 2 * Math.PI * 299792458 * 100 / 1e12;

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new Error(`${name} must be finite.`);
  return value;
};
const positive = (value, name) => {
  finite(value, name);
  if (value <= 0) throw new Error(`${name} must be positive.`);
  return value;
};

export function gibbsFreeEnergy(deltaH, deltaS, temperature = 298.15) {
  positive(temperature, 'Temperature');
  return finite(deltaH, 'Enthalpy') - temperature * finite(deltaS, 'Entropy');
}

export function arrheniusRate(prefactor, activationEnergy, temperature) {
  positive(prefactor, 'Prefactor'); positive(temperature, 'Temperature');
  return prefactor * Math.exp(-finite(activationEnergy, 'Activation energy') / (R_GAS * temperature));
}

export function clausiusClapeyron(p1, t1, t2, deltaHvap) {
  positive(p1, 'Initial pressure'); positive(t1, 'Initial temperature'); positive(t2, 'Final temperature');
  return p1 * Math.exp(-finite(deltaHvap, 'Vaporization enthalpy') / R_GAS * (1 / t2 - 1 / t1));
}

export function stokesVelocity(radius, particleDensity, fluidDensity, viscosity, gravity = 9.80665) {
  positive(radius, 'Radius'); positive(viscosity, 'Viscosity'); positive(gravity, 'Gravity');
  finite(particleDensity, 'Particle density'); positive(fluidDensity, 'Fluid density');
  const velocity = 2 * radius ** 2 * (particleDensity - fluidDensity) * gravity / (9 * viscosity);
  const reynolds = fluidDensity * Math.abs(velocity) * 2 * radius / viscosity;
  return { velocity, reynolds, stokesRegime: reynolds < 1 };
}

export function michaelisMenten(vmax, km, substrate) {
  positive(vmax, 'Vmax');
  if (!Number.isFinite(km) || km < 0 || !Number.isFinite(substrate) || substrate < 0 || km + substrate <= 0) {
    throw new Error('Km and substrate must be non-negative with a positive sum.');
  }
  return vmax * substrate / (km + substrate);
}

export function radioactiveDecay(initialAtoms, halfLifeSeconds, elapsedSeconds) {
  positive(initialAtoms, 'Initial atoms'); positive(halfLifeSeconds, 'Half-life');
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) throw new Error('Elapsed time must be non-negative.');
  const lambda = Math.LN2 / halfLifeSeconds;
  const remaining = initialAtoms * Math.exp(-lambda * elapsedSeconds);
  return { remaining, daughter: initialAtoms - remaining, activity: lambda * remaining, lambda };
}

// Atomic masses include electrons, so use Z hydrogen atoms rather than Z bare protons.
export function nuclearBindingEnergy(z, a, atomicMassU) {
  if (!Number.isInteger(z) || !Number.isInteger(a) || z < 1 || a < z) throw new Error('Invalid Z or mass number.');
  positive(atomicMassU, 'Atomic mass');
  const massDefect = z * HYDROGEN_ATOMIC_MASS_U + (a - z) * NEUTRON_MASS_U - atomicMassU;
  const total = massDefect * ATOMIC_MASS_UNIT_MEV;
  return { totalMeV: total, perNucleonMeV: total / a, massDefectU: massDefect };
}

export function stoichiometricYield(reactantMass, reactantMolarMass, productMolarMass, reactantCoefficient = 1, productCoefficient = 1) {
  positive(reactantMass, 'Reactant mass'); positive(reactantMolarMass, 'Reactant molar mass'); positive(productMolarMass, 'Product molar mass');
  positive(reactantCoefficient, 'Reactant coefficient'); positive(productCoefficient, 'Product coefficient');
  return reactantMass / reactantMolarMass * productCoefficient / reactantCoefficient * productMolarMass;
}

export function dilution(finalConcentration, finalVolume, initialVolume) {
  positive(finalConcentration, 'Final concentration'); positive(finalVolume, 'Final volume'); positive(initialVolume, 'Initial volume');
  if (initialVolume > finalVolume) throw new Error('Initial volume cannot exceed final volume for dilution.');
  return { initialConcentration: finalConcentration * finalVolume / initialVolume, soluteAmount: finalConcentration * finalVolume };
}

export const ELEMENTS = [
  { name: 'Fire', hot: 1, wet: -1, qualities: 'hot + dry' },
  { name: 'Air', hot: 1, wet: 1, qualities: 'hot + wet' },
  { name: 'Water', hot: -1, wet: 1, qualities: 'cold + wet' },
  { name: 'Earth', hot: -1, wet: -1, qualities: 'cold + dry' }
];

export function classifyQualities(hot, wet) {
  finite(hot, 'Hot/cold coordinate'); finite(wet, 'Wet/dry coordinate');
  if (Math.abs(hot) > 1 || Math.abs(wet) > 1) throw new Error('Quality coordinates must be between -1 and 1.');
  if (hot === 0 || wet === 0) return { element: 'Mixed / boundary', vector: [hot, wet], symbolic: true };
  const element = ELEMENTS.find(item => Math.sign(item.hot) === Math.sign(hot) && Math.sign(item.wet) === Math.sign(wet));
  return { element: element.name, vector: [hot, wet], qualities: element.qualities, symbolic: true };
}

export function normalizeTria(sulfur, mercury, salt) {
  [sulfur, mercury, salt].forEach(value => finite(value, 'Tria Prima weight'));
  if (sulfur < 0 || mercury < 0 || salt < 0) throw new Error('Tria Prima weights must be non-negative.');
  const sum = sulfur + mercury + salt;
  positive(sum, 'Tria Prima sum');
  return { weights: [sulfur / sum, mercury / sum, salt / sum], inputSum: sum, symbolic: true };
}

export function transmutationCandidates(fromZ, toZ) {
  if (!Number.isInteger(fromZ) || !Number.isInteger(toZ) || fromZ < 1 || toZ < 1) throw new Error('Atomic numbers must be positive integers.');
  const difference = toZ - fromZ;
  return {
    candidates: difference < 0 ? ['electron capture', 'beta-plus decay'] : difference > 0 ? ['beta-minus decay'] : ['isomeric transition'],
    steps: Math.abs(difference),
    caveat: 'Atomic numbers alone do not determine the actual pathway; isotope masses, energetics, and selection rules are required.'
  };
}

// Adolphs & Renger (2006), C. tepidum trimer site energies and point-dipole f=0.8 couplings.
// Energies/couplings are cm^-1; dynamics below converts them to rad/ps.
export const FMO_SITE_ENERGIES = [12410, 12530, 12210, 12320, 12480, 12630, 12440];
const FMO_COUPLINGS = [
  [0, 1, -87.7], [0, 2, 5.5], [0, 3, -5.9], [0, 4, 6.7], [0, 5, -13.7], [0, 6, -9.9],
  [1, 2, 30.8], [1, 3, 8.2], [1, 4, 0.7], [1, 5, 11.8], [1, 6, 4.3],
  [2, 3, -53.5], [2, 4, -2.2], [2, 5, -9.6], [2, 6, 6.0],
  [3, 4, -70.7], [3, 5, -17.0], [3, 6, -63.3], [4, 5, 81.1], [4, 6, -1.3], [5, 6, 39.7]
];
const FMO_MEAN_ENERGY = FMO_SITE_ENERGIES.reduce((sum, value) => sum + value, 0) / 7;
export const FMO_HAMILTONIAN = Array.from({ length: 7 }, (_, i) => Array.from({ length: 7 }, (_, j) => {
  // Subtracting the mean site energy is a global phase transformation. It leaves
  // every population, coherence magnitude, purity and sink probability unchanged,
  // while avoiding unnecessarily stiff RK4 steps from the ~12,000 cm^-1 offset.
  if (i === j) return (FMO_SITE_ENERGIES[i] - FMO_MEAN_ENERGY) * CM_TO_RAD_PER_PS;
  const coupling = FMO_COUPLINGS.find(([a, b]) => (a === i && b === j) || (a === j && b === i));
  return (coupling ? coupling[2] : 0) * CM_TO_RAD_PER_PS;
}));

const c = (re = 0, im = 0) => ({ re, im });
const add = (a, b) => c(a.re + b.re, a.im + b.im);
const scale = (a, factor) => c(a.re * factor, a.im * factor);

function fmoDerivative(state, dephasing, sinkRate, sinkSite = 2) {
  const n = 7, size = n * n, rho = state.slice(0, size), out = Array.from({ length: size + 1 }, () => c());
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let commRe = 0, commIm = 0;
    for (let k = 0; k < n; k++) {
      const left = rho[k * n + j], right = rho[i * n + k];
      commRe += FMO_HAMILTONIAN[i][k] * left.re - right.re * FMO_HAMILTONIAN[k][j];
      commIm += FMO_HAMILTONIAN[i][k] * left.im - right.im * FMO_HAMILTONIAN[k][j];
    }
    let value = c(commIm, -commRe); // -i[H,rho]
    const index = i * n + j;
    if (i !== j) value = add(value, scale(rho[index], -dephasing));
    const sinkFactor = (i === sinkSite ? 1 : 0) + (j === sinkSite ? 1 : 0);
    if (sinkFactor) value = add(value, scale(rho[index], -sinkRate * sinkFactor / 2));
    out[index] = value;
  }
  out[size] = c(sinkRate * rho[sinkSite * n + sinkSite].re, 0);
  return out;
}

function rk4(state, dt, dephasing, sinkRate) {
  const k1 = fmoDerivative(state, dephasing, sinkRate);
  const k2 = fmoDerivative(state.map((value, i) => add(value, scale(k1[i], dt / 2))), dephasing, sinkRate);
  const k3 = fmoDerivative(state.map((value, i) => add(value, scale(k2[i], dt / 2))), dephasing, sinkRate);
  const k4 = fmoDerivative(state.map((value, i) => add(value, scale(k3[i], dt))), dephasing, sinkRate);
  return state.map((value, i) => add(value, scale(add(add(k1[i], scale(k2[i], 2)), add(scale(k3[i], 2), k4[i])), dt / 6)));
}

const cmul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);

// Jacobi diagonalisation with eigenvectors for a small real symmetric matrix.
// vectors[j][k] is component k of the eigenvector paired with values[j].
function symmetricEigenpairs(input) {
  const n = input.length, a = input.map(row => row.slice());
  const v = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
    if (off < 1e-30) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const apq = a[p][q];
      if (Math.abs(apq) < 1e-300) continue;
      const tau = (a[q][q] - a[p][p]) / (2 * apq);
      const tangent = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
      const cosine = 1 / Math.sqrt(1 + tangent * tangent), sine = tangent * cosine;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = cosine * akp - sine * akq; a[k][q] = sine * akp + cosine * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = cosine * apk - sine * aqk; a[q][k] = sine * apk + cosine * aqk; }
      for (let k = 0; k < n; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = cosine * vkp - sine * vkq; v[k][q] = sine * vkp + cosine * vkq; }
    }
  }
  const order = [...Array(n).keys()].sort((x, y) => a[x][x] - a[y][y]);
  return { values: order.map(i => a[i][i]), vectors: order.map(j => v.map(row => row[j])) };
}

// Exact one-step propagator exp(-iHdt) for the real symmetric FMO Hamiltonian.
function fmoPropagator(dt) {
  const { values, vectors } = symmetricEigenpairs(FMO_HAMILTONIAN);
  const U = Array.from({ length: 7 }, () => Array.from({ length: 7 }, () => c()));
  values.forEach((energy, j) => {
    const phase = -energy * dt, factor = c(Math.cos(phase), Math.sin(phase));
    for (let m = 0; m < 7; m++) for (let k = 0; k < 7; k++) {
      U[m][k] = add(U[m][k], scale(factor, vectors[j][m] * vectors[j][k]));
    }
  });
  return U;
}

// Closed-system step rho -> U rho U-dagger on the 7x7 block; the sink entry is carried over.
function fmoUnitaryStep(state, U) {
  const n = 7, rho = state.slice(0, n * n);
  const left = Array.from({ length: n * n }, () => c());
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let sum = c();
    for (let k = 0; k < n; k++) sum = add(sum, cmul(U[i][k], rho[k * n + j]));
    left[i * n + j] = sum;
  }
  const next = state.slice();
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let sum = c();
    for (let k = 0; k < n; k++) sum = add(sum, cmul(left[i * n + k], c(U[j][k].re, -U[j][k].im)));
    next[i * n + j] = sum;
  }
  return next;
}

function symmetricEigenvalues(input) {
  const n = input.length, a = input.map(row => row.slice());
  for (let iteration = 0; iteration < 60 * n * n; iteration++) {
    let p = 0, q = 1, largest = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(a[i][j]) > largest) {
      largest = Math.abs(a[i][j]); p = i; q = j;
    }
    if (largest < 1e-13) break;
    const tau = (a[q][q] - a[p][p]) / (2 * a[p][q]);
    const tangent = Math.sign(tau || 1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
    const cosine = 1 / Math.sqrt(1 + tangent * tangent), sine = tangent * cosine;
    const app = a[p][p], aqq = a[q][q], apq = a[p][q];
    a[p][p] = app - tangent * apq; a[q][q] = aqq + tangent * apq; a[p][q] = a[q][p] = 0;
    for (let k = 0; k < n; k++) if (k !== p && k !== q) {
      const akp = a[k][p], akq = a[k][q];
      a[k][p] = a[p][k] = cosine * akp - sine * akq;
      a[k][q] = a[q][k] = sine * akp + cosine * akq;
    }
  }
  return a.map((row, i) => row[i]).sort((x, y) => x - y);
}

export function fmoMetrics(state, includeEntropy = false) {
  const n = 7, size = n * n, rho = state.slice(0, size);
  const trace = Array.from({ length: n }, (_, i) => rho[i * n + i].re).reduce((a, b) => a + b, 0);
  const purity = rho.reduce((sum, value) => sum + value.re ** 2 + value.im ** 2, 0);
  let entropy = null;
  if (includeEntropy && trace > 1e-14) {
    const real = Array.from({ length: 2 * n }, () => Array(2 * n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const value = rho[i * n + j], re = value.re / trace, im = value.im / trace;
      real[i][j] = re; real[i][j + n] = -im; real[i + n][j] = im; real[i + n][j + n] = re;
    }
    // This real representation duplicates every Hermitian eigenvalue.
    const eigenvalues = symmetricEigenvalues(real).filter((_, index) => index % 2 === 0);
    entropy = -eigenvalues.filter(value => value > 1e-12).reduce((sum, value) => sum + value * Math.log2(value), 0);
  }
  return { trace, sink: state[size].re, purity, normalizedPurity: trace > 1e-14 ? purity / (trace * trace) : null, entropy };
}

export function simulateFMO({ initialSite = 0, dephasing = 0.15, sinkRate = 0.8, duration = 5, dt = 0.005 } = {}) {
  if (!Number.isInteger(initialSite) || initialSite < 0 || initialSite > 6) throw new Error('Initial site must be from 1 to 7.');
  positive(duration, 'Duration'); positive(dt, 'Time step');
  const stepRatio = duration / dt, steps = Math.round(stepRatio);
  if (duration > 20 || dt > 0.05 || steps < 1 || steps > 4000 || Math.abs(stepRatio - steps) > 1e-9) throw new Error('Duration/dt must be an integer from 1 to 4000, with duration <=20 ps and dt <=0.05 ps.');
  if (![dephasing, sinkRate].every(value => Number.isFinite(value) && value >= 0 && value <= 20)) throw new Error('Rates must be from 0 to 20 ps^-1.');
  const size = 50;
  let state = Array.from({ length: size }, () => c()); state[initialSite * 7 + initialSite] = c(1);
  const history = [];
  const record = (step, entropy = false) => {
    const metrics = fmoMetrics(state, entropy);
    history.push({ t: step * dt, populations: Array.from({ length: 7 }, (_, i) => state[i * 7 + i].re), ...metrics });
  };
  const closed = dephasing === 0 && sinkRate === 0;
  const propagator = closed ? fmoPropagator(dt) : null;
  record(0, true);
  for (let step = 1; step <= steps; step++) {
    state = closed ? fmoUnitaryStep(state, propagator) : rk4(state, dt, dephasing, sinkRate);
    record(step, step % 25 === 0 || step === steps);
  }
  const final = history[history.length - 1];
  if (![final.trace, final.sink, final.purity].every(Number.isFinite) || final.trace < -1e-8 || final.sink < -1e-8) throw new Error('The FMO integration became non-finite; reduce the time step or rates.');
  return { history, final, initialSite, dephasing, sinkRate, duration: steps * dt, dt, steps,
    traceError: Math.abs(final.trace + final.sink - 1), efficiency: final.sink,
    method: (closed ? 'Closed system: exact unitary propagation exp(-iHdt).' : 'Open system: RK4 Lindblad, -i[H,rho] + local dephasing + one irreversible sink at site 3.') + ' Hamiltonian from Adolphs & Renger (2006), f=0.8 point-dipole couplings.' };
}

export function runAlchemyChecks() {
  const results = [];
  const run = (name, callback) => { try { results.push({ ...callback(), name }); } catch (error) { results.push({ name, pass: false, detail: String(error) }); } };
  run('test_alchemy_thermodynamics', () => {
    const gibbs = gibbsFreeEnergy(10000, 20, 300), arrhenius = arrheniusRate(3.2e4, 0, 298.15);
    const pressure = clausiusClapeyron(101325, 300, 300, 40000);
    const pass = Math.abs(gibbs - 4000) < 1e-8 && arrhenius === 3.2e4 && Math.abs(pressure - 101325) < 1e-8;
    return { name, pass, detail: t('tests.alchemyThermo', { gibbs, arrhenius, pressure }) };
  });
  run('test_alchemy_kinetics_separation', () => {
    const stokes = stokesVelocity(1e-6, 2000, 1000, 0.001), mm = michaelisMenten(12, 2, 2);
    const expectedVelocity = 2 * (1e-6) ** 2 * (2000 - 1000) * 9.80665 / (9 * 0.001);
    const pass = Math.abs(stokes.velocity - expectedVelocity) < 1e-12 && stokes.stokesRegime && mm === 6;
    return { name, pass, detail: t('tests.alchemyKinetics', { velocity: stokes.velocity, reynolds: stokes.reynolds, mm }) };
  });
  run('test_alchemy_nuclear', () => {
    const decay = radioactiveDecay(1000, 64.14 * 3600, 64.14 * 3600);
    const binding = nuclearBindingEnergy(2, 4, 4.00260325413);
    const pass = Math.abs(decay.remaining - 500) < 1e-9 && Math.abs(decay.daughter - 500) < 1e-9 && Math.abs(binding.totalMeV - 28.2957) < 0.01;
    return { name, pass, detail: t('tests.alchemyNuclear', { remaining: decay.remaining, binding: binding.totalMeV }) };
  });
  run('test_alchemy_fmo_trace_purity', () => {
    const unitary = simulateFMO({ duration: 0.2, dt: 0.01, dephasing: 0, sinkRate: 0 });
    const open = simulateFMO({ duration: 1, dt: 0.01, dephasing: 0.15, sinkRate: 0.8 });
    const pass = unitary.traceError < 1e-8 && Math.abs(unitary.final.purity - 1) < 1e-6 && open.traceError < 1e-8 && open.final.sink > 0 && open.final.normalizedPurity <= 1.000001;
    return { name, pass, detail: t('tests.alchemyFmo', { trace: open.traceError, purity: unitary.final.purity, sink: open.final.sink }) };
  });
  run('test_alchemy_symbolic_boundaries', () => {
    const elements = ELEMENTS.reduce((sum, element) => sum + element.hot + element.wet, 0);
    const tria = normalizeTria(2, 3, 5), pathway = transmutationCandidates(80, 79);
    const pass = elements === 0 && tria.weights.reduce((a, b) => a + b, 0) === 1 && pathway.candidates.includes('electron capture');
    return { name, pass, detail: t('tests.alchemySymbolic', { sum: elements, weights: tria.weights.join(', ') }) };
  });
  return results;
}
