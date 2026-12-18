// Downloadable, dependency-light Python counterparts for the two audited labs.
const ALCHEMY_PY = String.raw`"""Audited thermodynamic, nuclear, symbolic, and FMO equations (SI unless noted)."""
import numpy as np

R_GAS = 8.31446261815324
U_MEV = 931.49410242
H_MASS_U = 1.00782503223
N_MASS_U = 1.00866491595
CM_TO_RAD_PS = 2 * np.pi * 299792458 * 100 / 1e12


def gibbs(delta_h, delta_s, temperature=298.15):
    if temperature <= 0:
        raise ValueError("temperature must be positive")
    return delta_h - temperature * delta_s


def arrhenius(prefactor, activation, temperature):
    if prefactor <= 0 or temperature <= 0:
        raise ValueError("prefactor and temperature must be positive")
    return prefactor * np.exp(-activation / (R_GAS * temperature))


def clausius(p1, t1, t2, delta_h):
    if min(p1, t1, t2) <= 0:
        raise ValueError("pressures and temperatures must be positive")
    return p1 * np.exp(-delta_h / R_GAS * (1 / t2 - 1 / t1))


def stokes(radius, rho_p, rho_f, viscosity, gravity=9.80665):
    if min(radius, rho_f, viscosity, gravity) <= 0:
        raise ValueError("invalid Stokes input")
    velocity = 2 * radius**2 * (rho_p - rho_f) * gravity / (9 * viscosity)
    reynolds = rho_f * abs(velocity) * 2 * radius / viscosity
    return velocity, reynolds, reynolds < 1


def michaelis(vmax, km, substrate):
    if vmax <= 0 or km < 0 or substrate < 0 or km + substrate <= 0:
        raise ValueError("invalid Michaelis-Menten input")
    return vmax * substrate / (km + substrate)


def decay(initial, half_life, elapsed):
    if initial <= 0 or half_life <= 0 or elapsed < 0:
        raise ValueError("invalid decay input")
    lam = np.log(2) / half_life
    remaining = initial * np.exp(-lam * elapsed)
    return remaining, initial - remaining, lam * remaining


def binding_energy(z, a, atomic_mass):
    """Neutral atomic masses require Z hydrogen atoms, not bare protons."""
    if not isinstance(z, (int, np.integer)) or not isinstance(a, (int, np.integer)) or z < 1 or a < z or atomic_mass <= 0:
        raise ValueError("invalid nuclear input")
    defect = z * H_MASS_U + (a - z) * N_MASS_U - atomic_mass
    total = defect * U_MEV
    return total, total / a


def stoichiometric_yield(mass, reactant_mm, product_mm, reactant_coeff=1, product_coeff=1):
    if min(mass, reactant_mm, product_mm, reactant_coeff, product_coeff) <= 0:
        raise ValueError("stoichiometric inputs must be positive")
    return mass / reactant_mm * product_coeff / reactant_coeff * product_mm


SITE_ENERGIES = np.array([12410, 12530, 12210, 12320, 12480, 12630, 12440], dtype=float)
COUPLINGS = [
    (0, 1, -87.7), (0, 2, 5.5), (0, 3, -5.9), (0, 4, 6.7), (0, 5, -13.7), (0, 6, -9.9),
    (1, 2, 30.8), (1, 3, 8.2), (1, 4, 0.7), (1, 5, 11.8), (1, 6, 4.3),
    (2, 3, -53.5), (2, 4, -2.2), (2, 5, -9.6), (2, 6, 6.0),
    (3, 4, -70.7), (3, 5, -17.0), (3, 6, -63.3), (4, 5, 81.1), (4, 6, -1.3), (5, 6, 39.7),
]


def fmo_hamiltonian():
    """Adolphs & Renger (2006), C. tepidum, point-dipole f=0.8; rad/ps.

    The mean site energy is removed as a global phase; observables are unchanged.
    """
    h = np.diag((SITE_ENERGIES - SITE_ENERGIES.mean()) * CM_TO_RAD_PS).astype(complex)
    for i, j, coupling in COUPLINGS:
        h[i, j] = h[j, i] = coupling * CM_TO_RAD_PS
    return h


def simulate_fmo(initial_site=0, dephasing=0.15, sink_rate=0.8, duration=5.0, dt=0.005):
    if not 0 <= initial_site < 7 or duration <= 0 or dt <= 0 or duration > 20 or dt > 0.05:
        raise ValueError("invalid FMO configuration")
    steps_float = duration / dt
    steps = round(steps_float)
    if steps < 1 or steps > 4000 or not np.isclose(steps_float, steps, rtol=0, atol=1e-9):
        raise ValueError("duration/dt must be an integer from 1 to 4000")
    if min(dephasing, sink_rate) < 0 or max(dephasing, sink_rate) > 20:
        raise ValueError("rates must be from 0 to 20 ps^-1")
    h = fmo_hamiltonian()
    rho = np.zeros((7, 7), complex)
    rho[initial_site, initial_site] = 1
    sink = 0.0
    history = []

    def derivative(state, sink_value):
        commutator = h @ state - state @ h
        result = -1j * commutator
        result -= dephasing * (state - np.diag(np.diag(state)))
        for i in range(7):
            for j in range(7):
                result[i, j] -= sink_rate * ((i == 2) + (j == 2)) * state[i, j] / 2
        return result, sink_rate * state[2, 2].real

    def record(time, sink_value):
        trace = np.trace(rho).real
        history.append({"t": time, "populations": np.diag(rho).real.copy(), "trace": trace,
                        "sink": sink_value, "purity": np.sum(np.abs(rho)**2)})

    record(0.0, sink)
    for step in range(1, steps + 1):
        k1, s1 = derivative(rho, sink)
        k2, s2 = derivative(rho + dt * k1 / 2, sink + dt * s1 / 2)
        k3, s3 = derivative(rho + dt * k2 / 2, sink + dt * s2 / 2)
        k4, s4 = derivative(rho + dt * k3, sink + dt * s3)
        rho += dt * (k1 + 2*k2 + 2*k3 + k4) / 6
        sink += dt * (s1 + 2*s2 + 2*s3 + s4) / 6
        record(step * dt, sink)
    final = history[-1]
    return history, {"trace_error": abs(final["trace"] + sink - 1), "efficiency": sink,
                     "normalized_purity": final["purity"] / final["trace"]**2}
`;

