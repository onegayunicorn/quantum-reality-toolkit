// Ready-to-run Python counterpart for the State Transition Lab.
export const STATE_TRANSITION_PROJECT_FILES = {
"quantum_reality_toolkit/state_transition.py": `"""Typed FSM, bounded aggregation, Bell statistics, and hypothesis audits.

This module does not claim a new physical theory. The signaling model is a
deliberately nonlocal diagnostic. Scaling exponents are algebraic fits.
"""
from __future__ import annotations
from dataclasses import dataclass, asdict
from typing import Callable
import math
import numpy as np


@dataclass(frozen=True)
class TransitionRule:
    id: str
    source: str
    target: str
    required_force: float = 0.0
    minimum_force: float = 0.0
    weight: float = 1.0
    enabled: bool = True

    def __post_init__(self) -> None:
        if not self.id or not self.source or not self.target:
            raise ValueError("Rule id and states must be non-empty")
        if min(self.required_force, self.minimum_force, self.weight) < 0:
            raise ValueError("Force thresholds and weight must be non-negative")


DEFAULT_RULES = (
    TransitionRule("excite", "ready", "excited", 1.0),
    TransitionRule("relax", "excited", "ready"),
    TransitionRule("ionize", "excited", "ionized", 3.0, 2.5, 0.5),
    TransitionRule("recombine", "ionized", "ready"),
)


def eligible_rules(state: str, force: float, rules=DEFAULT_RULES) -> list[TransitionRule]:
    """Enforce every force field; no implicit transition is invented."""
    if not math.isfinite(force) or force < 0:
        raise ValueError("force must be finite and non-negative")
    return [r for r in rules if r.enabled and r.source == state
            and force >= r.required_force and force >= r.minimum_force]


def choose_transition(state: str, force: float, random_value: float,
                      rules=DEFAULT_RULES) -> TransitionRule | None:
    candidates = eligible_rules(state, force, rules)
    if not candidates:
        return None
    total = sum(r.weight for r in candidates)
    if total <= 0:
        raise ValueError("eligible rules require positive total weight")
    if not 0 <= random_value < 1:
        raise ValueError("random_value must be in [0, 1)")
    target = random_value * total
    for rule in candidates:
        target -= rule.weight
        if target < 0:
            return rule
    return candidates[-1]


def run_machine(rules, initial: str, force: float, steps: int, seed: int) -> dict:
    """Return a reproducible trajectory and visit counts."""
    if not 1 <= steps <= 100_000:
        raise ValueError("steps must be in [1, 100000]")
    rng = np.random.default_rng(seed)
    state, blocked = initial, 0
    counts = {initial: 1}
    history = [{"step": 0, "state": initial, "rule": "initial", "force": force}]
    for step in range(1, steps + 1):
        rule = choose_transition(state, force, float(rng.random()), rules)
        if rule is None:
            blocked += 1
            history.append({"step": step, "from": state, "state": state,
                            "rule": None, "force": force})
            continue
        history.append({"step": step, "from": state, "state": rule.target,
                        "rule": rule.id, "force": force})
        state = rule.target
        counts[state] = counts.get(state, 0) + 1
    return {"initial": initial, "force": force, "steps": steps, "seed": seed,
            "final": state, "blocked": blocked, "counts": counts, "history": history}


def aggregate_grid(values, micro_per_cell: int = 2, density: float = 1.0) -> dict:
    """Aggregate every cell, including a partial final cell; never grow the grid."""
    values = np.asarray(values, dtype=float)
    if values.ndim != 1 or not len(values) or not np.all(np.isfinite(values)) or np.any(values < 0):
        raise ValueError("values must be a non-empty finite non-negative vector")
    if not 1 <= micro_per_cell <= 64:
        raise ValueError("micro_per_cell must be in [1, 64]")
    if not math.isfinite(density) or density <= 0:
        raise ValueError("density must be positive")
    coarse = np.array([values[i:i + micro_per_cell].sum() * density
                       for i in range(0, len(values), micro_per_cell)])
    round_trip = np.concatenate([np.full(min(micro_per_cell, len(values) - i * micro_per_cell),
                                        coarse[i] / density / min(micro_per_cell, len(values) - i * micro_per_cell))
                                 for i in range(len(coarse))])
    return {"coarse": coarse, "fine_total": float(values.sum()),
            "coarse_total": float(coarse.sum()), "retained": 0,
            "round_trip_error": float(np.max(np.abs(values - round_trip)))}


def mirror_mesh(values, variant: str = "aligned") -> dict:
    values = np.asarray(values, dtype=float)
    if values.ndim != 1 or len(values) < 2 or not np.all(np.isfinite(values)):
        raise ValueError("a finite mesh is required")
    reflected = values[::-1]
    compared, reference = ((values[1:], reflected[:-1]) if variant == "offset"
                           else (values, reflected))
    errors = np.abs(compared - reference)
    scale = max(1e-15, float(np.max(np.abs(values))))
    integrity = max(0.0, 1.0 - float(errors.sum()) / (len(compared) * scale))
    return {"integrity": integrity, "max_error": float(errors.max()),
            "mean_error": float(errors.mean()), "pass": integrity >= 0.8,
            "variant": variant}


def local_hidden_variable_shot(a: float, b: float, lam: float) -> tuple[int, int]:
    outcome_a = 1 if math.cos(a - lam) >= 0 else -1
    outcome_b = -1 if math.cos(b - lam) >= 0 else 1
    return outcome_a, outcome_b


SETTINGS = ((0.0, math.pi / 4), (0.0, 3 * math.pi / 4),
            (math.pi / 2, math.pi / 4), (math.pi / 2, 3 * math.pi / 4))


def quantum_correlation(a: float, b: float) -> float:
    return -math.cos(a - b)


def chsh(correlations) -> float:
    return float(correlations[0] - correlations[1] + correlations[2] + correlations[3])


def run_bell(model: str = "local", shots: int = 10_000, seed: int = 42,
             coupling: float = 0.0) -> dict:
    """Sample local, ideal-quantum, or explicitly signaling toy correlations."""
    if model not in {"local", "quantum", "signal", "density"}:
        raise ValueError("unknown model")
    if not 100 <= shots <= 100_000:
        raise ValueError("shots must be in [100, 100000]")
    rng = np.random.default_rng(seed)
    rows = []
    for a, b in SETTINGS:
        products, bob_plus = [], 0
        for _ in range(shots):
            lam = float(rng.uniform(0, 2 * math.pi))
            if model == "quantum":
                outcome_a = 1 if rng.random() < 0.5 else -1
                same = rng.random() < (1 + quantum_correlation(a, b)) / 2
                outcome_b = outcome_a if same else -outcome_a
            else:
                outcome_a, outcome_b = local_hidden_variable_shot(a, b, lam)
                if model == "signal":
                    # Nonphysical: Bob's setting depends on Alice's outcome.
                    _, outcome_b = local_hidden_variable_shot(a, b + coupling * outcome_a, lam)
                if model == "density":
                    # Audit of proposed patch: density rescaling is inert for
                    # sign outcomes; only the lambda drift can affect Bob.
                    perturbation = coupling * outcome_a * math.sin(a)
                    updated_lambda = (lam + 0.05 * perturbation) % (2 * math.pi)
                    _, outcome_b = local_hidden_variable_shot(a, b, updated_lambda)
            products.append(outcome_a * outcome_b)
            bob_plus += outcome_b == 1
        correlation = float(np.mean(products))
        rows.append({"a": a, "b": b, "correlation": correlation,
                     "standard_error": math.sqrt(max(0, 1 - correlation**2) / shots),
                     "bob_plus": bob_plus / shots, "shots": shots})
    correlations = [r["correlation"] for r in rows]
    analytic_local = [-1 + 2 * min(abs(a - b), 2 * math.pi - abs(a - b)) / math.pi for a, b in SETTINGS]
    signal = (abs(rows[0]["bob_plus"] - rows[2]["bob_plus"])
              + abs(rows[1]["bob_plus"] - rows[3]["bob_plus"]))
    return {"model": model, "shots": shots, "seed": seed, "coupling": coupling,
            "rows": rows, "S": chsh(correlations),
            "analytic_local_S": chsh(analytic_local),
            "quantum_S": chsh([quantum_correlation(a, b) for a, b in SETTINGS]),
            "hoeffding_999_radius": math.sqrt(2 * math.log(16000) / shots),
            "marginals_differ": signal,
            "caveat": "Finite-shot estimates can fluctuate outside analytic bounds."}


def scaling_audit(mass_ratio=1e-9, frequency_ratio=1e6, empirical_ratio=1e-4) -> dict:
    """Evaluate an ansatz and its algebraic fit; do not infer a physical law."""
    if not all(math.isfinite(v) and v > 0 for v in (mass_ratio, frequency_ratio, empirical_ratio)):
        raise ValueError("ratios must be positive and finite")
    predicted = math.sqrt(mass_ratio) * frequency_ratio
    beta = ((math.log(empirical_ratio) - 0.5 * math.log(mass_ratio))
            / math.log(frequency_ratio))
    return {"mass_ratio": mass_ratio, "frequency_ratio": frequency_ratio,
            "empirical_ratio": empirical_ratio, "predicted": predicted,
            "beta": beta, "attenuation": empirical_ratio / predicted,
            "fitted_prediction": math.sqrt(mass_ratio) * frequency_ratio**beta,
            "status": "unvalidated-ansatz"}


def interference(visibility: float = 0.8, phases: int = 101) -> dict:
    """Two output ports P1=.5*(1+V*cos(phi)), P2=1-P1."""
    if not 0 <= visibility <= 1 or phases < 3:
        raise ValueError("visibility must be in [0,1], phases >= 3")
    phase = np.linspace(0, 2 * math.pi, phases)
    p1 = 0.5 * (1 + visibility * np.cos(phase))
    p2 = 1 - p1
    return {"phase": phase, "p1": p1, "p2": p2,
            "norm_error": float(np.max(np.abs(p1 + p2 - 1))),
            "min": float(p1.min()), "max": float(p1.max())}
`,
"tests/test_state_transition.py": `import math
import numpy as np
import pytest
from quantum_reality_toolkit.state_transition import (
    DEFAULT_RULES, TransitionRule, eligible_rules, run_machine, aggregate_grid,
    mirror_mesh, run_bell, scaling_audit, interference)


def test_force_fields_are_enforced():
    assert [r.id for r in eligible_rules("excited", 1)] == ["relax"]
    assert "ionize" in [r.id for r in eligible_rules("excited", 3)]


def test_seeded_machine_is_repeatable():
    a = run_machine(DEFAULT_RULES, "ready", 3, 100, 42)
    b = run_machine(DEFAULT_RULES, "ready", 3, 100, 42)
    assert a == b


def test_partial_grid_cell_is_retained():
    result = aggregate_grid(np.ones(5), 2)
    np.testing.assert_allclose(result["coarse"], [2, 2, 1])
    assert result["coarse_total"] == 5
    assert result["retained"] == 0


def test_repeated_aggregation_never_grows_grid():
    result = aggregate_grid(np.ones(64), 2)
    assert len(aggregate_grid(result["coarse"], 2)["coarse"]) == 16


def test_mirror_metric_detects_offset():
    assert mirror_mesh([1, 2, 3, 2, 1])["pass"]
    assert not mirror_mesh([1, 2, 3, 4], "offset")["pass"]


def test_local_and_quantum_chsh_references():
    local = run_bell("local", 20_000, 42)
    quantum = run_bell("quantum", 30_000, 42)
    assert abs(local["analytic_local_S"]) == pytest.approx(2)
    assert abs(local["S"]) == pytest.approx(2, abs=0.08)
    assert abs(quantum["S"]) == pytest.approx(2 * math.sqrt(2), abs=0.08)


def test_signaling_toy_is_detected_not_endorsed():
    result = run_bell("signal", 5_000, 42, math.pi / 2)
    assert result["marginals_differ"] > 0.5


def test_density_feedback_does_not_establish_nonlocality():
    result = run_bell("density", 20_000, 42, 0.15)
    assert abs(result["S"]) == pytest.approx(2, abs=0.08)
    assert result["marginals_differ"] < 0.08


def test_scaling_arithmetic():
    result = scaling_audit()
    assert result["predicted"] == pytest.approx(10**1.5)
    assert result["beta"] == pytest.approx(1 / 6)


def test_two_port_interference_is_normalized():
    result = interference(0.8)
    assert result["norm_error"] < 1e-12
    assert result["min"] == pytest.approx(0.1)
    assert result["max"] == pytest.approx(0.9)
`,
"docs/state-transition-audit.md": `# State Transition audit

## Verified scope
- Transition rules enforce required and minimum force and use explicit weights.
- Seeded trajectories are reproducible; blocked transitions leave state unchanged.
- Aggregation retains partial cells and never increases grid size.
- Mirror integrity is a numerical comparison, not proof of physical equivalence.

## Bell evidence boundary
The exact local hidden-variable correlations obey |E[S]| <= 2. A finite-shot
estimate can fluctuate outside that bound. The ideal singlet reference gives
|S| = 2 sqrt(2). The signaling toy makes Bob's setting depend on Alice's outcome;
its marginal-setting dependence permits communication and is nonphysical.

The proposed density-only feedback does not establish nonlocality or reproduce
quantum correlations. Persistent shared state alone is insufficient.

## Scaling hypothesis
For mass ratio 1e-9 and frequency ratio 1e6, beta=1 predicts 10^1.5 = 31.6228,
not 1e-4. Fitting 1e-4 requires beta=1/12 and an attenuation of about 3.1623e-6
relative to the beta=1 prediction. This is an algebraic fit, not a derived law.

## Interference
P1(phi)=.5*(1+V*cos(phi)), P2=1-P1. Visibility is phenomenological. No which-path
mechanism, decoherence rate, or sensor-derived quantum observable is inferred.
`,
};
