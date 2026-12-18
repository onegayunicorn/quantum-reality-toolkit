// Finite-difference 1D Schrödinger solver: -0.5 psi'' + V psi = E psi (hbar=m=1)
// Lowest tridiagonal eigenpairs: Sturm-sequence bisection plus inverse iteration.

export function potentialFn(type, p) {
  if (type === 'well') {
    return () => 0;
  }
  if (type === 'finitewell') {
    return x => (Math.abs(x) < p.L / 2 ? 0 : p.V0);
  }
  if (type === 'harmonic') {
    return x => 0.5 * p.omega * p.omega * x * x;
  }
  if (type === 'barrier') {
    return x => (Math.abs(x) < p.a ? p.V0 : 0);
  }
  // double well: V = (V0/5)*(x^2-1)^2  -> minima at x=+-1
  return x => (p.V0 / 5) * Math.pow(x * x - 1, 2);
}

export function domainFor(type, p) {
  if (type === 'well') return [-p.L / 2, p.L / 2];
  if (type === 'finitewell') {
    const h = p.L / 2 + 1.2;
    return [-h, h];
  }
  if (type === 'harmonic') {
    const extent = Math.max(6, 5 / Math.sqrt(p.omega));
    return [-extent, extent];
  }
  if (type === 'barrier') return [-4, 4];
  return [-3.5, 3.5];
}

// Lowest eigenpairs of the symmetric tridiagonal Hamiltonian. Sturm-sequence
// bisection gives each eigenvalue to machine precision, and inverse iteration
// (a Thomas solve) gives its eigenvector. Unlike a short Krylov run, this
// converges at any grid size. The start vector is deterministic.
function countBelow(d, e, x) {
  let count = 0, q = 0;
  for (let i = 0; i < d.length; i++) {
    if (i === 0) q = d[0] - x;
    else {
      if (q === 0) q = 1e-280;
      q = d[i] - x - (e[i - 1] * e[i - 1]) / q;
    }
    if (q < 0) count++;
  }
  return count;
}

function kthEigenvalue(d, e, k) {
  const n = d.length;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const radius = (i > 0 ? Math.abs(e[i - 1]) : 0) + (i < n - 1 ? Math.abs(e[i]) : 0);
    lo = Math.min(lo, d[i] - radius);
    hi = Math.max(hi, d[i] + radius);
  }
  for (let iteration = 0; iteration < 400; iteration++) {
    const mid = 0.5 * (lo + hi);
    if (countBelow(d, e, mid) > k) hi = mid;
    else lo = mid;
    if (hi - lo <= 1e-14 * Math.max(1, Math.abs(lo), Math.abs(hi))) break;
  }
  return 0.5 * (lo + hi);
}

function normalizeVector(v) {
  const norm = Math.sqrt(v.reduce((sum, value) => sum + value * value, 0)) || 1;
  return v.map(value => value / norm);
}

function tridiagonalEigenvector(d, e, lambda) {
  const n = d.length, tiny = 1e-280;
  const guard = value => (Math.abs(value) < tiny ? (value < 0 ? -tiny : tiny) : value);
  let x = normalizeVector(Float64Array.from({ length: n }, (_, i) => Math.sin(1.618 * (i + 1)) + 0.3));
  for (let pass = 0; pass < 3; pass++) {
    const pivot = new Float64Array(n), rhs = Float64Array.from(x);
    pivot[0] = guard(d[0] - lambda);
    for (let i = 1; i < n; i++) {
      const factor = e[i - 1] / pivot[i - 1];
      pivot[i] = guard(d[i] - lambda - factor * e[i - 1]);
      rhs[i] -= factor * rhs[i - 1];
    }
    const y = new Float64Array(n);
    y[n - 1] = rhs[n - 1] / pivot[n - 1];
    for (let i = n - 2; i >= 0; i--) y[i] = (rhs[i] - e[i] * y[i + 1]) / pivot[i];
    x = normalizeVector(y);
  }
  return x;
}

function lowestEigenpairs(d, e, n, nStates) {
  const energies = [], vecs = [];
  for (let s = 0; s < Math.min(nStates, n); s++) {
    const lambda = kthEigenvalue(d, e, s);
    energies.push(lambda);
    vecs.push(tridiagonalEigenvector(d, e, lambda));
  }
  return { energies, vecs };
}