const ENTANGLEMENT_PY = String.raw`"""Two-qubit state-vector operations and seeded measurement statistics."""
import numpy as np

I2 = np.eye(2, dtype=complex)
X = np.array([[0, 1], [1, 0]], complex)
Y = np.array([[0, -1j], [1j, 0]], complex)
Z = np.diag([1, -1]).astype(complex)
H = np.array([[1, 1], [1, -1]], complex) / np.sqrt(2)


def normalize(state):
    state = np.asarray(state, complex)
    if state.shape != (4,):
        raise ValueError("four amplitudes required")
    norm = np.linalg.norm(state)
    if not np.isfinite(norm) or norm == 0:
        raise ValueError("invalid norm")
    return state / norm


def bell(kind="phi+"):
    states = {
        "phi+": [1, 0, 0, 1], "phi-": [1, 0, 0, -1],
        "psi+": [0, 1, 1, 0], "psi-": [0, 1, -1, 0],
    }
    if kind not in states:
        raise ValueError("unknown Bell state")
    return normalize(np.array(states[kind], complex) / np.sqrt(2))


def product(a, b):
    return normalize(np.kron(normalize(np.pad(a, (0, 2)))[:2], normalize(np.pad(b, (0, 2)))[:2]))


def gate(state, name):
    gates = {"h0": np.kron(H, I2), "h1": np.kron(I2, H),
             "x0": np.kron(X, I2), "x1": np.kron(I2, X),
             "cnot01": np.array([[1,0,0,0],[0,1,0,0],[0,0,0,1],[0,0,1,0]], complex),
             "cnot10": np.array([[1,0,0,0],[0,0,0,1],[0,0,1,0],[0,1,0,0]], complex)}
    if name not in gates:
        raise ValueError("unknown gate")
    return normalize(gates[name] @ normalize(state))


def concurrence(state):
    a, b, c, d = normalize(state)
    return float(np.clip(2 * abs(a*d - b*c), 0, 1))


def reduced(state, qubit=0):
    state = normalize(state).reshape(2, 2)
    if qubit == 0:
        return state @ state.conj().T
    return state.conj().T @ state


def entanglement_entropy(state):
    eigenvalues = np.linalg.eigvalsh(reduced(state))
    eigenvalues = np.clip(eigenvalues.real, 0, 1)
    return float(-sum(p * np.log2(p) for p in eigenvalues if p > 1e-14))


def basis(name):
    bases = {"z": I2, "x": H, "y": np.array([[1, -1j], [1, 1j]], complex) / np.sqrt(2)}
    if name not in bases:
        raise ValueError("basis must be x, y, or z")
    return bases[name]


def probabilities(state, basis_a="z", basis_b="z"):
    transform = np.kron(basis(basis_a), basis(basis_b))
    return np.abs(transform @ normalize(state))**2


def measure(state, shots=1000, seed=42, basis_a="z", basis_b="z"):
    if not isinstance(shots, (int, np.integer)) or not 1 <= shots <= 100000:
        raise ValueError("invalid shot count")
    probs = probabilities(state, basis_a, basis_b)
    counts = np.random.default_rng(seed).multinomial(shots, probs)
    signs = np.array([1, -1, -1, 1])
    return {"counts": counts.tolist(), "probabilities": probs.tolist(),
            "correlation": float(signs @ counts / shots)}


def rotate_y(state, angle, qubit):
    rotation = np.array([[np.cos(angle/2), -np.sin(angle/2)],
                         [np.sin(angle/2), np.cos(angle/2)]])
    transform = np.kron(rotation, I2) if qubit == 0 else np.kron(I2, rotation)
    return normalize(transform @ normalize(state))


def quantum_chsh(state, shots=5000, seed=42):
    settings = [(0, np.pi/4), (0, -np.pi/4), (np.pi/2, np.pi/4), (np.pi/2, -np.pi/4)]
    weights = [1, 1, 1, -1]
    rows, sampled, ideal = [], 0.0, 0.0
    for index, ((a, b), weight) in enumerate(zip(settings, weights)):
        # R_y(-angle) maps the rotated observable back to Z.
        rotated = rotate_y(rotate_y(state, -a, 0), -b, 1)
        result = measure(rotated, shots, seed + index * 7919)
        exact = float(np.array([1, -1, -1, 1]) @ result["probabilities"])
        rows.append({"a": a, "b": b, "weight": weight, **result, "ideal": exact})
        sampled += weight * result["correlation"]
        ideal += weight * exact
    return {"rows": rows, "S": sampled, "idealS": ideal, "shots": shots, "seed": seed}
`;

