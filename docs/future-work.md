# Future work · Does a log scale help Whiteout forecast low visibility?

**20 December 2026 · Keep frozen v1.** In two development winters, v2 picked up one additional low-visibility hour out of 351 and no additional onsets. Its pooled probability error was slightly higher. The direction of the Brier change reversed between winters, and the second winter exceeded the false-alert budget. There is no convincing improvement.

This is exploratory research. The [v1 release](planning/FROZEN_CANDIDATE.md), live ledger, demo and [final scorecard](../reports/scorecard.md) are unchanged. The original gate stays **AMBIGUOUS**. The published 35.26% Brier skill (95% interval 18.90% to 46.48%) compares v1 with calibrated persistence on a different population. None of the development losses below can be compared directly with that percentage.

## What changed

A 200 m change near the 500 m boundary may matter more than the same change in clear conditions. The experiment changed one input before standardisation, replacing current visibility with `math.log1p(visibility_m / 500)`. This compresses high readings and keeps zero finite. The 500 comes from the existing event definition. The one-hour and three-hour changes stay in metres. No other feature, estimator or search was added.

The question and decision rule were written locally before fitting v2, after v1 results were known. This development comparison has no independent preregistration. No observations or predictions from the 2025–26 holdout or current live season entered the experiment. There was no second holdout score.

## Development results

Here, **v1** means the original recipe as fitted separately for each development fold. The deployed model was fitted later. The target was reported VIDP visibility strictly below 500 m exactly two hours after issue. Brackets give 95% paired UTC-day bootstrap intervals. Differences are v2 minus v1, calculated before rounding. Lower Brier loss is better. Rate differences use percentage points (pp).

### Both winters pooled

| Measure | v1 | v2 | Difference |
|---|---|---|---|
| Brier loss | 0.033000 [0.025411, 0.040917] | 0.033204 [0.025501, 0.041470] | +0.000205 [−0.000805, 0.001235] |
| Recall | 285/351 · 81.20% [77.08, 85.09] | 286/351 · 81.48% [77.46, 85.11] | +0.28 pp [−1.31, 1.63] |
| False-alert hours | 83 [56, 113] | 81 [56, 109] | −2 [−9, 5] |
| Onset recall | 21/49 · 42.86% [30.77, 55.36] | 21/49 · 42.86% [30.77, 55.36] | 0.00 pp [0.00, 0.00] |
| Onset precision | 21/79 · 26.58% [17.74, 38.71] | 21/74 · 28.38% [19.42, 40.48] | +1.80 pp [0.00, 3.66] |
| Decision coverage | 2670/2880 · 92.71% [90.85, 94.46] | 2675/2880 · 92.88% [91.02, 94.63] | +0.17 pp [−0.14, 0.49] |

The paired intervals for Brier loss, recall and false-alert hours all span zero. In 2024–25 v2 recorded 43 false-alert hours against 41 for v1 and 40 for persistence. Pooling the two winters hides that overrun.

The onset precision change came from five fewer alerts in the onset subset, all in the first fold. Both models caught the same onsets. The zero-width paired interval describes those observed days only. It does not establish equal future performance.

### Winter 2023–24

| Measure | v1 | v2 | Difference |
|---|---|---|---|
| Brier loss | 0.041397 [0.029215, 0.054669] | 0.040915 [0.028603, 0.054808] | −0.000482 [−0.002251, 0.001340] |
| Recall | 174/221 · 78.73% [73.25, 83.76] | 176/221 · 79.64% [74.31, 84.16] | +0.90 pp [−1.39, 2.83] |
| False-alert hours | 42 [24, 64] | 38 [21, 57] | −4 [−9, 0] |
| Onset recall | 8/27 · 29.63% [14.29, 47.37] | 8/27 · 29.63% [14.29, 47.37] | 0.00 pp [0.00, 0.00] |
| Onset precision | 8/36 · 22.22% [9.99, 44.44] | 8/31 · 25.81% [11.54, 50.00] | +3.58 pp [1.25, 7.50] |
| Decision coverage | 1336/1424 · 93.82% [91.26, 96.06] | 1337/1424 · 93.89% [91.43, 96.00] | +0.07 pp [−0.42, 0.63] |

