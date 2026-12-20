# RFC 001 · Hosted historical replay

This RFC records the GitHub Pages replay design. The current deployment is documented in the [Whiteout architecture diagram](whiteout-deployed.html) and [deployment runbook](../ops/RUNBOOK.md#aws-deployment-on-2026-12-20).

```mermaid
flowchart LR
    A[Local VIDP archive] --> B[Chronological fit and calibration]
    A --> E[Exact two-hour evaluator]
    B --> E
    B --> M[Reviewed portable model]
    E --> V[Validation record and evaluation summary]
    M --> H[Static release bundle]
    V --> H
    H --> W[Browser replay via GitHub Pages]
    W --> C[Cedar WASM]
    C --> S[Seal forecast or refusal]
    S --> T[Reveal archived target]
```

Python prepares issue-time features and trains and calibrates the candidate locally. The evaluator keeps target readings separate and compares exact timestamps with persistence. Freeze the browser model, policy, feature order and threshold before final-winter evaluation. Export numeric parameters and a finite-output sigmoid calibrator, with Python to browser parity checked before release.

The host serves static files. The browser loads the model, policy and WASM, applies **ReleaseModel** against the frozen validation record, and applies **ShowForecast** against the exact issue-time context. Show determining policy IDs and errors. A failed load, mismatch, Deny or diagnostic error produces a withheld state. Render an individual forecast only after both actions permit it without errors. GO and AMBIGUOUS follow the same replay policy. AMBIGUOUS suppresses detection-advantage claims. A recorded decision allows the replay to reveal the exact two-hour target. Keep outcome data outside the inference path. Public assets are inspectable.

[Evaluation protocol](../planning/EVALUATION_GATE.md) governs two expanding development folds, the false-alert constraint, the calibration transform and one frozen test ledger. The browser uses JSON coefficients and integer permille at the Cedar boundary. Phase 1 probes genuine WASM decisions, permille and decimal handling, and diagnostic-error rejection. Phase 5 enforces all six named forbids covering stale or missing observations, insufficient bin support, feature range, version mismatch and the uncertainty band. A separate sandbox can add a stricter forbid and re-evaluate the same context. It cannot override the frozen gate or change scored results. Seeking resets the seal.

The release candidate packages selected historical scenes, the portable model, aggregate results, policy and the Cedar browser runtime. The browser uses saved holdout scores and calls Cedar when a visitor commits a decision. Development replay demonstrates client-side inference on earlier data. Asset references are relative for repository subpaths. Raw reports, training files and full-winter scrubbing stay local. [Release asset register](../ops/RELEASE_ASSETS.md)

The [earlier Archify export](whiteout.html) is retained as a historical diagram of the original local viewer design. This RFC defines the browser and hosting changes. [Hosting procedure](../ops/RUNBOOK.md)