const EVIDENCE_PY = String.raw`"""Single-source Python evidence policy and canonical hash-chain verification."""
import hashlib
import json
import re
from datetime import date

HEX64 = re.compile(r"^[0-9a-fA-F]{64}$")


def meaningful(value):
    return len(str(value or "").strip()) > 10


def valid_date(value):
    try:
        text = str(value or "").strip()
        parsed = date.fromisoformat(text)
        return parsed.isoformat() == text
    except ValueError:
        return False


def evaluate(run, today):
    if not valid_date(today):
        raise ValueError("today must be a valid YYYY-MM-DD date")
    capture = str(run.get("captureSource", "")).strip()
    physical = run.get("physical") is True
    consistent = (capture == "physically_sampled") == physical
    calibration = str(run.get("calibration", "")).strip()
    expiry = str(run.get("expiry", "")).strip()
    if calibration == "external_certified":
        calibration_ok = valid_date(expiry) and expiry > today
    else:
        calibration_ok = calibration == "factory_uncalibrated" and meaningful(run.get("drift"))
    try:
        rate, duration = float(run.get("rate")), float(run.get("duration"))
    except (TypeError, ValueError):
        rate, duration = float("nan"), float("nan")
    criteria = [
        ("capture", capture == "physically_sampled" and physical and consistent),
        ("hash", bool(HEX64.fullmatch(str(run.get("hash", "")).strip()))),
        ("range", np_isfinite(rate) and np_isfinite(duration) and 1 <= rate <= 1000 and 1 <= duration <= 86400),
        ("calibration", calibration_ok),
        ("reference", meaningful(run.get("reference"))),
        ("validator", run.get("independent") is True and len(str(run.get("validatorName", "")).strip()) > 1),
    ]
    failed = [name for name, passed in criteria if not passed]
    blocked = capture == "simulated_data" or (capture == "physically_sampled" and not physical)
    status = "VERIFIED" if not failed else "REJECTED — gate closed" if blocked else "PROPOSED"
    return {"criteria": criteria, "passed": 6-len(failed), "promotable": not failed,
            "status": status, "rejectionReasons": failed,
            "policy": "Same-day certificates expire; hex case is accepted; contradictory captures are rejected."}


def np_isfinite(value):
    # Avoid a NumPy dependency in this policy module.
    return value == value and value not in (float("inf"), float("-inf"))


def append_record(records, payload):
    previous = records[-1]["hash"] if records else "0" * 64
    body = json.dumps({"sequence": len(records)+1, "previous": previous, "payload": payload},
                      sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    digest = hashlib.sha256(body.encode()).hexdigest()
    return records + [{"sequence": len(records)+1, "previous": previous, "payload": payload,
                       "body": body, "hash": digest}]


def verify_chain(records):
    previous = "0" * 64
    for index, record in enumerate(records):
        body = json.dumps({"sequence": record.get("sequence"), "previous": previous,
                           "payload": record.get("payload")}, sort_keys=True,
                          separators=(",", ":"), ensure_ascii=False)
        if (record.get("sequence") != index+1 or record.get("previous") != previous
                or record.get("body") != body
                or record.get("hash") != hashlib.sha256(body.encode()).hexdigest()):
            return {"valid": False, "failedAt": index+1}
        previous = record["hash"]
    return {"valid": True, "failedAt": None, "count": len(records)}
`;

