# RFC 001 · Hosted historical replay

**Status** · Planned

```mermaid
flowchart LR
    A[Local VIDP archive] --> B[Chronological fit and calibration]
    A --> E[Exact two-hour evaluator]
    B --> E
    B --> M[Reviewed portable model]
    E --> V[Validation record and evaluation summary]
    M --> H[Static release bundle]
    V --> H
    H --> W[Browser replay via Amplify or Pages]
    W --> C[Cedar WASM]
    C --> S[Seal forecast or refusal]
    S --> T[Reveal archived target]
```

Python prepares issue-time features and trains and calibrates the candidate locally. The evaluator keeps target readings separate and compares exact timestamps with persistence. Freeze the browser model, policy, feature order and threshold before final-winter evaluation. Export numeric parameters and a finite-output sigmoid calibrator, with Python to browser parity checked before release.

The host serves static files. The browser loads the model, policy and WASM, applies **ReleaseModel** against the frozen validation record, and applies **ShowForecast** against the exact issue-time context. Show determining policy IDs and errors. A failed load, mismatch, Deny or diagnostic error produces a withheld state. Render an individual forecast only after both actions permit it without errors. GO and AMBIGUOUS follow the same replay policy. AMBIGUOUS suppresses detection-advantage claims. A recorded decision allows the replay to reveal the exact two-hour target. Keep outcome data outside the inference path. Public assets are inspectable.

[Evaluation protocol](../planning/EVALUATION_GATE.md) governs two expanding development folds, the false-alert constraint, the calibration transform and one frozen test ledger. The browser uses JSON coefficients and integer permille at the Cedar boundary. Phase 1 probes genuine WASM decisions, permille and decimal handling, and diagnostic-error rejection. Phase 5 enforces all six named forbids covering stale or missing observations, insufficient bin support, feature range, version mismatch and the uncertainty band. A separate sandbox can add a stricter forbid and re-evaluate the same context. It cannot override the frozen gate or change scored results. Seeking resets the seal.

The package contains rights-cleared scene assets, the portable model, aggregate results, policy, and the browser build. Raw observations and training files stay local. Asset references are relative for repository subpaths. A rejected model can appear in the aggregate evaluation while the operational-looking forecast stays withheld.

The [earlier Archify export](whiteout.html) is retained as a historical diagram of the original local viewer design. This RFC defines the browser and hosting changes. [Hosting procedure](../ops/RUNBOOK.md)
