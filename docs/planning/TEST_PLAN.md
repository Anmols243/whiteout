# Whiteout test plan

**Status** · The development audit and Cedar feasibility probe have run locally. Release and hosted checks are planned.

| Stage | Acceptance evidence |
|---|---|
| Phase 1 | First 20 minutes check 2020–21 through 2022–23 availability and class support. On fallback require a dated [gate amendment](EVALUATION_GATE.md) committed before any model run, using chronological development splits in 2023–24 and 2024–25. Keep 2025–26 sealed. Verify exact pairs, both expanding folds, calibration, threshold ties, paired day intervals, coverage and onsets. |
| Phase 1 Cedar | Require genuine WASM Allow and Deny, permille boundaries, verified decimal handling and rejection of diagnostic errors even with Allow. Only incomplete statistical evidence or an incomplete minimal probe triggers the incomplete-evidence NO-GO. |
| Data | Verify station, thresholds, exact two-hour pairing, missing reports, rollover, corrections and exclusions. Test bounded visibility codes, discrete steps, forecast removal, future mutations and the 24 h embargo. Reconcile final counts only from the sealed evaluation. |
| Model | Keep train, calibration, validation and final winter disjoint. A future-row mutation leaves features and prediction unchanged. Compare all four baselines. Recount misses including positive abstentions, hourly coverage, bin support and intervals. Prove the final winter cannot run before freeze or twice. |
| Phase 5 browser | Under both GO and AMBIGUOUS, check permitted forecasts and abstentions. AMBIGUOUS suppresses detection-advantage claims. Test all six policies here. Verify frozen model scores against Python and policy decisions against the Node probe. Verify fail-closed handling, sealed reveal, real abstention and no future data used in inference. Check every named forbid, Allow with errors, stricter sandbox isolation, date gaps, random day reproducibility, worst misses and no forecast leakage on seek. |
| Package | Compare manifest digests against the build. Inspect contents for unapproved data, private paths, credentials and training artifacts. |
| Host | After publishing approval, run the actual URL signed out. Check WASM and relative asset loading, commit and reveal the correct target, compare metrics, and mask a required input to show refusal. Save the URL and evidence. |

A release requires passing checks for the frozen artifact, followed by approval for external publication. Keep actual Cedar decisions and losses visible. Never change the validation decision based on test results. Verify README, write-up and 150–160 second playable rough cut on Saturday.