const TESTS_PY = String.raw`import hashlib
import numpy as np
import pytest
from analytics.alchemy import (gibbs, arrhenius, clausius, stokes, michaelis,
    decay, binding_energy, stoichiometric_yield, simulate_fmo, fmo_hamiltonian)
from analytics.entanglement import (bell, product, gate, concurrence,
    entanglement_entropy, probabilities, quantum_chsh, X, Z)
from analytics.evidence import evaluate, valid_date, append_record, verify_chain


def test_thermodynamics_and_kinetics():
    assert gibbs(10000, 20, 300) == 4000
    assert arrhenius(3.2e4, 0, 298.15) == 3.2e4
    assert clausius(101325, 300, 300, 40000) == pytest.approx(101325)
    velocity, reynolds, valid = stokes(1e-6, 2000, 1000, .001)
    assert velocity == pytest.approx(2.1792555555555556e-6)
    assert valid and reynolds < 1
    assert michaelis(12, 2, 2) == 6


def test_nuclear_and_stoichiometry():
    remaining, daughter, _ = decay(1000, 64.14*3600, 64.14*3600)
    assert remaining == pytest.approx(500)
    assert daughter == pytest.approx(500)
    total, per_nucleon = binding_energy(2, 4, 4.00260325413)
    assert total == pytest.approx(28.29566308856755)
    assert per_nucleon == pytest.approx(total/4)
    assert stoichiometric_yield(10, 196.97, 339.79) == pytest.approx(10/196.97*339.79)


def test_fmo_unitary_and_open_trace():
    assert np.max(np.abs(fmo_hamiltonian() - fmo_hamiltonian().conj().T)) < 1e-12
    _, closed = simulate_fmo(duration=.2, dt=.01, dephasing=0, sink_rate=0)
    history, opened = simulate_fmo(duration=1, dt=.01, dephasing=.15, sink_rate=.8)
    assert closed["trace_error"] < 1e-8
    assert opened["trace_error"] < 1e-8
    assert opened["efficiency"] > 0
    assert opened["normalized_purity"] <= 1.000001
    assert len(history) == 101


def test_bell_metrics_and_gate_creation():
    for kind in ("phi+", "phi-", "psi+", "psi-"):
        assert concurrence(bell(kind)) == pytest.approx(1)
        assert entanglement_entropy(bell(kind)) == pytest.approx(1)
    zero = product(np.array([1, 0]), np.array([1, 0]))
    assert concurrence(zero) == pytest.approx(0)
    assert entanglement_entropy(zero) == pytest.approx(0)
    created = gate(gate(zero, "h0"), "cnot01")
    assert concurrence(created) == pytest.approx(1)


def test_joint_probabilities_and_chsh():
    singlet = bell("psi-")
    assert probabilities(singlet) == pytest.approx([0, .5, .5, 0])
    assert probabilities(singlet, "x", "x") == pytest.approx([0, .5, .5, 0])
    result = quantum_chsh(singlet, shots=3000, seed=42)
    assert result["idealS"] == pytest.approx(-2*np.sqrt(2))
    assert abs(result["S"]) <= 4


def qualifying():
    return {"captureSource": "physically_sampled", "physical": True,
            "hash": "A"*64, "rate": 100, "duration": 200,
            "calibration": "factory_uncalibrated", "expiry": "",
            "drift": "Factory tolerance and drift are explicitly acknowledged.",
            "reference": "Reference 9.81 versus device 9.74 m/s2; error 0.71%, budget +/-2%.",
            "independent": True, "validatorName": "Independent Validator"}


def test_evidence_boundaries_and_weak_records():
    assert evaluate(qualifying(), "2026-11-13")["promotable"]
    assert evaluate({**qualifying(), "rate": 1, "duration": 1}, "2026-11-13")["promotable"]
    assert evaluate({**qualifying(), "rate": 1000, "duration": 86400}, "2026-11-13")["promotable"]
    weak = [{**qualifying(), "captureSource": "simulated_data", "physical": False},
            {**qualifying(), "physical": False}, {**qualifying(), "validatorName": "   "},
            {**qualifying(), "reference": "            "}, {**qualifying(), "rate": float("nan")},
            {**qualifying(), "duration": float("inf")}, {**qualifying(), "hash": "z"*64}]
    assert all(not evaluate(record, "2026-11-13")["promotable"] for record in weak)


def test_evidence_dates_drift_and_today():
    certified = {**qualifying(), "calibration": "external_certified", "expiry": "2026-11-13"}
    assert not evaluate(certified, "2026-11-13")["promotable"]
    assert evaluate({**certified, "expiry": "2026-11-14"}, "2026-11-13")["promotable"]
    assert valid_date("2028-02-29") and not valid_date("2027-02-29")
    assert not evaluate({**qualifying(), "drift": ""}, "2026-11-13")["promotable"]
    with pytest.raises(ValueError):
        evaluate(qualifying(), "not-a-date")


def test_hash_chain_detects_payload_and_body_tampering():
    records = append_record([], {"event": "simulated pair"})
    assert verify_chain(records)["valid"]
    changed = [dict(records[0], payload={"event": "changed"})]
    assert not verify_chain(changed)["valid"]
    changed_body = [dict(records[0], body="{}")]
    assert not verify_chain(changed_body)["valid"]
`;