export function solveSchrodinger(type, params, nGrid, nStates) {
  const [xmin, xmax] = domainFor(type, params);
  const N = nGrid;
  const dx = (xmax - xmin) / (N - 1);
  const x = new Float64Array(N);
  const V = potentialFn(type, params);
  const d = new Float64Array(N);
  const e = new Float64Array(N);
  const coeff = 0.5 / (dx * dx);
  for (let i = 0; i < N; i++) x[i] = xmin + i * dx;
  // All finite numerical domains use Dirichlet boundaries. The endpoints
  // remain zero and are excluded from the eigenproblem unknowns.
  const interior = N - 2;
  const offset = 1;
  for (let i = 0; i < interior; i++) {
    const gridIndex = i + offset;
    d[i] = coeff * 2 + V(x[gridIndex]);
    e[i] = i < interior - 1 ? -coeff : 0;
  }
  const { energies, vecs } = lowestEigenpairs(d.slice(0, interior), e.slice(0, interior), interior, nStates);
  const outE = [], outPsi = [];
  for (let s = 0; s < Math.min(nStates, interior); s++) {
    let v = vecs[s];
    let norm = 0;
    for (let i = 0; i < interior; i++) norm += v[i] * v[i] * dx;
    norm = Math.sqrt(norm) || 1;
    const psi = new Float64Array(N);
    for (let i = 0; i < interior; i++) psi[i + offset] = v[i] / norm;
    // fix sign: make max-abs point positive
    let mi = 0; for (let i = 0; i < N; i++) if (Math.abs(psi[i]) > Math.abs(psi[mi])) mi = i;
    if (psi[mi] < 0) for (let i = 0; i < N; i++) psi[i] = -psi[i];
    outE.push(energies[s]); outPsi.push(psi);
  }
  return { x, dx, energies: outE, wavefuncs: outPsi, Vals: Array.from(x, xi => V(xi)), potential: type, params: { ...params } };
}

export function analyticEnergies(type, p, n) {
  const out = [];
  if (type === 'well') for (let k = 1; k <= n; k++) out.push((k * k * Math.PI * Math.PI) / (2 * p.L * p.L));
  if (type === 'harmonic') for (let k = 0; k < n; k++) out.push(p.omega * (k + 0.5));
  return out;
}

export function calibrate(sim, real) {
  const n = sim.length;
  if (n === 0) return { a: 1, b: 0, r2: 1 };
  if (n === 1) return { a: real[0] / (sim[0] || 1), b: 0, r2: 1 };
  const ms = sim.reduce((s, v) => s + v, 0) / n;
  const mr = real.reduce((s, v) => s + v, 0) / n;
  let num = 0, den = 0, ssTot = 0;
  for (let i = 0; i < n; i++) { num += (sim[i] - ms) * (real[i] - mr); den += (sim[i] - ms) ** 2; }
  const a = den === 0 ? 1 : num / den;
  const b = mr - a * ms;
  let ssRes = 0;
  for (let i = 0; i < n; i++) { const pred = a * sim[i] + b; ssTot += (real[i] - mr) ** 2; ssRes += (real[i] - pred) ** 2; }
  const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
  return { a, b, r2 };
}

export function addNoise(data, type, strength, random = Math.random) {
  const out = new Float64Array(data.length);
  if (type === 'gaussian') {
    for (let i = 0; i < data.length; i++) {
      let u = 0, v = 0;
      while (!u) u = random();
      while (!v) v = random();
      const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      out[i] = Math.max(0, data[i] + g * strength);
    }
  } else if (type === 'poisson') {
    const scale = 1 / Math.max(strength, 0.001);
    for (let i = 0; i < data.length; i++) {
      const lam = Math.max(0, data[i]) * scale * 100;
      // Knuth for small lam, normal approx for large
      let noisy;
      if (lam < 30) {
        let L = Math.exp(-lam), k = 0, p = 1;
        do { k++; p *= random(); } while (p > L);
        noisy = (k - 1) / (scale * 100);
      } else {
        noisy = Math.max(0, lam + Math.sqrt(lam) * gauss(random)) / (scale * 100);
      }
      out[i] = noisy;
    }
  } else {
    for (let i = 0; i < data.length; i++) out[i] = Math.max(0, data[i] + (random() * 2 - 1) * strength);
  }
  return out;
}
function gauss(random = Math.random) {
  let u = 0, v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const realPart = value => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return value[0];
  if (value && typeof value === 'object' && 're' in value) return value.re;
  throw new Error('Invalid wavefunction amplitude.');
};
const imagPart = value => {
  if (typeof value === 'number') return 0;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return value[1] || 0;
  if (value && typeof value === 'object' && 'im' in value) return value.im;
  throw new Error('Invalid wavefunction amplitude.');
};
export const probability = value => {
  const r = realPart(value), i = imagPart(value), result = r * r + i * i;
  if (!Number.isFinite(result)) throw new Error('Wavefunction amplitudes must be finite.');
  return result;
};

