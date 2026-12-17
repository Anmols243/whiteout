# Whiteout · Final winter scorecard

**Historical replay · No operational use.** The probability forecasts had **35.26% Brier skill** against calibrated persistence on 1,333 paired scores (95% interval 18.90% to 46.48%). The paired difference in full recall was 1.59 percentage points (95% interval −13.34 to +13.68). The [preregistered gate](../docs/planning/EVALUATION_GATE.md) remains **AMBIGUOUS**.

At Delhi IGI (VIDP), the target was reported prevailing visibility strictly below 500 m exactly two hours after an eligible issue. The [frozen model](../docs/planning/FROZEN_CANDIDATE.md) used a 349 permille cutoff and withheld scores within 10 permille inclusive. Neither the operating point nor the policy changed after opening the winter.

## Outcomes

| Measure | Estimate | Descriptive 95% interval |
|---|---:|---:|
| Whiteout false-alert hours | 40 | 22.0 to 61.0 |
| Persistence false-alert hours | 45 | 29.0 to 62.0 |
| Whiteout recall, 84/126 | 66.67% | 51.40% to 78.26% |
| Persistence recall, 82/126 | 65.08% | 53.84% to 73.29% |
| Whiteout precision, 84/124 | 67.74% | 53.01% to 79.01% |
| Onset recall, 10/22 | 45.45% | 23.81% to 66.67% |
| Onset precision, 10/40 | 25.00% | 12.49% to 41.67% |
| Finite scores, 1,333/1,424 | 93.61% | 90.84% to 95.92% |
| Forecasts released, 1,304/1,424 | 91.57% | 87.98% to 94.70% |
| Candidate Brier loss | 0.0312 | 0.0207 to 0.0432 |
| Calibrated persistence loss on the same scores | 0.0482 | 0.0317 to 0.0667 |
| Brier skill | 0.3526 | 0.1890 to 0.4648 |

Whiteout recorded 23 contiguous false-alert runs over 62 observed UTC days (0.645 false-alert hours per day). On the **1,333 paired finite scores**, 110 targets were low. Whiteout recorded 84 hits and 40 false-alert hours. Persistence recorded 70 hits and 37 false-alert hours. The full-cohort counts were 40 and 45 respectively. Pairing excludes 91 missing scores and changes the comparison.

Whiteout missed 42 positive targets, including 17 withheld positives counted once. Among 82 positive targets already below the threshold at issue, there were 65 hits and 13 abstentions. Among 44 positive targets at or above the threshold at issue, there were 19 hits and four abstentions. Onset analysis uses a valid intermediate reading of at least 500 m. The intermediate observation enters retrospective accounting only. Persistence caught 3 of 22 onsets with 3 correct alerts out of 25.

## Aligned comparisons

FN here counts issued non-alerts on positive targets. Full recall also counts every withheld positive as a miss. Negative abstentions earn no true negatives. Brier losses use each method’s finite pre-abstention scores.

| Method | TP | FP | TN | FN | Withheld positive | Withheld negative | Full recall | Onset recall | Onset precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Calibrated persistence | 82 | 45 | 1253 | 44 | 0 | 0 | 65.08% | 13.64% | 12.00% | 0.0516 |
| Whiteout before model veto | 84 | 40 | 1155 | 25 | 17 | 103 | 66.67% | 45.45% | 25.00% | 0.0312 |
| Hard persistence | 82 | 45 | 1253 | 44 | 0 | 0 | 65.08% | 13.64% | 12.00% | 0.0625 |
| Hour climatology | 0 | 0 | 1298 | 126 | 0 | 0 | 0.00% | 0.00% | unavailable | 0.0801 |
| Persistence + hour | 82 | 36 | 1262 | 44 | 0 | 0 | 65.08% | 13.64% | 15.79% | 0.0429 |
| Plain logistic | 80 | 41 | 1234 | 46 | 0 | 23 | 63.49% | 9.09% | 9.52% | 0.0420 |
| Whiteout displayed | 84 | 40 | 1155 | 25 | 17 | 103 | 66.67% | 45.45% | 25.00% | 0.0312 |

The calibration winter was 2023–24. The 2024–25 tuning winter fixed the comparator cutoffs at 750 permille for calibrated persistence, 357 for persistence plus hour and 476 for plain logistic. Hour climatology selected the no-alert option. Hard persistence always uses the current below-500 flag.

## Calibration

The 1,333 finite probabilities include 29 later withheld by the evidence rules. The 91 unscored cases include 16 low targets. Bins use rounded permille, while means and losses use unrounded probabilities.

| Permille | Events / n | Mean forecast | 95% interval for mean | Observed | 95% interval for observed |
|---|---:|---:|---:|---:|---:|
| 0–99 | 8/1128 | 0.42% | 0.30% to 0.53% | 0.71% | 0.18% to 1.42% |
| 100–299 | 14/69 | 18.39% | 16.95% to 19.91% | 20.29% | 8.47% to 32.43% |
| 300–1,000 | 88/136 | 67.90% | 60.95% to 73.36% | 64.71% | 51.03% to 75.50% |

All intervals used 2,000 defined paired UTC issue-day bootstrap draws, with replacement, PCG64 seed 20261218 and percentile limits 2.5 and 97.5. Each draw kept forecast, reference, labels and onset membership together. No refits or threshold selection occurred. The intervals describe this winter and these fixed models. Midnight can split episodes.

## Coverage by issue hour