### Winter 2024–25

| Measure | v1 | v2 | Difference |
|---|---|---|---|
| Brier loss | 0.024966 [0.016985, 0.034015] | 0.025827 [0.017382, 0.035681] | +0.000861 [−0.000148, 0.001970] |
| Recall | 111/130 · 85.38% [78.82, 91.38] | 110/130 · 84.62% [77.78, 90.48] | −0.77 pp [−2.91, 0.00] |
| False-alert hours | 41 [23, 60] | 43 [25, 63] | +2 [−2, 8] |
| Onset recall | 13/22 · 59.09% [41.18, 76.92] | 13/22 · 59.09% [41.18, 76.92] | 0.00 pp [0.00, 0.00] |
| Onset precision | 13/43 · 30.23% [19.99, 45.84] | 13/43 · 30.23% [20.00, 45.01] | 0.00 pp [−2.61, 2.19] |
| Decision coverage | 1334/1456 · 91.62% [88.73, 94.20] | 1338/1456 · 91.90% [88.94, 94.45] | +0.27 pp [−0.07, 0.69] |

## Calibration

The middle bin shows why the pooled loss deserves a closer look. For v2 the average forecast in that bin was 17.08%, while 42 of 171 readings (24.56%) were below 500 m. In the highest bin both models underestimated the observed frequency. The models can put different hours in each bin, so these are descriptive checks.

Each forecast or observed rate is a percentage with its 95% interval. Bins use rounded permille, while means use unrounded probabilities. Counts show events over finite scores in the bin.

| Winter | Model | Bin (‰) | Events / n | Mean forecast | Observed |
|---|---|---|---|---|---|
| 2023–24 | v1 | 0–99 | 12/1035 | 0.72% [0.58, 0.87] | 1.16% [0.39, 2.10] |
| 2023–24 | v1 | 100–299 | 30/118 | 18.12% [16.76, 19.40] | 25.42% [15.38, 37.72] |
| 2023–24 | v1 | 300–1,000 | 169/195 | 70.78% [65.30, 75.48] | 86.67% [78.32, 93.18] |
| 2023–24 | v2 | 0–99 | 14/1053 | 0.85% [0.69, 1.01] | 1.33% [0.56, 2.25] |
| 2023–24 | v2 | 100–299 | 27/101 | 16.96% [15.77, 18.11] | 26.73% [15.60, 40.18] |
| 2023–24 | v2 | 300–1,000 | 170/194 | 72.89% [67.46, 77.57] | 87.63% [80.45, 93.33] |
| 2024–25 | v1 | 0–99 | 4/1179 | 0.71% [0.54, 0.90] | 0.34% [0.08, 0.71] |
| 2024–25 | v1 | 100–299 | 9/72 | 17.00% [15.76, 18.22] | 12.50% [4.16, 22.95] |
| 2024–25 | v1 | 300–1,000 | 114/158 | 70.22% [64.09, 75.88] | 72.15% [60.71, 82.83] |
| 2024–25 | v2 | 0–99 | 4/1188 | 0.88% [0.69, 1.09] | 0.34% [0.08, 0.70] |
| 2024–25 | v2 | 100–299 | 15/70 | 17.26% [16.08, 18.51] | 21.43% [10.71, 34.38] |
| 2024–25 | v2 | 300–1,000 | 108/151 | 71.13% [64.49, 76.98] | 71.52% [59.75, 81.85] |
| Pooled | v1 | 0–99 | 16/2214 | 0.71% [0.60, 0.83] | 0.72% [0.34, 1.19] |
| Pooled | v1 | 100–299 | 39/190 | 17.69% [16.77, 18.60] | 20.53% [13.55, 28.41] |
| Pooled | v1 | 300–1,000 | 283/353 | 70.53% [66.46, 74.24] | 80.17% [72.78, 86.31] |
| Pooled | v2 | 0–99 | 18/2241 | 0.86% [0.73, 1.00] | 0.80% [0.40, 1.28] |
| Pooled | v2 | 100–299 | 42/171 | 17.08% [16.28, 17.90] | 24.56% [16.20, 33.60] |
| Pooled | v2 | 300–1,000 | 278/345 | 72.12% [67.95, 75.83] | 80.58% [74.03, 86.41] |

