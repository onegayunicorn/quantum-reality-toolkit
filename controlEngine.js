// COPS numerical engine. SI-consistent normalized mass model; no hardware claims.
// Plant: y'' + 2*zeta*wn*y' + wn^2*y = u + d + feedforward*wn^2*r.
// Semi-implicit Euler: v[k+1]=v[k]+a[k]dt; y[k+1]=y[k]+v[k+1]dt.
// PID derivative acts on filtered measurement: Draw=-(ym[k]-ym[k-1])/dt,
// Df[k]=alpha*Df[k-1]+(1-alpha)*Draw, alpha=tau/(tau+dt).
export const COPS_DEFAULTS = Object.freeze({
  reference: 3.8, wn: 1.4, zeta: 0.18, kp: 2.4, ki: 0.8, kd: 0.35,
  dt: 0.05, duration: 40, maxForce: 8, maxIntegral: 3, derivativeTau: 0.1,
  feedforward: true, adaptive: false, noiseStd: 0, seed: 42,
  initialPosition: 0, initialVelocity: 0
});

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function validateConfig(input = {}) {
  const c = { ...COPS_DEFAULTS, ...input };
  for (const key of ['reference', 'wn', 'zeta', 'kp', 'ki', 'kd', 'dt', 'duration', 'maxForce', 'maxIntegral', 'derivativeTau', 'noiseStd', 'initialPosition', 'initialVelocity']) {
    c[key] = finite(c[key], NaN);
    if (!Number.isFinite(c[key])) throw new Error(`Invalid ${key}`);
  }
  if (c.wn <= 0 || c.zeta < 0 || c.dt <= 0 || c.duration <= 0 || c.maxForce <= 0 || c.maxIntegral < 0 || c.derivativeTau < 0 || c.noiseStd < 0) throw new Error('Plant, time, and limit parameters are out of range');
  if (c.kp < 0 || c.ki < 0 || c.kd < 0) throw new Error('PID gains must be non-negative');
  c.seed = Math.max(1, Math.floor(finite(c.seed, 42)));
  c.feedforward = Boolean(c.feedforward); c.adaptive = Boolean(c.adaptive);
  return c;
}

export function stateDerivative(state, force, c, disturbance = 0) {
  const [position, velocity] = state;
  const feedforward = c.feedforward ? c.wn ** 2 * c.reference : 0;
  return [velocity, -(c.wn ** 2) * position - 2 * c.zeta * c.wn * velocity + force + disturbance + feedforward];
}

export function scheduledGains(c, error) {
  if (!c.adaptive) return { kp: c.kp, ki: c.ki, kd: c.kd, regime: 'fixed' };
  const magnitude = Math.abs(error);
  if (magnitude <= 0.25) return { kp: c.kp, ki: c.ki, kd: c.kd, regime: 'near-setpoint' };
  if (magnitude <= 0.75) return { kp: c.kp * 1.25, ki: c.ki * 0.75, kd: c.kd * 1.15, regime: 'transient' };
  return { kp: c.kp * 1.6, ki: c.ki * 0.35, kd: c.kd * 1.3, regime: 'large-error' };
}

