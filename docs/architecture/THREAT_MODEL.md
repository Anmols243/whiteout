# Threat model · Replay and release

## Phase 5 evidence

The [private replay](../planning/REPLAY.md) uses Cedar WASM. Tests cover the six named forbids, diagnostic errors alongside Allow, malformed replies, timeouts, version and digest failures, and a stricter sandbox. The browser reproduced the saved decisions in the [final winter](../../reports/scorecard.md). Saved replay packages omit the scorer. The evaluation lock prevents accidental repeats in this workspace. A local operator with file access can replace files or delete the lock.

All hosted files are inspectable. The release candidate contains selected issue facts, separate target readings and permitted scores. The private preview includes withheld scores and the complete replay. The release build excludes those files. [Release asset register](../ops/RELEASE_ASSETS.md)

## Controls by boundary

| Boundary | Failure | Planned control |
|---|---|---|
| Public archive to local parser | Malformed records, wrong station, conflicting hours | Validate station, parse supported observed fields and record exclusions. Keep exact UTC timestamps. |
| Training to evaluation | Look-ahead, label leakage or contaminated calibration | Time-separated partitions, frozen feature configuration, feature and score invariance after changing future rows. |
| Local export to static host | Raw data, secrets or local file paths become downloadable | Inspect the ZIP and history against the asset allowlist before authorised publication. Verify rights for released scene evidence. |
| Browser to Cedar WASM | Policy error, Deny or stale artifact appears as a forecast | Validate contexts and compare immutable asset digests. Treat diagnostic errors and incomplete decisions as abstentions. |
| Policy editing | Weaker rule bypasses a denial or changes evaluation | Sandbox accepts only a tighter support floor. It adds a forbid and cannot authorise release. Keep authoritative policy and ledger immutable. |
| Replay to reveal | Future observations influence inference or display early | Isolate target data and require a matching recorded decision before rendering it. |

The planned static application has no login, private user data, write endpoints or service credentials. Browser policies enforce the experience of the published application. Visitors can inspect or modify assets in their own browser. Host-side rate limiting and account management are provided by the hosting service. Verify implemented controls using the [test plan](../planning/TEST_PLAN.md).
