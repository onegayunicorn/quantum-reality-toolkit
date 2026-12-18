// Python counterpart for COPS. NumPy-only engine plus pytest acceptance checks.
export const COPS_PROJECT_FILES = {
"cops/cops_engine.py": `"""Deterministic oscillator/PID laboratory; simulation only, not hardware control.

Plant: y'' + 2*zeta*wn*y' + wn**2*y = u+d+feedforward*wn**2*r.
Semi-implicit Euler updates velocity before position. Derivative acts on the
filtered measurement, avoiding reference-step derivative kick. Conditional
integration prevents further windup while saturated in the error direction.
"""
from __future__ import annotations
from dataclasses import dataclass, asdict
import math
import numpy as np


@dataclass(frozen=True)
class Config:
    reference: float = 3.8
    wn: float = 1.4
    zeta: float = 0.18
    kp: float = 2.4
    ki: float = 0.8
    kd: float = 0.35
    dt: float = 0.05
    duration: float = 40.0
    max_force: float = 8.0
    max_integral: float = 3.0
    derivative_tau: float = 0.1
    feedforward: bool = True
    adaptive: bool = False
    noise_std: float = 0.0
    seed: int = 42
    initial_position: float = 0.0
    initial_velocity: float = 0.0

    def __post_init__(self) -> None:
        positive = ("wn", "dt", "duration", "max_force")
        nonnegative = ("zeta", "kp", "ki", "kd", "max_integral", "derivative_tau", "noise_std")
        for name in positive:
            if getattr(self, name) <= 0:
                raise ValueError(f"{name} must be positive")
        for name in nonnegative:
            if getattr(self, name) < 0:
                raise ValueError(f"{name} must be non-negative")
        values = [getattr(self, f.name) for f in self.__dataclass_fields__.values()
                  if f.type == "float"]
        if not all(math.isfinite(v) for v in values):
            raise ValueError("All numeric settings must be finite")


def derivative(state, force, c: Config, disturbance=0.0):
    """Return [velocity, acceleration] for actual position/velocity state."""
    y, v = state
    feedforward = c.wn**2 * c.reference if c.feedforward else 0.0
    return np.array([v, -c.wn**2*y - 2*c.zeta*c.wn*v + force + disturbance + feedforward])


def scheduled_gains(c: Config, error: float):
    if not c.adaptive:
        return c.kp, c.ki, c.kd, "fixed"
    magnitude = abs(error)
    if magnitude <= 0.25:
        return c.kp, c.ki, c.kd, "near-setpoint"
    if magnitude <= 0.75:
        return c.kp*1.25, c.ki*0.75, c.kd*1.15, "transient"
    return c.kp*1.6, c.ki*0.35, c.kd*1.3, "large-error"


def simulate(c: Config, disturbance=0.0):
    """Return a structured array containing the complete reproducible trajectory."""
    rng = np.random.default_rng(c.seed)
    count = int(round(c.duration/c.dt))
    dtype = [(name, float) for name in ("t", "position", "velocity", "measurement",
             "reference", "error", "integral", "derivative", "force", "unsaturated", "disturbance")]
    rows = np.zeros(count+1, dtype=dtype)
    y, v, integral, derivative_state = c.initial_position, c.initial_velocity, 0.0, 0.0
    previous_measurement = y
    alpha = c.derivative_tau/(c.derivative_tau+c.dt)

    def record(index, t, measurement, error, force, unsaturated):
        rows[index] = (t, y, v, measurement, c.reference, error, integral,
                       derivative_state, force, unsaturated, disturbance)

    record(0, 0.0, y, c.reference-y, 0.0, 0.0)
    for k in range(1, count+1):
        measurement = y + (c.noise_std*rng.normal() if c.noise_std else 0.0)
        error = c.reference-measurement
        kp, ki, kd, _ = scheduled_gains(c, error)
        raw_derivative = -(measurement-previous_measurement)/c.dt
        derivative_state = alpha*derivative_state+(1-alpha)*raw_derivative
        proposed = float(np.clip(integral+error*c.dt, -c.max_integral, c.max_integral))
        unsaturated = kp*error+ki*proposed+kd*derivative_state
        force = float(np.clip(unsaturated, -c.max_force, c.max_force))
        drives_further = (abs(unsaturated) > c.max_force and np.sign(error) == np.sign(unsaturated) and ki > 0)
        if drives_further:
            unsaturated = kp*error+ki*integral+kd*derivative_state
            force = float(np.clip(unsaturated, -c.max_force, c.max_force))
        else:
            integral = proposed
        acceleration = derivative((y, v), force, c, disturbance)[1]
        v += acceleration*c.dt
        y += v*c.dt
        previous_measurement = measurement
        record(k, k*c.dt, measurement, error, force, unsaturated)
    return rows


def performance_metrics(rows, tolerance=0.02):
    """Compute step overshoot, 10–90% rise, 2% settling, ITAE and ISE."""
    if len(rows) < 2:
        raise ValueError("At least two samples are required")
    first, last = rows[0], rows[-1]
    step = abs(first["reference"]-first["position"])
    direction = np.sign(first["reference"]-first["position"]) or 1.0
    band = max(step*tolerance, 1e-9)
    progress = direction*(rows["position"]-first["position"])/step if step > 1e-12 else np.ones(len(rows))
    peak_index = int(np.argmax(direction*rows["position"]))
    peak = float(rows["position"][peak_index])
    outside = np.flatnonzero(np.abs(rows["reference"]-rows["position"]) > band)
    settling = float(rows["t"][outside[-1]+1]) if len(outside) and outside[-1]+1 < len(rows) else (0.0 if not len(outside) else None)
    rise10 = np.flatnonzero(progress >= 0.1)
    rise90 = np.flatnonzero(progress >= 0.9)
    rise = float(rows["t"][rise90[0]]-rows["t"][rise10[0]]) if len(rise10) and len(rise90) else None
    dt = np.diff(rows["t"])
    actual_error = rows["reference"]-rows["position"]
    return {"peak": peak, "peak_time": float(rows["t"][peak_index]),
            "overshoot": max(0.0, direction*(peak-first["reference"]))/step if step > 1e-12 else 0.0,
            "rise_time": rise, "settling_time": settling,
            "final_error": float(last["reference"]-last["position"]),
            "itae": float(np.sum(rows["t"][1:]*np.abs(actual_error[1:])*dt)),
            "ise": float(np.sum(actual_error[1:]**2*dt)),
            "max_force": float(np.max(np.abs(rows["force"])))}


def open_loop_response(c: Config, frequency):
    """Continuous L(jw)=C(jw)P(jw), including the derivative filter."""
    s = 1j*frequency
    plant = 1/(s*s+2*c.zeta*c.wn*s+c.wn**2)
    derivative_gain = c.kd*s/(1+c.derivative_tau*s) if c.derivative_tau else c.kd*s
    controller = c.kp+c.ki/s+derivative_gain
    return plant*controller


def bode_response(c: Config, minimum=0.01, maximum=100.0, points=1200):
    frequencies = np.geomspace(minimum, maximum, points)
    response = np.array([open_loop_response(c, f) for f in frequencies])
    magnitude_db = 20*np.log10(np.maximum(np.abs(response), 1e-15))
    phase = np.unwrap(np.angle(response))
    gain_crossover = None
    indices = np.flatnonzero((magnitude_db[:-1] >= 0) & (magnitude_db[1:] < 0))
    if len(indices):
        i = int(indices[0])
        fraction = magnitude_db[i]/(magnitude_db[i]-magnitude_db[i+1])
        frequency = frequencies[i]+fraction*(frequencies[i+1]-frequencies[i])
        phase_at = np.angle(open_loop_response(c, frequency))
        while phase_at-phase[i] > np.pi: phase_at -= 2*np.pi
        while phase_at-phase[i] < -np.pi: phase_at += 2*np.pi
        gain_crossover = (float(frequency), float(180+np.degrees(phase_at)))
    return {"frequency": frequencies, "magnitude_db": magnitude_db, "phase": phase,
            "gain_crossover": gain_crossover}


def characteristic_polynomial(c: Config):
    """Coefficients in descending powers for the filtered continuous loop."""
    tau = c.derivative_tau
    if tau == 0:
        return np.array([1.0, 2*c.zeta*c.wn+c.kd, c.wn**2+c.kp, c.ki])
    return np.array([tau, 1+2*c.zeta*c.wn*tau,
                     c.wn**2*tau+2*c.zeta*c.wn+c.kp*tau+c.kd,
                     c.wn**2+c.kp+c.ki*tau, c.ki])


def pole_placement(c: Config, desired_wn=2.4, desired_zeta=0.9):
    """PD state-feedback synthesis; deliberately no integral disturbance rejection."""
    if desired_wn <= 0 or desired_zeta <= 0:
        raise ValueError("Desired poles must be positive")
    return {"kp": max(0.0, desired_wn**2-c.wn**2),
            "kd": max(0.0, 2*desired_zeta*desired_wn-2*c.zeta*c.wn), "ki": 0.0}


def optimize_pid(c: Config, evaluations=96, seed=42):
    """Seeded global search plus coordinate refinement under actual saturation."""
    rng = np.random.default_rng(seed)
    bounds = {"kp": (0.0, 12.0), "ki": (0.0, 6.0), "kd": (0.0, 4.0)}
    evaluations = max(24, min(240, int(evaluations)))
    count = 0

    def evaluate(gains):
        nonlocal count
        count += 1
        candidate = Config(**{**asdict(c), **gains, "adaptive": False, "noise_std": 0.0})
        try:
            rows = simulate(candidate)
            m = performance_metrics(rows)
            if not np.all(np.isfinite(rows["position"])) or np.max(np.abs(rows["position"])) > 1e6:
                return math.inf, None
            settling = m["settling_time"] if m["settling_time"] is not None else c.duration*1.5
            saturated = np.mean(np.abs(rows["unsaturated"]) > np.abs(rows["force"])+1e-9)
            cost = 20*m["overshoot"]+4*settling/c.duration+m["itae"]/c.duration+0.002*saturated
            return float(cost), (gains.copy(), m)
        except (ValueError, FloatingPointError):
            return math.inf, None

    best_cost, best = evaluate({"kp": c.kp, "ki": c.ki, "kd": c.kd})
    best_gains = {"kp": c.kp, "ki": c.ki, "kd": c.kd}
    for _ in range(evaluations):
        gains = {key: rng.uniform(*bounds[key]) for key in bounds}
        cost, result = evaluate(gains)
        if cost < best_cost:
            best_cost, best, best_gains = cost, result, gains
    steps = {"kp": 2.0, "ki": 1.0, "kd": 0.6}
    for _ in range(7):
        improved = False
        for key in bounds:
            for sign in (-1, 1):
                gains = dict(best_gains)
                gains[key] = float(np.clip(gains[key]+sign*steps[key], *bounds[key]))
                cost, result = evaluate(gains)
                if cost < best_cost:
                    best_cost, best, best_gains = cost, result, gains
                    improved = True
        if not improved:
            steps = {key: value/2 for key, value in steps.items()}
    return {"cost": best_cost, "gains": best_gains, "metrics": best[1] if best else None,
            "evaluations": count, "seed": seed}


def robustness_sweep(c: Config, variation=0.25, grid=5, max_overshoot=0.35, max_settling=None):
    """Explicit acceptance audit; a passing grid is not a formal stability proof."""
    if not 0 <= variation <= 0.6 or grid < 3:
        raise ValueError("Variation must be in [0,0.6] and grid at least three")
    max_settling = c.duration if max_settling is None else max_settling
    results = []
    for wn in np.linspace(c.wn*(1-variation), c.wn*(1+variation), grid):
        for zeta in np.linspace(max(0, c.zeta*(1-variation)), c.zeta*(1+variation), grid):
            candidate = Config(**{**asdict(c), "wn": float(wn), "zeta": float(zeta), "adaptive": False, "noise_std": 0.0})
            rows = simulate(candidate)
            m = performance_metrics(rows)
            bounded = bool(np.all(np.isfinite(rows["position"])) and np.max(np.abs(rows["position"])) < 1e6)
            settling = m["settling_time"]
            passed = bounded and m["overshoot"] <= max_overshoot and settling is not None and settling <= max_settling
            results.append({"wn": float(wn), "zeta": float(zeta), **m, "bounded": bounded, "pass": bool(passed)})
    return results
`,
"cops/optimize_cops.py": `"""Command-line deterministic PID optimization and robustness report."""
import json
from dataclasses import replace
from cops_engine import Config, optimize_pid, robustness_sweep, simulate, performance_metrics


def main():
    config = Config(duration=20.0)
    result = optimize_pid(config, evaluations=96, seed=42)
    if result["metrics"] is None:
        raise RuntimeError("No finite controller was found")
    optimized = replace(config, **result["gains"], adaptive=False)
    report = {"optimization": result, "nominal": performance_metrics(simulate(optimized)),
              "robustness": robustness_sweep(optimized, variation=0.25, grid=5)}
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
`,
"cops/test_cops.py": `import numpy as np
from dataclasses import replace
from cops_engine import (Config, derivative, simulate, performance_metrics,
    open_loop_response, characteristic_polynomial, pole_placement,
    optimize_pid, robustness_sweep)


def test_state_derivative():
    c = Config(duration=2)
    actual = derivative((2, 3), 4, c, 1)
    expected = -c.wn**2*2-2*c.zeta*c.wn*3+4+1+c.wn**2*c.reference
    assert actual[0] == 3 and abs(actual[1]-expected) < 1e-12


def test_no_reference_derivative_kick():
    a = simulate(replace(Config(duration=.1), kd=2, derivative_tau=0))
    b = simulate(replace(Config(duration=.1, reference=4.8), kd=2, derivative_tau=0))
    assert a["derivative"][1] == 0 and b["derivative"][1] == 0


def test_saturation_and_reproducibility():
    c = replace(Config(duration=2, noise_std=.01), kp=100, ki=10, max_force=1, max_integral=.2)
    a, b = simulate(c), simulate(c)
    assert np.array_equal(a, b)
    assert np.max(np.abs(a["force"])) <= 1+1e-12
    assert np.max(np.abs(a["integral"])) <= .2+1e-12


def test_disturbance_rejection():
    c = replace(Config(), kp=8, ki=1, kd=1)
    rows = simulate(c, disturbance=1)
    metrics = performance_metrics(rows)
    assert abs(metrics["final_error"]) < .02
    assert abs(rows["velocity"][-1]) < .05


def test_frequency_and_poles():
    c = Config()
    response = open_loop_response(c, 2.0)
    assert np.isfinite(response) and abs(response) > 0
    assert len(characteristic_polynomial(c)) == 5
    gains = pole_placement(c)
    assert abs(c.wn**2+gains["kp"]-2.4**2) < 1e-12
    assert gains["ki"] == 0


def test_optimizer_and_robustness():
    c = Config(duration=8)
    result = optimize_pid(c, evaluations=24, seed=7)
    assert np.isfinite(result["cost"]) and result["evaluations"] > 24
    rows = robustness_sweep(c, variation=.2, grid=3)
    assert len(rows) == 9 and all(np.isfinite(row["peak"]) for row in rows)
`,
"cops/README.md": `# COPS — Oscillation and PID Control Lab

Local deterministic numerical simulation only. It does not operate hardware,
certify safety, or validate a physical device.

## Model

The actual state is position and velocity. The plant is

    y'' + 2*zeta*wn*y' + wn^2*y = u + d + feedforward*wn^2*r

Reference precompensation makes r an open-loop equilibrium when enabled.
The PID uses measurement error, derivative-on-measurement with a first-order
low-pass filter, force saturation, integral clamping, and conditional integration.
The fixed-step solver is semi-implicit Euler with dt=0.05 s.

## Run

From this directory with Python 3.10+ and NumPy:

    python optimize_cops.py
    pytest -q test_cops.py

The optimizer uses a seeded global search followed by coordinate refinement.
Its cost combines overshoot, settling time, ITAE, and a saturation penalty.
Relay/Ziegler–Nichols remains a baseline in the web lab, not an automatically
safe final tuning. Pole placement is PD-only and cannot reject constant
 disturbances by itself.

## Validation boundary

Bode margins are for the continuous linearized loop without scheduling, noise,
or additional delay. Robustness grids report explicit acceptance criteria;
they are not formal stability proofs. Gain scheduling can destabilize a loop
even when each fixed gain set is stable. Add delay, sample-time, noise, and
switching studies before drawing stronger engineering conclusions.
`
};
