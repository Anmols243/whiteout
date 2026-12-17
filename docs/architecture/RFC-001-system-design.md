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

The host serves static files. The browser loads the model, policy and WASM, applies **ReleaseModel** against the frozen validation record, and applies **ShowForecast** against the exact issue-time context. A failed load, mismatch, Deny or evaluation diagnostic produces a withheld state. A recorded decision allows the replay to reveal the exact two-hour target. Keep outcome data outside the inference path. Public assets are inspectable.

The package contains rights-cleared scene assets, the portable model, aggregate results, policy, and the browser build. Raw observations and training files stay local. Asset references are relative for repository subpaths. A rejected model can appear in the aggregate evaluation while the operational-looking forecast stays withheld.

The [earlier Archify export](whiteout.html) is retained as a historical diagram of the original local viewer design. This RFC defines the browser and hosting changes. [Hosting procedure](../ops/RUNBOOK.md)
