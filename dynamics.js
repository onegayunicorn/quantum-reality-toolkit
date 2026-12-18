import { observables, probability, seededRandom } from './solver.js';

export function gaussianPacket(x, x0, p0, sigma) {
  if (!(sigma > 0)) throw new Error('Packet width must be positive.');
  const n = x.length;
  const real = new Float64Array(n), imag = new Float64Array(n);
  let norm = 0;
  for (let i = 1; i < n - 1; i++) {
    const envelope = Math.exp(-((x[i] - x0) ** 2) / (4 * sigma * sigma));
    real[i] = envelope * Math.cos(p0 * x[i]);
    imag[i] = envelope * Math.sin(p0 * x[i]);
    norm += (real[i] ** 2 + imag[i] ** 2);
  }
  norm = Math.sqrt(norm * (x[1] - x[0]));
  if (!(norm > 0)) throw new Error('The packet lies outside the numerical domain.');
  for (let i = 0; i < n; i++) { real[i] /= norm; imag[i] /= norm; }
  return { re: real, im: imag };
}

function divide(aRe, aIm, bRe, bIm) {
  const denominator = bRe * bRe + bIm * bIm;
  return [(aRe * bRe + aIm * bIm) / denominator, (aIm * bRe - aRe * bIm) / denominator];
}

// Factor I + i*dt*H/2 once. H is real symmetric tridiagonal, so this
// Crank–Nicolson map is unitary up to floating-point roundoff.
function factorSystem(diagonal, offDiagonal, dt) {
  const n = diagonal.length;
  const dRe = new Float64Array(n), dIm = new Float64Array(n);
  const cRe = new Float64Array(n), cIm = new Float64Array(n);
  const lowerRe = new Float64Array(n), lowerIm = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    dRe[i] = 1; dIm[i] = dt * diagonal[i] / 2;
    if (i < n - 1) { lowerRe[i] = 0; lowerIm[i] = dt * offDiagonal[i] / 2; }
  }
  let quotient = divide(lowerRe[0], lowerIm[0], dRe[0], dIm[0]);
  cRe[0] = quotient[0]; cIm[0] = quotient[1];
  for (let i = 1; i < n; i++) {
    const product = [
      lowerRe[i - 1] * cRe[i - 1] - lowerIm[i - 1] * cIm[i - 1],
      lowerRe[i - 1] * cIm[i - 1] + lowerIm[i - 1] * cRe[i - 1]
    ];
    const denominatorRe = dRe[i] - product[0], denominatorIm = dIm[i] - product[1];
    dRe[i] = denominatorRe; dIm[i] = denominatorIm;
    if (i < n - 1) {
      quotient = divide(lowerRe[i], lowerIm[i], denominatorRe, denominatorIm);
      cRe[i] = quotient[0]; cIm[i] = quotient[1];
    }
  }
  return { dRe, dIm, cRe, cIm, lowerRe, lowerIm };
}

function solveFactored(factor, rhsRe, rhsIm) {
  const n = rhsRe.length;
  const xRe = new Float64Array(n), xIm = new Float64Array(n);
  const yRe = new Float64Array(n), yIm = new Float64Array(n);
  let quotient = divide(rhsRe[0], rhsIm[0], factor.dRe[0], factor.dIm[0]);
  yRe[0] = quotient[0]; yIm[0] = quotient[1];
  for (let i = 1; i < n; i++) {
    const productRe = factor.lowerRe[i - 1] * yRe[i - 1] - factor.lowerIm[i - 1] * yIm[i - 1];
    const productIm = factor.lowerRe[i - 1] * yIm[i - 1] + factor.lowerIm[i - 1] * yRe[i - 1];
    quotient = divide(rhsRe[i] - productRe, rhsIm[i] - productIm, factor.dRe[i], factor.dIm[i]);
    yRe[i] = quotient[0]; yIm[i] = quotient[1];
  }
  xRe[n - 1] = yRe[n - 1]; xIm[n - 1] = yIm[n - 1];
  for (let i = n - 2; i >= 0; i--) {
    const productRe = factor.cRe[i] * xRe[i + 1] - factor.cIm[i] * xIm[i + 1];
    const productIm = factor.cRe[i] * xIm[i + 1] + factor.cIm[i] * xRe[i + 1];
    xRe[i] = yRe[i] - productRe; xIm[i] = yIm[i] - productIm;
  }
  return { re: xRe, im: xIm };
}