export function observables(x, psi, dx) {
  if (!x || x.length < 2 || !Number.isFinite(dx) || dx <= 0) throw new Error('A valid grid and positive grid spacing are required.');
  const N = x.length;
  // Eigenstates are arrays of real/complex amplitudes. TDSE frames instead
  // store { re: Float64Array, im: Float64Array }; support both at this boundary.
  const split = psi && typeof psi === 'object' && !Array.isArray(psi) &&
    psi.re != null && psi.im != null && typeof psi.re !== 'number' && typeof psi.im !== 'number';
  if (split ? psi.re.length !== N || psi.im.length !== N : !psi || psi.length !== N) {
    throw new Error('Wavefunction and grid lengths must match.');
  }
  const at = index => split ? { re: psi.re[index], im: psi.im[index] } : psi[index];
  let norm = 0, ex = 0, ex2 = 0;
  for (let i = 0; i < N; i++) {
    const p = probability(at(i));
    norm += p * dx; ex += p * x[i] * dx; ex2 += p * x[i] * x[i] * dx;
  }
  if (!(norm > 0) || !Number.isFinite(norm)) throw new Error('Cannot compute observables for a zero or invalid norm.');
  const derivativeRe = new Float64Array(N), derivativeIm = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const im = Math.max(0, i - 1), ip = Math.min(N - 1, i + 1);
    const denominator = x[ip] - x[im] || dx;
    derivativeRe[i] = (realPart(at(ip)) - realPart(at(im))) / denominator;
    derivativeIm[i] = (imagPart(at(ip)) - imagPart(at(im))) / denominator;
  }
  let momentumIntegral = 0, ep2 = 0;
  for (let i = 0; i < N; i++) {
    const amplitude = at(i), r = realPart(amplitude), im = imagPart(amplitude);
    momentumIntegral += (r * derivativeIm[i] - im * derivativeRe[i]) * dx;
    ep2 += (derivativeRe[i] ** 2 + derivativeIm[i] ** 2) * dx;
  }
  const meanX = ex / norm, meanP = momentumIntegral / norm;
  const dxv = Math.sqrt(Math.max(0, ex2 / norm - meanX ** 2));
  const dp = Math.sqrt(Math.max(0, ep2 / norm - meanP * meanP));
  return { ex: meanX, ex2: ex2 / norm, ep: meanP, ep2: ep2 / norm, dx: dxv, dp, uncertainty: dxv * dp, norm };
}

export function seededRandom(seed = 1) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function phaseTrajectories(dt, steps = 400) {
  // harmonic oscillator omega=1, q0=1.5 p0=0
  const sym = [], eul = [];
  let q = 1.5, p = 0;
  sym.push([q, p]);
  for (let i = 0; i < steps; i++) { p += -q * dt / 2; q += p * dt; p += -q * dt / 2; sym.push([q, p]); }
  q = 1.5; p = 0; eul.push([q, p]);
  for (let i = 0; i < steps; i++) { const qn = q + p * dt; const pn = p - q * dt; q = qn; p = pn; eul.push([q, p]); }
  const energy = arr => 0.5 * (arr[arr.length - 1][0] ** 2 + arr[arr.length - 1][1] ** 2);
  return { sym, eul, eSym: energy(sym), eEul: energy(eul), e0: 0.5 * 1.5 * 1.5 };
}
