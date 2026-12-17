---
spike: 001
idea: whiteout-evaluation
name: whiteout-gate
type: standard
validates: "Check class support, evaluate the preregistered development folds and exercise genuine Cedar WASM."
verdict: PARTIAL
related: []
tags: [metar, calibration, cedar]
---

# Whiteout Phase 1 gate

Run on 18 December 2026 IST against approved gate commit `3e70ca59963430934ba46fb976044a99164ae429`. The gate result is **AMBIGUOUS**. Individual forecast and abstention views remain eligible under the planned Cedar checks. Withhold claims of better detection. [Approved evaluation gate](../../../docs/planning/EVALUATION_GATE.md)

## Research

The spike uses the IEM UTC METAR export, a strict parser for observed fields and an exact timestamp join. Use the registered logistic candidate, sigmoid calibration and persistence references with two expanding development folds. Native Cedar WASM in Node makes policy decisions directly. Diagnostic errors override an engine Allow in the probe. [Archive request](../../../docs/data.md) · [Cedar WASM Node binding](https://github.com/cedar-policy/cedar/tree/main/cedar-wasm) · [scikit-learn calibration](https://scikit-learn.org/stable/modules/calibration.html)

## Reproduce

From the repository root, place the five development snapshots at `local/raw/vidp-2020.csv` through `local/raw/vidp-2024.csv`, using December 1 to February 1 UTC for each start year. The input hashes, file timestamps, class counts and exclusions go in `local/evidence/phase-1.json`. Reproduction uses installed Python 3.12.10 in place of the planned 3.11 for this isolated spike.

```powershell
npm.cmd install --prefix local/cedar --no-audit --no-fund --save-exact @cedar-policy/cedar-wasm@4.16.0
node --test .planning/spikes/001-whiteout-gate/cedar.test.cjs
uv run --no-project --python 3.12 --with pytest --with scikit-learn==1.8.0 --with numpy==2.4.2 pytest -q .planning/spikes/001-whiteout-gate
uv run --no-project --python 3.12 --with pytest --with scikit-learn==1.8.0 --with numpy==2.4.2 python .planning/spikes/001-whiteout-gate/probe.py --focused-hours 27
```

The last argument records an estimate of 27 focused hours after the gate from the approved plan. Actual availability is unverified. The probe checks both folds, actual WASM output and the availability estimate against the gate.

## Investigation trail

- Checked 2020–21 through 2022–23 first. Their positive/negative exact pairs were 135/1,210, 60/1,378 and 156/1,269. The older partitions passed and the fallback stayed dormant.
- Watched archive, policy, statistics and accounting tests fail against missing behavior before adding the implementations. Tested missing history, altered future observations, visibility bounds, missing targets, duplicate conflicts, metric denominators and over-budget decisions.
- Cedar 4.16.0 allowed q=0 and q=1000, denied q=−1 and q=1001, and compared typed decimal values across the 0.5000 boundary. A fractional JSON value was rejected. A broken policy produced an engine Allow with one diagnostic error. The probe withheld the result.
- Evaluated 2023–24 and 2024–25 using their previously selected cutoffs, with no post-evaluation rematching. The development loader rejects 2025–26 before opening a file. No final-winter observations or models were used in this run. Prior exploration is disclosed in the data notes.

## Results

| Scoring winter | Pre-policy score coverage | False-alert hours, candidate / persistence | Onset hits / evaluable onsets | Onset precision |
|---|---:|---:|---:|---:|
| 2023–24 | 1,348 / 1,424 (94.66%) | 42 / 52 | 8 / 27 | 8 / 36 |
| 2024–25 | 1,409 / 1,456 (96.77%) | 41 / 40 | 13 / 22 | 13 / 43 |

The first fold fell below the 95% score coverage floor. The second exceeded the false-alert budget by one hour despite meeting its tuning budget. Both conditions prevent GO. Both paired day-block intervals were above zero in the development run. The pooled recall difference was +8.3 percentage points with a 95% interval of +3.4 to +13.6 points. Pooled Brier skill against calibrated persistence was 0.426 with a 95% interval of 0.362 to 0.485. All 2,000 draws were defined for both quantities. These development estimates do not change the gate verdict.

The private receipt holds comparator metrics, hourly coverage, paired scored-row counts, reliability bins and intervals, archive hashes and source hashes. The spike verified minimal WASM only. Full authorisation and browser parity remain Phase 5 work.
