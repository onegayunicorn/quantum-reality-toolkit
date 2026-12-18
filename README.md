# Quantum Reality Toolkit

Published by **onegayunicorn · Ω-TJP-Ω1**.

A local-first reality-model workbench that separates computation, simulation, hypothesis, and evidence.

## What this is

The toolkit provides quantum solvers, calibration, control labs, entanglement checks, counterfactual validation, a shared evidence ledger, tests, and reproducible exports. A recorded result is explicitly typed: computation, simulation, hypothesis, or evidence. Hashes prove record integrity, not physical truth.

## Run locally

Serve this folder over HTTP (ES modules do not run reliably from file://):

```sh
python3 -m http.server 8000
```

Open http://localhost:8000/index.html . Chart.js loads from jsDelivr; the toolkit provides a fallback when charts are unavailable.

## GitHub Pages

Publish the repository root from the `main` branch, or use the publishing page in the app. The main application entry point is `index.html`; launch it at https://onegayunicorn.github.io/quantum-reality-toolkit/index.html

No access token is included in this download. GitHub sync requires a user-supplied fine-grained token with Contents read/write permission.

## Version

Frozen release: `v1.3.0`.