function energyExpectation(frame, diagonal, offDiagonal, dx) {
  const n = diagonal.length;
  let energy = 0, norm = 0;
  for (let i = 0; i < n; i++) {
    const r = frame.re[i + 1], q = frame.im[i + 1];
    let hr = diagonal[i] * r, hi = diagonal[i] * q;
    if (i > 0) { hr += offDiagonal[i - 1] * frame.re[i]; hi += offDiagonal[i - 1] * frame.im[i]; }
    if (i < n - 1) { hr += offDiagonal[i] * frame.re[i + 2]; hi += offDiagonal[i] * frame.im[i + 2]; }
    energy += (r * hr + q * hi) * dx;
    norm += (r * r + q * q) * dx;
  }
  return energy / norm;
}

export async function simulateEvolution(solution, options, onProgress) {
  const { initial = 'packet', x0 = -1, p0 = 2, sigma = .3, duration = 4, steps = 120 } = options;
  if (!(duration > 0) || steps < 1 || steps > 500) throw new Error('Invalid evolution duration or step count.');
  const n = solution.x.length, interior = n - 2, dx = solution.dx, dt = duration / steps;
  const diagonal = new Float64Array(interior), offDiagonal = new Float64Array(interior - 1);
  const coefficient = .5 / (dx * dx);
  for (let i = 0; i < interior; i++) {
    diagonal[i] = 2 * coefficient + solution.Vals[i + 1];
    if (i < interior - 1) offDiagonal[i] = -coefficient;
  }
  let current;
  if (initial === 'ground') {
    const ground = solution.wavefuncs[0];
    current = { re: Float64Array.from(ground), im: new Float64Array(n) };
  } else {
    const extent = Math.max(Math.abs(solution.x[0]), Math.abs(solution.x[n - 1]));
    const margin = Math.max(2 * sigma, dx * 4);
    const centre = Math.max(solution.x[0] + margin, Math.min(solution.x[n - 1] - margin, x0));
    current = gaussianPacket(solution.x, centre, p0, Math.min(sigma, extent / 3));
  }
  const factor = factorSystem(diagonal, offDiagonal, dt);
  const frames = [{ t: 0, re: current.re, im: current.im }];
  const times = [0], observableHistory = [], energies = [];
  let maxNormDrift = 0;
  const record = frame => {
    const values = observables(solution.x, frame, dx);
    observableHistory.push(values);
    energies.push(energyExpectation(frame, diagonal, offDiagonal, dx));
    maxNormDrift = Math.max(maxNormDrift, Math.abs(values.norm - 1));
  };
  record(current);
  for (let step = 1; step <= steps; step++) {
    const rhsRe = new Float64Array(interior), rhsIm = new Float64Array(interior);
    for (let i = 0; i < interior; i++) {
      const index = i + 1, r = current.re[index], q = current.im[index];
      let hr = diagonal[i] * r, hi = diagonal[i] * q;
      if (i > 0) { hr += offDiagonal[i - 1] * current.re[index - 1]; hi += offDiagonal[i - 1] * current.im[index - 1]; }
      if (i < interior - 1) { hr += offDiagonal[i] * current.re[index + 1]; hi += offDiagonal[i] * current.im[index + 1]; }
      rhsRe[i] = r + dt * hi / 2;
      rhsIm[i] = q - dt * hr / 2;
    }
    const nextInterior = solveFactored(factor, rhsRe, rhsIm);
    current = { re: new Float64Array(n), im: new Float64Array(n) };
    for (let i = 0; i < interior; i++) { current.re[i + 1] = nextInterior.re[i]; current.im[i + 1] = nextInterior.im[i]; }
    frames.push({ t: step * dt, re: current.re, im: current.im });
    times.push(step * dt); record(current);
    if (step % 8 === 0 || step === steps) {
      onProgress?.(step / steps);
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  }
  return { x: solution.x, dx, dt, duration, steps, times, frames, observables: observableHistory,
    energies, maxNormDrift, initial, options: { ...options }, potential: solution.potential };
}

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = -2 * Math.PI / length, wRe = Math.cos(angle), wIm = Math.sin(angle);
    for (let start = 0; start < n; start += length) {
      let curRe = 1, curIm = 0;
      for (let j = 0; j < length / 2; j++) {
        const a = start + j, b = a + length / 2;
        const productRe = curRe * real[b] - curIm * imag[b];
        const productIm = curRe * imag[b] + curIm * real[b];
        real[b] = real[a] - productRe; imag[b] = imag[a] - productIm;
        real[a] += productRe; imag[a] += productIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe; curRe = nextRe;
      }
    }
  }
}