const AUDIT_MD = String.raw`# Analytics audit notes

## Scope

These modules are numerical simulations. They do not operate hardware, create physical entanglement, perform QKD, digitally sign records, or certify a device.

## Corrections to the supplied material

- Arbitrary alchemical mass multipliers and metal "perfection indices" are not physical laws and are not implemented.
- SHA-256/SHA3-256 hashes are not Ed25519 signatures. Hash chains provide tamper evidence only when the canonical payload is rehashed during verification.
- Random purity, coherence, latency, pressure, and coverage displays are not measurements.
- Atomic binding energy uses neutral atomic masses and Z hydrogen atoms.
- Hg-197 electron capture to Au-197 is documented with a 64.14 h ground-state half-life; it is not a practical production route.
- The FMO model uses Adolphs & Renger (2006), C. tepidum trimer site energies and f=0.8 point-dipole couplings. The mean site energy is removed as a global phase. Dephasing and sink rates are model inputs, not fitted claims.
- The rectangular-barrier critical limit depends on units: T=1/(1+V0*w^2/4) when hbar^2/(2m)=1, and T=1/(1+V0*w^2/2) when hbar=m=1. The browser solver uses the latter.
- CHSH signs depend on the setting/sign convention. The singlet implementation reports signed S=-2*sqrt(2) for its documented optimal settings; |S|=2*sqrt(2).

## References

- J. Adolphs and T. Renger, "How Proteins Trigger Excitation Energy Transfer in the FMO Complex of Green Sulfur Bacteria," Biophysical Journal 91 (2006), 2778-2797. https://pmc.ncbi.nlm.nih.gov/articles/PMC1578489/
- NuDat/ENSDF-derived Hg-197 and Au-197 nuclear data mirrors: https://ealga.mit.edu/KAERI/cgi-bin/nuclide?nuc=Hg197 and https://wwwndc.jaea.go.jp/cgi-bin/nucltab14?79=

## Run

Install the parent project's test dependencies, then run: pytest tests/test_analytics.py -q
`;

export const ANALYTICS_PROJECT_FILES = {
  'analytics/__init__.py': '"""Audited alchemy, entanglement, and evidence modules."""\n',
  'analytics/alchemy.py': ALCHEMY_PY,
  'analytics/entanglement.py': ENTANGLEMENT_PY,
  'analytics/evidence.py': EVIDENCE_PY,
  'tests/test_analytics.py': TESTS_PY,
  'docs/ANALYTICS-AUDIT.md': AUDIT_MD
};
