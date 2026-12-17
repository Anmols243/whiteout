# Whiteout frozen candidate

Frozen 18 December 2026 at 03:27:30 IST. This is a historical research replay of whether prevailing visibility at Delhi IGI (VIDP) is strictly below 500 m two hours after issue. Do not use it for operational, aviation safety or travel decisions. The accepted gate outcome is **AMBIGUOUS**. Individual replay forecasts and abstentions are in scope. Make no detection-advantage claims. [Approved gate](EVALUATION_GATE.md)

## Development evidence

| Partition | Winters | Exact pairs | Complete history |
|---|---|---:|---:|
| Fit and preprocessing | 2020–21 to 2022–23 | 4,208 | 3,999 |
| Sigmoid calibration | 2023–24 | 1,424 | 1,348 |
| Cutoff and support tuning | 2024–25 | 1,456 | 1,409 |

The embargo was 7,270 and 7,294 hours after accounting for feature lookback and label horizon. The 2025–26 holdout stayed sealed. The L2 logistic model used C=1 and seed 20261218. The export contains training-derived preprocessing, logistic coefficients and the separate sigmoid. AutoGluon was omitted as the optional benchmark.

At the selected cutoff of 349 permille, the tuning window recorded 40 false-alert hours against a persistence budget of 40. The Brier score was **0.02476** on 1,409 finite scores before abstention. Tuning-window calibration is descriptive and precedes the final test.

| Permille bin | Rows | Mean probability | Observed frequency |
|---|---:|---:|---:|
| 0–99 | 1,211 | 0.55% | 0.41% |
| 100–299 | 39 | 18.55% | 23.08% |
| 300–1,000 | 159 | 77.12% | 71.07% |

Edge 159 headless scored or withheld all 1,456 tuning issues. The largest Python–browser probability difference was **5.55 × 10⁻¹⁶**, with zero permille or alert/abstention mismatches. The browser test also rejected a malformed bundle and withheld invalid inputs.

## Freeze hashes

The portable artifact and complete receipt are stored locally in `local/models/whiteout-v1/`. Verify their exact file hashes before use. The receipt also records the source, snapshot, feature-order and individual split hashes. Use the frozen artifact for subsequent phases without refitting or retuning it.

| Item | SHA-256 |
|---|---|
| `model.json` | `05e337902a680631569562de59e910dc78021b1041ad3eb50a547c5a10c27b59` |
| `freeze.json` | `90b90f58f29a63848f5854367df0243ee2f2fdfc476e1e5175ab04c114c06040` |
| Preprocessing | `1d8fc0367f425a17c79b0726c9a1842ec65753c22d6587fc6ab8e5a1455a24f3` |
| Logistic coefficients | `e5103fecc9553be82907a5fb9f89f1b4c2a7b94b3b49cda795b860b1886ebc74` |
| Sigmoid | `bb5d0def11b739a1fdd34df5b93ab9d0076dd98f631193ba71575502c46869f7` |
| `whiteout-replay-policy-v1` parameters | `a56ea3ec79b75df52439a328ef4e5267d32dcf7fb51d7bcf5f01aaefa70db2f3` |
| Browser scorer, LF-normalised | `ceafbdb47fd9dda37ac24e90d70cb7926bf742c675f584848845f41d4428cba9` |

Model ID `7b59834e685828baf2c57fac6b64afdedb0a23de83fecbfc7338478465c81b6c`. Versions were Python 3.12.10, NumPy 2.4.2 and scikit-learn 1.8.0. The receipt binds the accepted Phase 2 commit and gate.

The policy parameters fix the 10-permille band around the cutoff, minimum bin support of 30, required hourly history and fitted input ranges. Full Cedar enforcement belongs to Phase 5. The replay may display a probability only after clean `ReleaseModel` and `ShowForecast` decisions.
