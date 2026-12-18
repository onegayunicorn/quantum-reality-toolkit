# Quantum Reality Toolkit

Published by **onegayunicorn · Ω-TJP-Ω1**.

A modular browser physics toolkit with quantum solvers, calibration, control labs, entanglement checks, counterfactual validation, tests, and reproducible exports.

## Run locally

Serve this folder over HTTP (ES modules do not run reliably from file://):

```sh
python3 -m http.server 8000
```

Open http://localhost:8000/index.html . Chart.js loads from jsDelivr; the toolkit provides a fallback when charts are unavailable.

## GitHub Pages

Publish the repository root from the `main` branch, or use the publishing page in the app. The main application entry point is `index.html`; launch it at https://onegayunicorn.github.io/quantum-reality-toolkit/index.html

No access token is included in this download. GitHub sync requires a user-supplied fine-grained token with Contents read/write permission.