export function momentumSpectrum(result, frameIndex) {
  const frame = result.frames[frameIndex], n = result.x.length;
  let size = 1; while (size < n * 2) size <<= 1;
  const real = new Float64Array(size), imag = new Float64Array(size);
  real.set(frame.re); imag.set(frame.im);
  fft(real, imag);
  const dp = 2 * Math.PI / (size * result.dx);
  const points = Array.from({ length: size }, (_, i) => {
    const signed = i <= size / 2 ? i : i - size;
    return { p: signed * dp, density: (real[i] ** 2 + imag[i] ** 2) * result.dx * result.dx / (2 * Math.PI) };
  }).sort((a, b) => a.p - b.p);
  const norm = points.reduce((sum, point) => sum + point.density, 0) * dp;
  return { p: Float64Array.from(points, point => point.p), density: Float64Array.from(points, point => point.density / (norm || 1)), dp,
    note: 'finite-grid FFT estimate' };
}

export function sampleBorn(x, density, count, seed = 42) {
  if (!Number.isInteger(count) || count < 1 || count > 100000) throw new Error('Invalid measurement count.');
  const random = seededRandom(seed), cumulative = new Float64Array(x.length);
  let total = 0;
  for (let i = 1; i < x.length; i++) {
    total += (density[i - 1] + density[i]) * .5 * (x[i] - x[i - 1]);
    cumulative[i] = total;
  }
  if (!(total > 0)) throw new Error('Cannot sample an empty probability density.');
  const samples = new Float64Array(count);
  for (let sample = 0; sample < count; sample++) {
    const target = random() * total;
    let low = 0, high = x.length - 1;
    while (low < high) { const middle = (low + high) >> 1; if (cumulative[middle] < target) low = middle + 1; else high = middle; }
    samples[sample] = x[Math.max(1, low)];
  }
  return samples;
}

export function densityAt(result, frameIndex) {
  const frame = result.frames[frameIndex];
  return Float64Array.from(frame.re, (value, index) => probability({ re: value, im: frame.im[index] }));
}

export function evolutionCsv(result) {
  const rows = ['time,position,probability,psi_real,psi_imag'];
  result.frames.forEach((frame, frameIndex) => {
    for (let i = 0; i < result.x.length; i++) rows.push([result.times[frameIndex], result.x[i], frame.re[i] ** 2 + frame.im[i] ** 2, frame.re[i], frame.im[i]].join(','));
  });
  return rows.join('\n');
}

export function observablesCsv(result) {
  const rows = ['time,energy,x_mean,p_mean,x_uncertainty,p_uncertainty,norm'];
  result.times.forEach((time, index) => {
    const o = result.observables[index];
    rows.push([time, result.energies[index], o.ex, o.ep, o.dx, o.dp, o.norm].join(','));
  });
  return rows.join('\n');
}
