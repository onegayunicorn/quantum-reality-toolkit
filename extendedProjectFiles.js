// Additional ready-to-run Python modules for the browser toolkit.
// Kept separate from the original project catalog so each feature has one owner.
export const EXTENDED_PROJECT_FILES = {
"quantum_reality_toolkit/tunnelling.py": `"""Exact rectangular-barrier scattering in natural units hbar=m=1."""
from __future__ import annotations
import numpy as np


def analytic_transmission(height: float, width: float, energy: float) -> float:
    """Return T for V=V0 on |x|<w/2, including the E=V0 limit."""
    if height < 0 or width <= 0 or energy <= 0:
        raise ValueError("Require V0 >= 0, w > 0 and E > 0.")
    if np.isclose(energy, height, rtol=0, atol=1e-12):
        return float(1 / (1 + height * width**2 / 2))
    if energy < height:
        kappa = np.sqrt(2 * (height - energy))
        denominator = 4 * energy * (height - energy)
        return float(1 / (1 + height**2 * np.sinh(kappa * width)**2 / denominator))
    q = np.sqrt(2 * (energy - height))
    denominator = 4 * energy * (energy - height)
    return float(1 / (1 + height**2 * np.sin(q * width)**2 / denominator))


def tunnelling_transmission(V0: float, w: float, E: float, steps: int = 200) -> float:
    """Compatibility API; steps is accepted but the analytic result is exact."""
    if steps < 1:
        raise ValueError("steps must be positive")
    return analytic_transmission(V0, w, E)


def scattering_wavefunction(height: float, width: float, energy: float, x: np.ndarray) -> np.ndarray:
    """Match psi and dpsi/dx at both interfaces with incident amplitude one."""
    x = np.asarray(x, dtype=float)
    if energy <= 0 or width <= 0 or height < 0:
        raise ValueError("Invalid barrier parameters")
    k = np.sqrt(2 * energy)
    a = width / 2
    if np.isclose(energy, height, rtol=0, atol=1e-12):
        u = np.exp(-1j * k * a)
        transmitted = u**2 / (1 - 1j * k * a)
        reflection = -1j * k * a * transmitted
        inside = lambda z: u + 1j * k * u * z / (1 - 1j * k * a)
    else:
        q = np.sqrt(2 * (energy - height) + 0j)
        # Solve r,t from interface transfer matrices; interior amplitudes follow.
        def interface(k1, k2):
            ratio = k2 / k1
            return np.array([[(1 + ratio) / 2, (1 - ratio) / 2],
                             [(1 - ratio) / 2, (1 + ratio) / 2]], complex)
        propagation = np.diag([np.exp(1j * q * width), np.exp(-1j * q * width)])
        total = interface(q, k) @ propagation @ interface(k, q)
        aa, bb = np.exp(-1j * k * a), np.exp(1j * k * a)
        matrix = np.array([[total[0, 1] * bb, -bb], [total[1, 1] * bb, 0]], complex)
        rhs = -np.array([total[0, 0] * aa, total[1, 0] * aa])
        reflection, transmitted = np.linalg.solve(matrix, rhs)
        amplitudes = interface(k, q) @ np.array([aa, reflection * bb])
        inside = lambda z: amplitudes[0] * np.exp(1j * q * z) + amplitudes[1] * np.exp(-1j * q * z)
    result = np.empty(x.shape, complex)
    left, right = x < -a, x > a
    middle = ~(left | right)
    result[left] = np.exp(1j * k * x[left]) + reflection * np.exp(-1j * k * x[left])
    result[right] = transmitted * np.exp(1j * k * x[right])
    result[middle] = inside(x[middle])
    return result
`,
"quantum_reality_toolkit/dynamics.py": `"""Norm-conserving Crank-Nicolson TDSE on a Dirichlet finite-difference grid."""
from __future__ import annotations
import numpy as np
from scipy.sparse import diags, eye
from scipy.sparse.linalg import splu


def gaussian_packet(x: np.ndarray, x0: float, p0: float, sigma: float) -> np.ndarray:
    if sigma <= 0:
        raise ValueError("sigma must be positive")
    psi = np.exp(-(x - x0)**2 / (4 * sigma**2) + 1j * p0 * x)
    psi[[0, -1]] = 0
    norm = np.sqrt(np.sum(np.abs(psi)**2) * (x[1] - x[0]))
    if norm == 0:
        raise ValueError("Packet lies outside the domain")
    return psi / norm


def propagate(hamiltonian, psi0: np.ndarray, duration: float, steps: int):
    """Return times and frames using (I+i dt H/2)psi_next=(I-i dt H/2)psi."""
    if duration <= 0 or steps < 1:
        raise ValueError("Invalid duration or steps")
    dt = duration / steps
    identity = eye(hamiltonian.shape[0], format="csc")
    solver = splu((identity + 0.5j * dt * hamiltonian).tocsc())
    psi = np.asarray(psi0, complex).copy()
    times, frames = [0.0], [psi.copy()]
    for step in range(1, steps + 1):
        psi = solver.solve((identity - 0.5j * dt * hamiltonian) @ psi)
        times.append(step * dt)
        frames.append(psi.copy())
    return np.asarray(times), np.asarray(frames)


def dense_hamiltonian(x: np.ndarray, potential: np.ndarray) -> np.ndarray:
    dx = x[1] - x[0]
    n = len(x) - 2
    diagonal = 1 / dx**2 + potential[1:-1]
    off = np.full(n - 1, -0.5 / dx**2)
    return diags([off, diagonal, off], [-1, 0, 1], format="csc")
`,
"quantum_reality_toolkit/qubit.py": `"""Ideal one-qubit state, Pauli rotations, Bloch vector and Born sampling."""
from __future__ import annotations
import numpy as np

PAULI = {
    "x": np.array([[0, 1], [1, 0]], complex),
    "y": np.array([[0, -1j], [1j, 0]], complex),
    "z": np.array([[1, 0], [0, -1]], complex),
}


def normalize(state) -> np.ndarray:
    state = np.asarray(state, complex)
    norm = np.linalg.norm(state)
    if state.shape != (2,) or norm == 0:
        raise ValueError("A qubit requires two amplitudes and non-zero norm")
    return state / norm


def pauli_rotation(axis: str, angle: float) -> np.ndarray:
    if axis not in PAULI:
        raise ValueError("axis must be x, y or z")
    return np.cos(angle / 2) * np.eye(2) - 1j * np.sin(angle / 2) * PAULI[axis]


def bloch_vector(state) -> np.ndarray:
    a, b = normalize(state)
    return np.array([2 * np.real(np.conj(a) * b),
                     2 * np.imag(np.conj(a) * b),
                     abs(a)**2 - abs(b)**2])


def measurement_probabilities(state) -> tuple[float, float]:
    a, b = normalize(state)
    return float(abs(a)**2), float(abs(b)**2)


def sample_measurement(state, shots: int = 1000, seed: int = 42) -> dict:
    if shots < 1:
        raise ValueError("shots must be positive")
    p0, _ = measurement_probabilities(state)
    outcomes = np.random.default_rng(seed).random(shots) < p0
    zeros = int(np.sum(outcomes))
    return {"zeros": zeros, "ones": shots - zeros, "p0_observed": zeros / shots}
`,
"quantum_reality_toolkit/sensor_analysis.py": `"""Classical sensor Welch PSD; not a quantum measurement or spin detector."""
from __future__ import annotations
import numpy as np
from scipy.signal import welch


def sensor_response(state, signal: float, time: float, dt: float,
                    omega: float = 2.4, damping: float = 0.16,
                    coupling: float = 0.35) -> tuple[float, float, float]:
    """Semi-implicit Euler for q''+2*zeta*omega*q'+omega^2*q=drive."""
    q, v = state
    dt = min(max(dt, 0), 0.05)
    drive = coupling * signal * np.sin(0.7 * time)
    next_v = v + (drive - 2 * damping * omega * v - omega**2 * q) * dt
    return q + next_v * dt, next_v, drive


def welch_psd(time_s, values, segment_size: int = 256):
    """Resample irregular samples uniformly, then compute one-sided PSD."""
    time_s, values = np.asarray(time_s, float), np.asarray(values, float)
    valid = np.isfinite(time_s) & np.isfinite(values)
    time_s, values = time_s[valid], values[valid]
    if len(time_s) < 16 or time_s[-1] <= time_s[0]:
        raise ValueError("At least 16 samples and positive duration are required")
    rate = (len(time_s) - 1) / (time_s[-1] - time_s[0])
    uniform_t = np.linspace(time_s[0], time_s[-1], min(1024, len(time_s)))
    uniform = np.interp(uniform_t, time_s, values)
    actual_rate = (len(uniform_t) - 1) / (uniform_t[-1] - uniform_t[0])
    segment_size = min(segment_size, len(uniform))
    frequency, density = welch(uniform, fs=actual_rate, window="hann",
                               nperseg=segment_size, noverlap=segment_size // 2,
                               detrend="constant", scaling="density")
    return frequency, density
`,
"quantum_reality_toolkit/export_utils.py": `"""Reproducible project catalog and ZIP export with SHA-256 integrity hashes."""
from __future__ import annotations
from pathlib import Path
import hashlib
import json
import zipfile


def build_catalog(root: str | Path) -> dict:
    root = Path(root)
    files = []
    for path in sorted(root.rglob("*")):
        if path.is_file() and path.name not in {"catalog.json", "quantum_reality_toolkit.zip"}:
            data = path.read_bytes()
            files.append({"path": path.relative_to(root).as_posix(),
                          "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    return {"format": "qrt-integrity-v1", "algorithm": "SHA-256", "files": files}


def export_project(root: str | Path, destination: str | Path) -> Path:
    root, destination = Path(root), Path(destination)
    catalog = build_catalog(root)
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
        for item in catalog["files"]:
            archive.write(root / item["path"], item["path"])
        archive.writestr("catalog.json", json.dumps(catalog, indent=2))
    return destination
`,
"tests/test_extended_physics.py": `import numpy as np
import pytest
from quantum_reality_toolkit.tunnelling import analytic_transmission, scattering_wavefunction
from quantum_reality_toolkit.qubit import normalize, pauli_rotation, bloch_vector, measurement_probabilities
from quantum_reality_toolkit.sensor_analysis import welch_psd


def test_barrier_closed_form_and_flux():
    assert analytic_transmission(5, 1, 2) == pytest.approx(0.0282352403218293)
    assert analytic_transmission(5, 1, 5) == pytest.approx(2 / 7)
    assert analytic_transmission(5, 1, 8) == pytest.approx(0.904115455723189)
    width, height = 2, 3
    resonance = height + np.pi**2 / (2 * width**2)
    assert analytic_transmission(height, width, resonance) == pytest.approx(1)


def test_critical_wavefunction_interfaces():
    height, width = 5, 1
    a = width / 2
    x = np.array([-a - 1e-8, -a, a, a + 1e-8])
    psi = scattering_wavefunction(height, width, height, x)
    np.testing.assert_allclose(psi[0], psi[1], atol=1e-7)
    np.testing.assert_allclose(psi[2], psi[3], atol=1e-7)


def test_qubit_rotation_and_bloch_norm():
    plus = pauli_rotation("y", np.pi / 2) @ normalize([1, 0])
    assert measurement_probabilities(plus) == pytest.approx((0.5, 0.5))
    np.testing.assert_allclose(bloch_vector(plus), [1, 0, 0], atol=1e-12)


def test_welch_recovers_tone():
    time = np.arange(512) / 50
    frequency, density = welch_psd(time, np.sin(2 * np.pi * 5 * time))
    assert abs(frequency[np.argmax(density)] - 5) < 0.3
`,
};