function randomGenerator(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6D2B79F5;
    let z = a;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(random) {
  const u = Math.max(random(), 1e-12), v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function createSimulation(overrides = {}) {
  const c = validateConfig(overrides);
  let position, velocity, time, integral, previousError, previousMeasurement, derivative, disturbance, history, random;
  const sample = (force = 0, unsaturated = 0, error = c.reference - position, measurement = position) => ({
    t: time, position, velocity, measurement, reference: c.reference, error,
    integral, derivative, force, unsaturated, disturbance,
    regime: scheduledGains(c, error).regime
  });
  function reset() {
    position = c.initialPosition; velocity = c.initialVelocity; time = 0;
    integral = 0; previousError = c.reference - position; previousMeasurement = position;
    derivative = 0; disturbance = 0; random = randomGenerator(c.seed); history = [sample()];
  }
  function step() {
    if (time >= c.duration - 1e-12) return history[history.length - 1];
    const measurement = position + (c.noiseStd > 0 ? c.noiseStd * normal(random) : 0);
    const error = c.reference - measurement;
    const gains = scheduledGains(c, error);
    const rawDerivative = -(measurement - previousMeasurement) / c.dt;
    const alpha = c.derivativeTau / (c.derivativeTau + c.dt);
    derivative = alpha * derivative + (1 - alpha) * rawDerivative;
    const proposedIntegral = clamp(integral + error * c.dt, -c.maxIntegral, c.maxIntegral);
    let unsaturated = gains.kp * error + gains.ki * proposedIntegral + gains.kd * derivative;
    let force = clamp(unsaturated, -c.maxForce, c.maxForce);
    const drivesFurther = Math.abs(unsaturated) > c.maxForce && Math.sign(error) === Math.sign(unsaturated) && gains.ki > 0;
    if (drivesFurther) {
      unsaturated = gains.kp * error + gains.ki * integral + gains.kd * derivative;
      force = clamp(unsaturated, -c.maxForce, c.maxForce);
    } else integral = proposedIntegral;
    const acceleration = stateDerivative([position, velocity], force, c, disturbance)[1];
    velocity += acceleration * c.dt;
    position += velocity * c.dt;
    time = Math.min(c.duration, time + c.dt);
    previousError = error; previousMeasurement = measurement;
    const record = sample(force, unsaturated, error, measurement);
    record.regime = gains.regime; record.acceleration = acceleration;
    history.push(record);
    return record;
  }
  reset();
  return {
    config: c,
    reset,
    step,
    inject(value = 1) { disturbance = finite(value, NaN); if (!Number.isFinite(disturbance)) throw new Error('Invalid disturbance'); },
    clearDisturbance() { disturbance = 0; },
    get disturbance() { return disturbance; },
    get time() { return time; },
    get state() { return [position, velocity]; },
    get controller() { return { integral, derivative, previousError, previousMeasurement }; },
    get history() { return history.map(row => ({ ...row })); },
    run(until = c.duration) {
      const target = Math.min(c.duration, Math.max(time, finite(until, c.duration)));
      let guard = 0;
      while (time < target - 1e-12 && guard++ < 1000000) step();
      return history;
    }
  };
}

export function simulate(overrides = {}, disturbance = 0, disturbanceAt = Infinity) {
  const sim = createSimulation(overrides);
  const target = Math.min(sim.config.duration, Math.max(sim.config.dt, finite(overrides.duration, sim.config.duration)));
  let guard = 0;
  while (sim.time < target - 1e-12 && guard++ < 1000000) {
    if (sim.time >= disturbanceAt && sim.disturbance === 0 && disturbance !== 0) sim.inject(disturbance);
    sim.step();
  }
  return sim.history;
}

export function performanceMetrics(history, tolerance = 0.02) {
  if (!Array.isArray(history) || history.length === 0) throw new Error('At least one sample is required');
  if (history.some(row => !row || !['t', 'position', 'reference', 'force', 'unsaturated'].every(key => Number.isFinite(row[key])))) throw new Error('History contains an invalid sample');
  const first = history[0], last = history[history.length - 1];
  const stepSize = Math.abs(first.reference - first.position);
  const direction = Math.sign(first.reference - first.position) || 1;
  const band = Math.max(stepSize * tolerance, 1e-9);
  let peak = first.position, peakTime = 0, lastOutsideIndex = -1, rise10 = null, rise90 = null;
  let itae = 0, ise = 0, saturatedSamples = 0, maxForce = 0;
  for (let i = 0; i < history.length; i++) {
    const row = history[i];
    if (direction * row.position > direction * peak || i === 0) { peak = row.position; peakTime = row.t; }
    if (Math.abs(row.reference - row.position) > band) lastOutsideIndex = i;
    const progress = stepSize > 1e-12 ? direction * (row.position - first.position) / stepSize : 1;
    if (rise10 === null && progress >= 0.1) rise10 = row.t;
    if (rise90 === null && progress >= 0.9) rise90 = row.t;
    if (i > 0) {
      const dt = row.t - history[i - 1].t;
      const actualError = row.reference - row.position;
      itae += row.t * Math.abs(actualError) * dt;
      ise += actualError ** 2 * dt;
    }
    if (Math.abs(row.unsaturated) > Math.abs(row.force) + 1e-9) saturatedSamples++;
    maxForce = Math.max(maxForce, Math.abs(row.force));
  }
  const overshootValue = Math.max(0, direction * (peak - first.reference));
  const settlingTime = Math.abs(last.reference - last.position) <= band ? (history[lastOutsideIndex + 1]?.t ?? last.t) : null;
  return {
    peak, peakTime, overshoot: stepSize > 1e-12 ? overshootValue / stepSize : 0,
    riseTime: rise10 !== null && rise90 !== null ? rise90 - rise10 : null,
    settlingTime: Number.isFinite(settlingTime) ? Math.max(0, settlingTime) : null,
    finalError: last.reference - last.position, itae, ise, maxForce, saturatedSamples,
    samples: history.length, duration: last.t
  };
}

function complex(real, imag = 0) { return { re: real, im: imag }; }
const add = (a, b) => complex(a.re + b.re, a.im + b.im);
const mul = (a, b) => complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a, b) => { const d = b.re ** 2 + b.im ** 2; return complex((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const abs = a => Math.hypot(a.re, a.im);

export function openLoopResponse(cInput, frequency) {
  const c = validateConfig(cInput), s = complex(0, frequency);
  const plant = div(complex(1), add(add(mul(s, s), mul(complex(2 * c.zeta * c.wn), s)), complex(c.wn ** 2)));
  const derivative = c.derivativeTau > 0 ? div(mul(complex(c.kd), s), add(complex(1), mul(complex(c.derivativeTau), s))) : mul(complex(c.kd), s);
  const controller = add(add(complex(c.kp), div(complex(c.ki), s)), derivative);
  const loop = mul(plant, controller);
  return { frequency, magnitude: abs(loop), db: 20 * Math.log10(Math.max(abs(loop), 1e-15)), phase: Math.atan2(loop.im, loop.re) };
}

export function bodeResponse(cInput, min = 0.01, max = 100, points = 1200) {
  const c = validateConfig(cInput), rows = [];
  let previousPhase = null, unwrappedOffset = 0;
  for (let i = 0; i < points; i++) {
    const frequency = min * (max / min) ** (i / (points - 1));
    const row = openLoopResponse(c, frequency);
    if (previousPhase !== null) {
      while (row.phase + unwrappedOffset - previousPhase > Math.PI) unwrappedOffset -= 2 * Math.PI;
      while (row.phase + unwrappedOffset - previousPhase < -Math.PI) unwrappedOffset += 2 * Math.PI;
    }
    row.unwrappedPhase = row.phase + unwrappedOffset; previousPhase = row.unwrappedPhase; rows.push(row);
  }
  let gainCrossover = null, phaseCrossover = null;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (!gainCrossover && a.db >= 0 && b.db < 0) {
      const f = a.frequency + (b.frequency - a.frequency) * a.db / (a.db - b.db);
      const response = openLoopResponse(c, f);
      let phase = response.phase;
      while (phase - a.unwrappedPhase > Math.PI) phase -= 2 * Math.PI;
      while (phase - a.unwrappedPhase < -Math.PI) phase += 2 * Math.PI;
      gainCrossover = { frequency: f, phaseMargin: 180 + phase * 180 / Math.PI };
    }
    if (!phaseCrossover && a.unwrappedPhase > -Math.PI && b.unwrappedPhase <= -Math.PI) {
      const fraction = (a.unwrappedPhase + Math.PI) / (a.unwrappedPhase - b.unwrappedPhase);
      const f = a.frequency + (b.frequency - a.frequency) * fraction;
      const magnitude = openLoopResponse(c, f).magnitude;
      phaseCrossover = { frequency: f, gainMargin: magnitude > 0 ? 1 / magnitude : null };
    }
  }
  return { rows, gainCrossover, phaseCrossover,
    phaseMargin: gainCrossover?.phaseMargin ?? null,
    gainMargin: phaseCrossover?.gainMargin ?? null,
    delayMargin: gainCrossover && gainCrossover.phaseMargin > 0 ? gainCrossover.phaseMargin * Math.PI / 180 / gainCrossover.frequency : null };
}

export function characteristicPolynomial(cInput) {
  const c = validateConfig(cInput), tau = c.derivativeTau;
  if (tau === 0) return [1, 2 * c.zeta * c.wn + c.kd, c.wn ** 2 + c.kp, c.ki];
  return [tau, 1 + 2 * c.zeta * c.wn * tau,
    c.wn ** 2 * tau + 2 * c.zeta * c.wn + c.kp * tau + c.kd,
    c.wn ** 2 + c.kp + c.ki * tau, c.ki];
}

export function routhStability(cInput) {
  const coefficients = characteristicPolynomial(cInput);
  if (coefficients.some(value => !Number.isFinite(value)) || coefficients[coefficients.length - 1] <= 0) return { stable: false, margin: null, coefficients };
  // The generic first-column construction below uses rows of descending powers.
  const n = coefficients.length - 1;
  const rows = [coefficients.filter((_, i) => i % 2 === 0), coefficients.filter((_, i) => i % 2 === 1)];
  const width = Math.max(...rows.map(row => row.length));
  rows.forEach(row => { while (row.length < width) row.push(0); });
  for (let i = 2; i <= n; i++) {
    rows[i] = Array(width).fill(0);
    for (let j = 0; j < width - 1; j++) {
      const pivot = rows[i - 1][0];
      rows[i][j] = Math.abs(pivot) < 1e-14 ? 0 : (rows[i - 1][0] * rows[i - 2][j + 1] - rows[i - 2][0] * rows[i - 1][j + 1]) / rows[i - 1][0];
    }
  }
  const firstColumn = rows.map(row => row[0]);
  const stable = firstColumn.every(value => value > 1e-10);
  return { stable, margin: Math.min(...firstColumn), firstColumn, coefficients };
}

export function polePlacement(cInput, desiredWn = 2.4, desiredZeta = 0.9) {
  const c = validateConfig(cInput);
  if (desiredWn <= 0 || desiredZeta <= 0) throw new Error('Desired poles are out of range');
  return { positionGain: Math.max(0, desiredWn ** 2 - c.wn ** 2), velocityGain: Math.max(0, 2 * desiredZeta * desiredWn - 2 * c.zeta * c.wn), integralGain: 0, desiredWn, desiredZeta };
}

export function relayTuning(cInput, relayAmplitude = 1) {
  const c = validateConfig({ ...cInput, kp: 0, ki: 0, kd: 0, adaptive: false, noiseStd: 0, feedforward: false, duration: Math.max(60, cInput.duration || 60), derivativeTau: 0 });
  const translate = (key, values) => window.miniappI18n?.t(key, values) ?? key;
  if (relayAmplitude <= 0) throw new Error('Relay amplitude must be positive');
  const crossings = [];
  // Relay experiment uses the same plant integrator through a dedicated loop.
  let y = c.initialPosition, v = c.initialVelocity, t = 0, previousError = y - c.reference;
  const samples = [{ t, y }];
  while (t < c.duration - 1e-12) {
    const error = c.reference - y;
    const u = relayAmplitude * (error >= 0 ? 1 : -1);
    const a = stateDerivative([y, v], u, c, 0)[1];
    v += a * c.dt; y += v * c.dt; t += c.dt;
    const currentError = y - c.reference;
    if (previousError < 0 && currentError >= 0 && t > c.duration * 0.35) crossings.push(t);
    previousError = currentError; samples.push({ t, y });
  }
  const tail = samples.filter(row => row.t >= c.duration * 0.5);
  const values = tail.map(row => row.y), amplitude = (Math.max(...values) - Math.min(...values)) / 2;
  const periods = crossings.slice(1).map((value, index) => value - crossings[index]).filter(value => value > c.dt);
  const period = periods.length ? periods.reduce((a, b) => a + b, 0) / periods.length : null;
  if (!period || amplitude <= 1e-8) return { ku: null, tu: null, amplitude, gains: null, message: translate('cops.relayNone') };
  const ku = 4 * relayAmplitude / (Math.PI * amplitude);
  const gains = { kp: 0.6 * ku, ki: 1.2 * ku / period, kd: 0.075 * ku * period };
  return { ku, tu: period, amplitude, gains, crossings: crossings.length, message: translate('cops.relayBaseline') };
}

function costForGains(gains, base) {
  try {
    const history = simulate({ ...base, ...gains, adaptive: false, noiseStd: 0 });
    const m = performanceMetrics(history);
    if (![m.peak, m.finalError, m.itae].every(Number.isFinite) || Math.abs(m.peak) > 1e6) return { cost: Infinity };
    const settling = m.settlingTime ?? base.duration * 1.5;
    const cost = 20 * m.overshoot + 4 * settling / base.duration + m.itae / Math.max(base.duration, 1e-9) + 0.002 * m.saturatedSamples / history.length;
    return { cost, gains: { ...gains }, metrics: m };
  } catch { return { cost: Infinity }; }
}

export function optimizePID(cInput, options = {}) {
  const base = validateConfig({ ...cInput, noiseStd: 0 });
  const evaluations = Math.max(24, Math.min(240, Math.floor(options.evaluations || 96)));
  const seed = Math.max(1, Math.floor(options.seed || 42)), random = randomGenerator(seed);
  const bounds = { kp: [0, 12], ki: [0, 6], kd: [0, 4] };
  let best = costForGains({ kp: base.kp, ki: base.ki, kd: base.kd }, base), count = 1;
  if (!best.gains) best = { cost: Infinity, gains: { kp: base.kp, ki: base.ki, kd: base.kd }, metrics: null };
  for (let i = 0; i < evaluations; i++) {
    const gains = Object.fromEntries(Object.entries(bounds).map(([key, [low, high]]) => [key, low + random() * (high - low)]));
    const candidate = costForGains(gains, base); count++;
    if (candidate.cost < best.cost) best = candidate;
  }
  let steps = { kp: 2, ki: 1, kd: 0.6 };
  for (let iteration = 0; iteration < 7; iteration++) {
    let improved = false;
    for (const key of Object.keys(bounds)) {
      for (const sign of [-1, 1]) {
        const gains = { ...best.gains, [key]: clamp(best.gains[key] + sign * steps[key], ...bounds[key]) };
        const candidate = costForGains(gains, base); count++;
        if (candidate.cost < best.cost) { best = candidate; improved = true; }
      }
    }
    if (!improved) Object.keys(steps).forEach(key => { steps[key] *= 0.5; });
  }
  return { ...best, evaluations: count, seed, objective: '20·overshoot + 4·settling/duration + ITAE/duration + saturation penalty', bounds };
}

export function robustnessSweep(cInput, options = {}) {
  const base = validateConfig({ ...cInput, noiseStd: 0 });
  const variation = clamp(finite(options.variation, 0.25), 0, 0.6), grid = Math.max(3, Math.min(7, Math.floor(options.grid || 5)));
  const maxOvershoot = finite(options.maxOvershoot, 0.35), maxSettling = finite(options.maxSettling, base.duration);
  if (maxOvershoot < 0 || maxSettling <= 0) throw new Error('Robustness acceptance limits are out of range');
  const rows = [];
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
    const wn = base.wn * (1 - variation + 2 * variation * i / (grid - 1));
    const zeta = Math.max(0, base.zeta * (1 - variation + 2 * variation * j / (grid - 1)));
    const history = simulate({ ...base, wn, zeta, adaptive: false });
    const metrics = performanceMetrics(history);
    const bounded = history.every(row => Number.isFinite(row.position) && Math.abs(row.position) < 1e6);
    const pass = bounded && metrics.overshoot <= maxOvershoot && metrics.settlingTime !== null && metrics.settlingTime <= maxSettling && Math.abs(metrics.finalError) <= Math.max(0.02 * Math.abs(base.reference - base.initialPosition), 1e-6);
    rows.push({ wn, zeta, ...metrics, bounded, pass });
  }
  const passed = rows.filter(row => row.pass).length;
  const settlingValues = rows.map(row => row.settlingTime).filter(Number.isFinite);
  return { rows, passed, total: rows.length, fraction: passed / rows.length, variation, maxOvershoot, maxSettling,
    worstOvershoot: Math.max(...rows.map(row => row.overshoot)), maxObservedSettling: settlingValues.length ? Math.max(...settlingValues) : null };
}

export function timeSeriesCSV(history) {
  const columns = ['t', 'position', 'velocity', 'measurement', 'reference', 'error', 'integral', 'derivative', 'force', 'unsaturated', 'disturbance', 'regime'];
  const escape = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  return [columns.join(','), ...history.map(row => columns.map(key => escape(row[key])).join(','))].join('\n');
}

export function frequencyCSV(response) {
  return ['frequency_rad_s,magnitude_db,phase_rad', ...response.rows.map(row => [row.frequency, row.db, row.unwrappedPhase].join(','))].join('\n');
}

export function runCOPSChecks() {
  const results = [];
  const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
  const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail });
  const c = { ...COPS_DEFAULTS, adaptive: false, noiseStd: 0, duration: 2 };
  const initial = createSimulation(c);
  let initialMetrics = null, emptyRejected = false;
  try { initialMetrics = performanceMetrics(initial.history); } catch { initialMetrics = null; }
  try { performanceMetrics([]); } catch { emptyRejected = true; }
  check('cops_initial_metrics', initial.history.length === 1 && initialMetrics?.samples === 1 && initialMetrics.itae === 0 && initialMetrics.settlingTime === null && emptyRejected, t('tests.copsInitialMetrics'));
  const derivative = stateDerivative([2, 3], 4, c, 1);
  check('cops_state_derivative', Math.abs(derivative[0] - 3) < 1e-12 && Math.abs(derivative[1] - (-1.96 * 2 - 2 * .18 * 1.4 * 3 + 4 + 1 + 1.96 * 3.8)) < 1e-12, t('tests.copsDerivative'));
  const kickA = createSimulation({ ...c, kd: 2, derivativeTau: 0 }), kickB = createSimulation({ ...c, kd: 2, derivativeTau: 0, reference: 4.8 });
  kickA.step(); kickB.step();
  check('cops_no_derivative_kick', Math.abs(kickA.history[1].derivative) < 1e-12 && Math.abs(kickB.history[1].derivative) < 1e-12, t('tests.copsKick'));
  const sat = createSimulation({ ...c, kp: 100, ki: 10, maxForce: 1, maxIntegral: 0.2 }); sat.run(2);
  check('cops_saturation', sat.history.every(row => Math.abs(row.force) <= 1 + 1e-12 && Math.abs(row.integral) <= .2 + 1e-12), t('tests.copsSaturation'));
  const disturbance = createSimulation({ ...COPS_DEFAULTS, adaptive: false, kp: 8, ki: 1, kd: 1 }); disturbance.inject(1); disturbance.run();
  const dm = performanceMetrics(disturbance.history);
  check('cops_disturbance_rejection', Math.abs(dm.finalError) < .02 && Math.abs(disturbance.state[1]) < .05, t('tests.copsDisturbance', { error: dm.finalError.toFixed(5) }));
  const a = simulate({ ...COPS_DEFAULTS, noiseStd: .01 }), b = simulate({ ...COPS_DEFAULTS, noiseStd: .01 });
  check('cops_reproducible', timeSeriesCSV(a) === timeSeriesCSV(b), t('tests.copsReproducible'));
  const stable = routhStability(COPS_DEFAULTS);
  let unstable = { stable: true };
  try { unstable = routhStability({ ...COPS_DEFAULTS, ki: 0, kp: 0, kd: 0, zeta: 0 }); } catch { unstable = { stable: false }; }
  check('cops_routh', stable.stable && !unstable.stable, t('tests.copsRouth', { margin: stable.margin?.toFixed(4) }));
  const bode = bodeResponse(COPS_DEFAULTS, .01, 100, 500);
  check('cops_bode', bode.rows.length === 500 && bode.gainCrossover && Number.isFinite(bode.phaseMargin), t('tests.copsBode', { frequency: bode.gainCrossover?.frequency.toFixed(3), margin: bode.phaseMargin?.toFixed(2) }));
  const pole = polePlacement(COPS_DEFAULTS, 2.4, .9);
  check('cops_poles', Math.abs(COPS_DEFAULTS.wn ** 2 + pole.positionGain - 2.4 ** 2) < 1e-12 && pole.integralGain === 0, t('tests.copsPoles'));
  const robust = robustnessSweep({ ...COPS_DEFAULTS, duration: 8 }, { variation: .2, grid: 3 });
  check('cops_robustness_sweep', robust.rows.length === 9 && robust.rows.every(row => Number.isFinite(row.peak)), t('tests.copsRobustness', { total: robust.total, passed: robust.passed }));
  const optimized = optimizePID({ ...COPS_DEFAULTS, duration: 8 }, { evaluations: 24, seed: 7 });
  check('cops_optimizer', Number.isFinite(optimized.cost) && optimized.evaluations > 24 && Object.values(optimized.gains).every(Number.isFinite), t('tests.copsOptimizer', { evaluations: optimized.evaluations, cost: optimized.cost.toFixed(4) }));
  return results;
}