## How to reproduce the comparison

Use the [source at 9077d78](https://github.com/Anmols243/whiteout/tree/9077d78c5a008325e0bc611535b1c91f9f8e7794) with its locked Python dependencies. Use only the five [development snapshots](data.md#reproduce-the-development-audit) listed below. The public repository excludes private archives and row ledgers. Exact replication requires matching snapshot bytes. If a download has changed, record a new analysis separately.

1. Follow the [existing development audit](../whiteout/audit.py) and [feature builder](../whiteout/features.py) for December and January UTC, grouped by the December year. Use exact time pairs within each winter. Keep missing histories in the denominator. Use t+1 only for retrospective onset scoring, never as a feature.
2. Use the original [expanding folds](../whiteout/evaluate.py). The comparison used the saved v1 development ledger, checked both receipt hashes and aligned every issue, target, label, onset flag and persistence flag with the rebuilt rows. To reconstruct v1 without the private ledger, run the unchanged `_score_fold` with the partitions below and take its candidate predictions. Using the deployed fit or its 349‰ cutoff would leak later information into these folds.
3. For v2, on a copy of each row with complete history, replace `features` with `(math.log1p(features[0] / 500), *features[1:])` in all four partitions. Leave missing histories as missing. Keep the raw current reading for persistence and truth. Run `fit_logistic` on fit and calibration only. Retain fit-only weather medians, scaling, L2 logistic regression with C=1, the separate sigmoid, and the original fit-range checks. The log transform is monotone, so it preserves current-visibility range membership.
4. Apply `choose_cutoff` separately on each method’s tuning winter with the hard-persistence false-alert budget. Use the [registered support, ties and abstention rules](planning/EVALUATION_GATE.md#one-operating-point-per-method). Freeze before scoring. Apply `actions` without readjusting on the scoring winter. Decision coverage counts non-abstaining rows before any model-level veto. V2 was never run as a Cedar-authorised service.
5. Pool counts before division. Brier loss uses identical finite, pre-abstention rows, including finite scores later withheld. Each model scored 1,348/1,424 hours in the first fold and 1,409/1,456 in the second, or 2,757/2,880 pooled. All eligible hours count for alerts and recall, including withheld positives as misses. For onset, restrict to a valid t+1 reading of at least 500 m. Count hits over crossings for recall and hits over alerts in that subset for precision.
6. Follow the [scorecard interval method](../whiteout/scorecard.py). For each table initialise NumPy PCG64 with seed 20261218. Draw 2,000 samples of 62 UTC issue days with replacement per winter, in chronological winter order. Use the same draws for both methods. For pooled estimates sum each draw’s counts and losses across winters before forming ratios. Difference paired estimates within draws, then take the 2.5th and 97.5th percentiles. Suppress intervals below 1,900 defined draws. All reported intervals had 2,000 defined draws. Per-fold intervals were cross-checked against the existing scorer. Midnight can split episodes. Intervals condition on these fitted models and winters.

| Score winter | Fit winters (start years) | Sigmoid winter | Tune winter | Embargo gaps in hours | Cutoffs v1 / v2 (‰) | Tuning false alerts v1 / v2 / budget | Scoring false alerts v1 / v2 / persistence |
|---|---|---|---|---|---|---|---|
| 2023–24 | 2020 | 2021–22 | 2022–23 | 7,270 / 7,270 / 7,270 | 241 / 207 | 47 / 46 / 47 | 42 / 38 / 52 |
| 2024–25 | 2020 and 2021 | 2022–23 | 2023–24 | 7,270 / 7,270 / 7,294 | 316 / 285 | 52 / 48 / 52 | 41 / 43 / 40 |

Gaps run from the preceding partition’s last label to the next partition’s earliest input including the three-hour lookback. Each exceeds the required 24 hours. The local decision rule required pooled intervals wholly favouring v2 on both Brier and recall, no fold worse on Brier, no fold above either v1 or persistence on false alerts, and no loss of onset recall or decision coverage. Multiple conditions failed. This leaves v2 as a research result only.

<details>
<summary>Input receipts · SHA-256</summary>

| Source | Digest |
|---|---|
| VIDP 2020–21 | `f067d79a121375e045b7f16eaf7de8b5c20a2a7af30d56304b2888eab7a0bbb3` |
| VIDP 2021–22 | `e8b83d1997c7074f413e53e2c52fbb8db65bf26bcb6e3a104ed13d215e36b1e0` |
| VIDP 2022–23 | `f7bfade11a6e705c9f92000425f84295dd467541649efe411ee8c4dae2066cea` |
| VIDP 2023–24 | `e5dc6da356c5c86fb5fe0f29aeb269d77428667b520ef91bd246ea949d2746a9` |
| VIDP 2024–25 | `4ad24f64ff7b0a925a4d6a870f4574c70ec67a724f63cccc942c75d45aba72b7` |
| Phase 1 receipt | `d9bc5faa71620d94db033eaa88da637a2f8f20823527d1f0fdf55424f946ace0` |
| Development audit | `d1479c91e8f50ab6724cd75a276483fc2dd47f3599f3587847616993a97ec01e` |

</details>

## Preregistration for the next untouched winter

This section fixes a prospective comparison as of this document’s first Git commit. The 2026–27 season is already underway and its live results have been seen. The next **full untouched** window is 1 December 2027 00:00 UTC through 1 February 2028 00:00 UTC, end exclusive. The existing development reader rejects future dates. A separate date-bounded reader must reproduce its parsing on the five development snapshots before the freeze. No future data availability or result is assumed.

- **Before the window opens**, record an immutable manifest of this protocol, code, input hashes, environment, model coefficients, preprocessing, calibration, bounds, support, cutoffs and policy versions. Compare the exact [frozen v1 artifact](planning/FROZEN_CANDIDATE.md#freeze-hashes) at 349‰ against one offline log-visibility candidate. Fit v2 once on winters starting in 2020, 2021 and 2022, calibrate on 2023–24 and select its cutoff and support on 2024–25 with the same rules above. Enforce the 24 h embargo. Exclude both 2025–26 and 2026–27 completely. Do not fit a replacement if a freeze or integrity check fails.
- **On 8 February 2028 UTC**, take the first successful complete IEM VIDP download for the registered window using the same [query parameters](../whiteout/audit.py) and [observation rules](../whiteout/archive.py) with the new date range. Record the retrieval time and file digest before parsing. If collection fails that day, report the evaluation as unavailable. Score both frozen methods once on the same exact pairs. Preserve immutable predictions for recounts. No peeking, interim comparisons, substitute winters, rematching or retuning. Disclose missing reports, corrections, unavailable inputs and deviations. A changed protocol requires a separately dated registration before seeing outcomes. Treat any comparison after unplanned access as exploratory.
- **Primary endpoint** is paired Brier loss difference, v2 minus v1. Report full recall, false-alert hours against v1 and hard persistence, onset recall and precision, all three calibration bins, abstentions and coverage overall and by IST hour. Use the same paired UTC-day method and draw minimum above, sampling the actual number of eligible issue days. Count withheld positives as misses.
- **Decision rule** requires at least 20 usable examples per class, five evaluable onsets, at least 95% finite-score coverage per model, identical scoring masks and defined primary and recall intervals. Missing support makes the result inconclusive. A failed integrity check invalidates the run. To warrant a separate review, the upper 95% bound for Brier difference must be below zero, the lower bound for recall difference above zero, false-alert hours no higher than either reference, and onset recall and decision coverage no lower than v1. Otherwise retain v1 and publish the outcome, including any loss. No result authorises deployment.

This is an experimental visibility study at one airport. It provides no operational, travel or aviation-safety guidance.