Both percentages use all eligible pairs at that IST hour.

| IST | Eligible | Scored | Score coverage | Released | Release coverage |
|---|---:|---:|---:|---:|---:|
| 00:30 | 60 | 57 | 95.00% | 56 | 93.33% |
| 01:30 | 59 | 57 | 96.61% | 56 | 94.92% |
| 02:30 | 58 | 56 | 96.55% | 56 | 96.55% |
| 03:30 | 58 | 56 | 96.55% | 56 | 96.55% |
| 04:30 | 57 | 52 | 91.23% | 51 | 89.47% |
| 05:30 | 60 | 53 | 88.33% | 52 | 86.67% |
| 06:30 | 58 | 53 | 91.38% | 53 | 91.38% |
| 07:30 | 60 | 54 | 90.00% | 53 | 88.33% |
| 08:30 | 57 | 53 | 92.98% | 52 | 91.23% |
| 09:30 | 58 | 53 | 91.38% | 53 | 91.38% |
| 10:30 | 59 | 55 | 93.22% | 55 | 93.22% |
| 11:30 | 59 | 53 | 89.83% | 53 | 89.83% |
| 12:30 | 60 | 53 | 88.33% | 51 | 85.00% |
| 13:30 | 62 | 56 | 90.32% | 54 | 87.10% |
| 14:30 | 59 | 56 | 94.92% | 53 | 89.83% |
| 15:30 | 60 | 58 | 96.67% | 55 | 91.67% |
| 16:30 | 58 | 57 | 98.28% | 54 | 93.10% |
| 17:30 | 60 | 57 | 95.00% | 55 | 91.67% |
| 18:30 | 59 | 56 | 94.92% | 54 | 91.53% |
| 19:30 | 60 | 56 | 93.33% | 54 | 90.00% |
| 20:30 | 62 | 57 | 91.94% | 56 | 90.32% |
| 21:30 | 59 | 56 | 94.92% | 55 | 93.22% |
| 22:30 | 62 | 60 | 96.77% | 59 | 95.16% |
| 23:30 | 60 | 59 | 98.33% | 58 | 96.67% |

## Cedar decisions and replay

All 1,424 eligible issues received clean model release. The six production forbids were exercised in tests. In the recorded winter, `MissingObservation` withheld 91 forecasts, `OutOfRange` withheld 27 and `ProbabilityBand` withheld two. The other three forbids did not fire. Browser Cedar WASM reproduced every saved trace. A separate sandbox can add `SandboxSupport` while retaining the production rules.

On the previously selected 28 December 2025 night at 23:30 IST, visibility was 600 m. Cedar returned `RetrospectiveOnly`, `ValidatedRelease` and `EligibleIssue` without errors. The authorised forecast was 60.0% with 159 tuning observations in its bin. The intermediate value was 500 m. The exact target was 250 m at 01:30 IST on 29 December. The worst issued miss was 7 January 2026 at 22:30 IST. The forecast was below 0.1% and the two-hour observation was 100 m. These are selected examples. The seeded non-featured day was 19 January 2026 IST.

## Population reconciliation

[Source and query](../docs/data.md) · Iowa Environmental Mesonet VIDP METAR archive, December 2025 and January 2026 UTC. Earlier exploration covered 4,453 reports, including 494 below 500 m, and disclosed the December event and persistence counts before model evaluation. This was one new frozen model evaluation on a previously explored winter.

The snapshot contained 1,487 reports. Five were off the hour and 26 began with a correction marker before the station identifier, a format excluded by the frozen parser. There were no conflicting hours. Of 1,456 valid observations, 32 lacked an exact target, leaving 1,424 eligible pairs. Excluding correction-prefixed reports affects both issue and target times. The timing and content originally available for corrected reports are uncertain.

A separate timestamp and visibility audit identified exactly 50 additional pairs involving those corrections. The counts below reconcile the earlier reference. No candidate predictions were made on those additional pairs.

| Persistence population | Pairs | TP | FP | TN | FN |
|---|---:|---:|---:|---:|---:|
| Frozen cohort | 1,424 | 82 | 45 | 1,253 | 44 |
| Additional correction-linked pairs | 50 | 3 | 6 | 36 | 5 |
| Prior exploratory reference | 1,474 | 85 | 51 | 1,289 | 49 |

## Audit trail

Protocol commit `87d908385ff1546ba64379f14970a03fe2d73586` preceded the download. Validation finished at 04:40:48 IST on 18 December 2026, the snapshot arrived at 04:41:12 and the exclusive lock was claimed at 04:41:22. The independent recount matched the ledger. Raw observations and individual replay assets remain private.

| Record | SHA-256 |
|---|---|
| Model | `05e337902a680631569562de59e910dc78021b1041ad3eb50a547c5a10c27b59` |
| Cedar bundle, whiteout-replay-policy-v1 | `beee6348c5d7debae476d7972d7accbb6957872d6f268ff6920731eb2039f5e2` |
| Protocol | `8caa6c8b45c3bc9a24bb33e5e282d2c72ced882ae4c4f1f8c215b018d1f17f8e` |
| Snapshot | `64a9986c12664dd08f68ae7f4e4da00b000b342e6d5adefc677fa764920abd28` |
| Ledger | `a0a134fc225f33abb02e105c85579bc72fe96fb910931b9fa7fb7fcdfed88d01` |
| Private scorecard | `372e185a09bf86e42fb87599561e9f8f9a309f652f532e343ea8ba9b030e48a4` |
