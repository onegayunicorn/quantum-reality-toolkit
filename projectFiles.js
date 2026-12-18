export const PROJECT_FILES = {
"README.md": `# Quantum Reality Toolkit

A lightweight Python toolbox that bridges quantum-mechanical simulations
with real-world experimental data.

## Features
* **Quantum solver** – finite-difference solution of the 1-D time-independent
  Schrödinger equation:  -½ ψ'' + V(x) ψ = E ψ   (ℏ = 1, m = 1)
* **Simulation-to-Reality** – calibration of natural units to SI units and
  realistic noise models (Gaussian, Poisson, uniform).
* **Mathematical-Reality mapper** – abstract manifolds and operators that can
  be turned into physical observables, plus a symplectic integrator.

## Installation
    git clone https://github.com/yourname/quantum_reality_toolkit.git
    cd quantum_reality_toolkit
    pip install -e .          # or: pip install -r requirements.txt

## Quick-start
    import numpy as np
    from quantum_reality_toolkit.quantum_solver import InfiniteWell, Schrodinger1D
    from quantum_reality_toolkit.sim_to_real import calibrate_units, add_noise, expectation_value
    from quantum_reality_toolkit.math_reality_mapper import ObservableMapper

    L = 1.0
    potential = InfiniteWell(L=L)
    solver = Schrodinger1D(potential, x_min=-L/2, x_max=L/2, n_grid=500)
    energies, wavefuncs = solver.solve(n_states=3)
    print("First three energies (natural units):", energies)

    a, b = calibrate_units("calibration_data.csv")   # sim_value,real_value
    length_si = a * L + b
    print(f"L in metres: {length_si:.3e}")

    prob_density = np.abs(wavefuncs[0])**2
    noisy_density = add_noise(prob_density, noise_type="gaussian", sigma=0.02)
    exp_x = expectation_value(noisy_density, solver.x, operator="x")
    print(f"<x> (noisy) = {exp_x:.4f}")

    mapper = ObservableMapper(grid=solver.x, dx=solver.dx, scale=a, offset=b)
    print(f"<x> in SI units = {mapper.map_expectation(noisy_density, operator='x'):.4e} m")

## Tests
    pytest

## References
* Griffiths & Schroeter, *Introduction to Quantum Mechanics* (2018)
* Numerical Recipes, §11.5 (tridiagonal QL eigensolver)
* Hairer, Lubich & Wanner, *Geometric Numerical Integration* (symplectic methods)

## Extended workflows
* 'tunnelling.py': exact rectangular-barrier T, R and complex scattering waves,
  including the continuous E=V0 limit and above-barrier resonances.
* 'dynamics.py': sparse Crank-Nicolson TDSE propagation with Dirichlet walls.
* 'qubit.py': ideal one-qubit Pauli rotations, Bloch vectors and seeded Born shots.
* 'sensor_analysis.py': classical damped response and Welch PSD. Device sensor
  values are classical inputs, not direct measurements of quantum observables.
* 'export_utils.py': SHA-256 project catalog and reproducible ZIP export.

The browser dashboard performs the same calculations locally in JavaScript.
No Pyodide/WASM bridge, backend service, or remote quantum hardware is required.
Phone magnetometers cannot resolve individual-spin magnetic fields; the displayed
dipole relation is only a collective-spin order-of-magnitude model.
`,
"pyproject.toml": `[project]
name = "quantum_reality_toolkit"
version = "0.1.0"
description = "Quantum-simulation to reality conversion utilities"
authors = [{name = "Your_Name", email = "you@example.com"}]
requires-python = ">=3.10"
dependencies = [
    "numpy>=1.23",
    "scipy>=1.9",
    "matplotlib>=3.6",
    "pydantic>=2.0",
    "pandas>=2.0",
]

[project.optional-dependencies]
test = ["pytest>=7.0"]

[build-system]
requires = ["setuptools>=61.0"]
build-backend = "setuptools.build_meta"

[tool.setuptools.packages.find]
where = ["."]
include = ["quantum_reality_toolkit*"]
`,
"quantum_reality_toolkit/__init__.py": `from .quantum_solver import Schrodinger1D, InfiniteWell, HarmonicOscillator, SquareBarrier
from .sim_to_real import calibrate_units, add_noise, expectation_value
from .math_reality_mapper import Manifold, ObservableMapper
from .tunnelling import analytic_transmission, tunnelling_transmission, scattering_wavefunction
from .dynamics import gaussian_packet, propagate, dense_hamiltonian
from .qubit import normalize, pauli_rotation, bloch_vector, measurement_probabilities, sample_measurement
from .sensor_analysis import sensor_response, welch_psd
from .export_utils import build_catalog, export_project
`,
"requirements.txt": `numpy>=1.23
scipy>=1.9
matplotlib>=3.6
pydantic>=2.0
pandas>=2.0
pytest>=7.0
`,
"quantum_reality_toolkit/quantum_solver/__init__.py": `"""Quantum-solver sub-package."""
from .schrodinger_1d import Schrodinger1D
from .potentials import InfiniteWell, HarmonicOscillator, SquareBarrier
`,
"quantum_reality_toolkit/quantum_solver/schrodinger_1d.py": `"""Finite-difference solver for the 1-D time-independent Schrödinger equation.

Hamiltonian (natural units hbar = 1, m = 1) on a uniform grid:
    H_ij = -1/2 d^2/dx^2 + V(x_i) delta_ij
kinetic term via second-order central difference.
"""
from __future__ import annotations
import numpy as np
from scipy.linalg import eigh_tridiagonal
from typing import Tuple
from .potentials import Potential
from .utils import normalize


class Schrodinger1D:
    """Solve -1/2 psi'' + V(x) psi = E psi with Dirichlet boundaries."""

    def __init__(self, potential: Potential, x_min: float = -10.0,
                 x_max: float = 10.0, n_grid: int = 1000) -> None:
        if n_grid < 3 or x_max <= x_min:
            raise ValueError("Use n_grid >= 3 and x_max > x_min.")
        self.potential = potential
        self.x = np.linspace(x_min, x_max, n_grid)
        self.dx = float(self.x[1] - self.x[0])

    def solve(self, n_states: int = 5) -> Tuple[np.ndarray, np.ndarray]:
        """Return lowest eigen-energies and normalised eigenfunctions."""
        if not 1 <= n_states <= len(self.x) - 2:
            raise ValueError("n_states must fit within the interior grid.")
        interior_x = self.x[1:-1]
        diagonal = 1 / self.dx**2 + self.potential(interior_x)
        off_diagonal = np.full(len(interior_x) - 1, -0.5 / self.dx**2)
        energies, vecs = eigh_tridiagonal(
            diagonal, off_diagonal, select="i", select_range=(0, n_states - 1))
        wavefuncs = np.zeros((n_states, len(self.x)))
        for index in range(n_states):
            wavefuncs[index, 1:-1] = normalize(vecs[:, index], self.dx)
        return energies, wavefuncs
`,
"quantum_reality_toolkit/quantum_solver/potentials.py": `"""Common analytic potentials for 1-D quantum problems."""
from __future__ import annotations
import numpy as np
from typing import Callable

Potential = Callable[[np.ndarray], np.ndarray]


def InfiniteWell(L: float = 1.0) -> Potential:
    """Zero potential inside the well; use matching Dirichlet endpoints."""
    def V(x: np.ndarray) -> np.ndarray:
        return np.where(np.abs(x) <= L / 2, 0.0, np.inf)
    return V


def HarmonicOscillator(m: float = 1.0, omega: float = 1.0) -> Potential:
    """V(x) = 1/2 m omega^2 x^2"""
    def V(x: np.ndarray) -> np.ndarray:
        return 0.5 * m * omega**2 * x**2
    return V


def SquareBarrier(V0: float = 5.0, a: float = 0.5) -> Potential:
    """V(x) = V0 for |x| < a, else 0."""
    def V(x: np.ndarray) -> np.ndarray:
        return np.where(np.abs(x) < a, V0, 0.0)
    return V
`,
"quantum_reality_toolkit/quantum_solver/utils.py": `"""Utility functions shared by the quantum solver."""
import numpy as np


def normalize(psi: np.ndarray, dx: float) -> np.ndarray:
    """Normalise so that integral |psi|^2 dx = 1."""
    norm = np.sqrt(np.sum(np.abs(psi) ** 2) * dx)
    if norm == 0.0:
        raise ValueError("Zero norm encountered while normalising.")
    return psi / norm
`,
"quantum_reality_toolkit/sim_to_real/__init__.py": `"""Simulation-to-Reality conversion utilities."""
from .calibration import calibrate_units, apply_calibration
from .noise_model import add_noise, NoiseType
from .postprocess import expectation_value
`,
"quantum_reality_toolkit/sim_to_real/calibration.py": `"""Calibration: simulation units -> SI units.

CSV with columns sim_value, real_value. Linear least-squares fit
real = a * sim + b.
"""
from __future__ import annotations
import numpy as np
import pandas as pd
from typing import Tuple


def calibrate_units(csv_path: str) -> Tuple[float, float]:
    data = pd.read_csv(csv_path)
    if not {"sim_value", "real_value"}.issubset(data.columns):
        raise ValueError("CSV needs sim_value and real_value columns.")
    if len(data) < 2:
        raise ValueError("At least two calibration points are required.")
    sim = data["sim_value"].to_numpy(dtype=float)
    real = data["real_value"].to_numpy(dtype=float)
    A = np.vstack([sim, np.ones_like(sim)]).T
    a, b = np.linalg.lstsq(A, real, rcond=None)[0]
    return float(a), float(b)


def apply_calibration(value: float, a: float, b: float) -> float:
    return a * value + b
`,
"quantum_reality_toolkit/sim_to_real/noise_model.py": `"""Noise models that emulate realistic measurement imperfections."""
from __future__ import annotations
import numpy as np
from enum import Enum


class NoiseType(Enum):
    GAUSSIAN = "gaussian"
    POISSON = "poisson"
    UNIFORM = "uniform"


def add_noise(data: np.ndarray, noise_type: NoiseType = NoiseType.GAUSSIAN,
              rng=None, **kwargs) -> np.ndarray:
    """Return a noisy copy of data.

    Gaussian: sigma=...  Poisson: scale=... (shot-noise counts)
    Uniform:  low=..., high=...
    """
    data = np.asarray(data, dtype=float)
    rng = rng or np.random.default_rng()
    if isinstance(noise_type, str):
        noise_type = NoiseType(noise_type)
    if noise_type is NoiseType.GAUSSIAN:
        sigma = kwargs.get("sigma", 0.01)
        return data + rng.normal(0.0, sigma, size=data.shape)
    if noise_type is NoiseType.POISSON:
        scale = kwargs.get("scale", 100.0)
        counts = rng.poisson(np.clip(data, 0, None) * scale)
        return counts / scale
    if noise_type is NoiseType.UNIFORM:
        low, high = kwargs.get("low", -0.01), kwargs.get("high", 0.01)
        return data + rng.uniform(low, high, size=data.shape)
    raise ValueError(f"Unknown noise type: {noise_type}")
`,
"quantum_reality_toolkit/sim_to_real/postprocess.py": `"""Extract observables from (possibly noisy) probability densities."""
from __future__ import annotations
import numpy as np


def expectation_value(prob_density: np.ndarray, x: np.ndarray,
                      operator: str = "x") -> float:
    """<O> = integral O(x) P(x) dx / integral P(x) dx.

    operator: "x" position, "x2" x^2, "1" normalisation check.
    Momentum requires psi, not just |psi|^2 — see ObservableMapper.
    """
    p = np.clip(np.asarray(prob_density, dtype=float), 0, None)
    dx = x[1] - x[0]
    norm = np.sum(p) * dx
    if norm == 0:
        raise ValueError("Zero total probability.")
    if operator == "x":
        return float(np.sum(p * x) * dx / norm)
    if operator == "x2":
        return float(np.sum(p * x**2) * dx / norm)
    if operator == "1":
        return float(norm)
    raise ValueError(f"Unknown operator {operator!r}")
`,
"quantum_reality_toolkit/math_reality_mapper/__init__.py": `"""Mathematical-Reality mapper sub-package."""
from .manifold import Manifold
from .observable_mapper import ObservableMapper
from .symplectic_integrator import leapfrog_step, integrate_harmonic
`,
"quantum_reality_toolkit/math_reality_mapper/manifold.py": `"""A minimal differentiable manifold for state-space.

Provides chart (coordinates), transition (change of chart) and a
metric tensor, enough to express e.g. phase space (q, p) with the
flat metric, or a rescaled chart for SI units.
"""
from __future__ import annotations
import numpy as np
from typing import Callable, Optional


class Manifold:
    def __init__(self, dim: int = 2, chart: Optional[Callable] = None,
                 metric: Optional[Callable] = None):
        self.dim = dim
        self._chart = chart or (lambda u: np.asarray(u, dtype=float))
        self._metric = metric or (lambda u: np.eye(self.dim))

    def chart(self, u) -> np.ndarray:
        """Map abstract coordinates u to manifold coordinates."""
        return self._chart(u)

    def transition(self, u, new_chart: Callable) -> np.ndarray:
        """Re-express point u in a different chart."""
        return new_chart(self.chart(u))

    def metric(self, u) -> np.ndarray:
        """Metric tensor g_ij(u) at point u."""
        return self._metric(u)
`,
"quantum_reality_toolkit/math_reality_mapper/observable_mapper.py": `"""Map abstract operators to physical (SI) expectation values."""
from __future__ import annotations
import numpy as np


class ObservableMapper:
    """Expectation values on a uniform grid, optionally rescaled to SI.

    scale/offset come from calibrate_units():  real = a*sim + b.
    """

    def __init__(self, grid: np.ndarray, dx: float,
                 scale: float = 1.0, offset: float = 0.0, unit: str = "m"):
        self.x = np.asarray(grid, dtype=float)
        self.dx = dx
        self.scale, self.offset, self.unit = scale, offset, unit

    def _norm(self, density):
        p = np.clip(np.asarray(density, dtype=float), 0, None)
        return p, np.sum(p) * self.dx

    def map_expectation(self, density, operator: str = "x") -> float:
        p, norm = self._norm(density)
        if norm == 0:
            raise ValueError("Zero total probability.")
        if operator == "x":
            sim = np.sum(p * self.x) * self.dx / norm
            return float(self.scale * sim + self.offset)
        if operator == "x2":
            sim = np.sum(p * self.x**2) * self.dx / norm
            mean_x = np.sum(p * self.x) * self.dx / norm
            return float(self.scale**2 * sim + 2 * self.scale * self.offset * mean_x + self.offset**2)
        raise ValueError(f"Unknown operator {operator!r}")

    def momentum_expectation(self, psi: np.ndarray) -> float:
        """<p> = integral psi* (-i dpsi/dx) dx  (hbar = 1)."""
        psi = np.asarray(psi, dtype=complex)
        dpsi = np.gradient(psi, self.dx)
        val = np.sum(np.conj(psi) * (-1j * dpsi)) * self.dx
        return float(val.real)
`,
"quantum_reality_toolkit/math_reality_mapper/symplectic_integrator.py": `"""Symplectic (leapfrog / velocity-Verlet) integrator for Hamiltonian dynamics.

Symplectic methods conserve energy (no secular drift) and phase-space
volume, unlike explicit Euler.
"""
from __future__ import annotations
import numpy as np
from typing import Callable, Tuple


def leapfrog_step(q, p, dt: float, grad_V: Callable) -> Tuple[np.ndarray, np.ndarray]:
    """One velocity-Verlet step: p half, q full, p half."""
    p_half = p - 0.5 * dt * grad_V(q)
    q_new = q + dt * p_half
    p_new = p_half - 0.5 * dt * grad_V(q_new)
    return q_new, p_new


def integrate_harmonic(q0: float = 1.5, p0: float = 0.0, dt: float = 0.05,
                       steps: int = 1000, omega: float = 1.0):
    """Harmonic oscillator V = 1/2 omega^2 q^2, grad_V = omega^2 q."""
    q, p = float(q0), float(p0)
    traj = [(q, p)]
    for _ in range(steps):
        q, p = leapfrog_step(q, p, dt, lambda qq: omega**2 * qq)
        traj.append((q, p))
    return np.array(traj)
`,
"tests/test_quantum_solver.py": `import numpy as np
import pytest
from quantum_reality_toolkit.quantum_solver import (
    InfiniteWell, HarmonicOscillator, Schrodinger1D)


def test_infinite_well_ground_state():
    L = 1.0
    solver = Schrodinger1D(InfiniteWell(L=L), x_min=-L/2, x_max=L/2, n_grid=500)
    energies, wavefuncs = solver.solve(n_states=3)
    analytic = np.array([n**2 * np.pi**2 / (2 * L**2) for n in (1, 2, 3)])
    np.testing.assert_allclose(energies, analytic, rtol=0.002)


def test_wavefunctions_normalised():
    solver = Schrodinger1D(HarmonicOscillator(omega=1.0), n_grid=400)
    _, wavefuncs = solver.solve(n_states=2)
    for psi in wavefuncs:
        assert np.sum(np.abs(psi)**2) * solver.dx == pytest.approx(1.0, abs=1e-6)


def test_harmonic_energies():
    solver = Schrodinger1D(HarmonicOscillator(omega=2.0), n_grid=400)
    energies, _ = solver.solve(n_states=3)
    np.testing.assert_allclose(energies, [1.0, 3.0, 5.0], rtol=0.02)
`,
"tests/test_sim_to_real.py": `import numpy as np
import pytest
from quantum_reality_toolkit.sim_to_real import calibrate_units, add_noise, NoiseType


def test_calibration_recovers_scale(tmp_path):
    csv = tmp_path / "cal.csv"
    sim = np.array([0.0, 1.0, 2.0, 3.0])
    real = 1e-9 * sim + 0.0          # 1 sim unit = 1 nm
    rows = chr(10).join(str(s) + "," + str(r) for s, r in zip(sim, real))
    csv.write_text("sim_value,real_value" + chr(10) + rows)
    a, b = calibrate_units(str(csv))
    assert a == pytest.approx(1e-9, rel=1e-9)
    assert b == pytest.approx(0.0, abs=1e-15)


def test_gaussian_noise_variance():
    clean = np.zeros(200_000)
    noisy = add_noise(clean, noise_type=NoiseType.GAUSSIAN, sigma=0.05,
                      rng=np.random.default_rng(0))
    assert np.std(noisy) == pytest.approx(0.05, rel=0.05)
`,
"tests/test_math_reality_mapper.py": `import numpy as np
import pytest
from quantum_reality_toolkit.math_reality_mapper import (
    Manifold, ObservableMapper, integrate_harmonic)


def test_mapper_position():
    x = np.linspace(-1, 1, 401)
    dx = x[1] - x[0]
    density = np.exp(-x**2 / 0.02)   # centred at 0
    mapper = ObservableMapper(grid=x, dx=dx, scale=1e-9)
    assert mapper.map_expectation(density, "x") == pytest.approx(0.0, abs=1e-12)


def test_symplectic_conserves_energy():
    traj = integrate_harmonic(dt=0.05, steps=2000)
    energy = 0.5 * (traj[:, 0]**2 + traj[:, 1]**2)
    assert energy[-1] == pytest.approx(energy[0], rel=0.01)
`,
};
