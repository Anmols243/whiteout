# Historical data and baseline

## Reproduce the published 2025–26 evaluation

From a fresh clone with Node.js 20 or newer, npm, and `uv` with Python 3.12, run:

```powershell
npm ci --prefix live
uv run --locked --python 3.12 python tools/reproduce.py
```

The command downloads VIDP METARs directly from the Iowa Environmental Mesonet at Iowa State University for **1 December 2025 inclusive through 1 February 2026 exclusive**, in UTC. It stages the CSV in a temporary directory and prints an aggregate JSON scorecard to stdout. To reuse a privately retained copy of the same download, pass `--snapshot path/to/vidp-2025.csv`. IEM requests attribution and describes the archive as lightly quality-controlled. Its upstream feeds have separate provenance. Keep downloaded reports and per-issue results out of Git and hosting. [IEM usage terms](https://mesonet.agron.iastate.edu/disclaimer.php) · [Archive and data sources](https://mesonet.agron.iastate.edu/request/download.phtml?network=IN__ASOS)

The reproduction requires snapshot SHA-256 `64a9986c12664dd08f68ae7f4e4da00b000b342e6d5adefc677fa764920abd28`. If IEM revises the archive or the response differs for any reason, the command exits with a digest mismatch. A previous local copy is usable only if its bytes match. Whiteout keeps the original raw snapshot and per-issue ledger private.

The command uses the frozen parser to rebuild exact two-hour pairs and issue-time features. It scores those pairs with the published model and sigmoid, applies the fixed 349-permille cutoff, and runs the pinned Cedar WASM release policy. It uses the four fitted comparison methods exported from the original sealed protocol `8caa6c8b45c3bc9a24bb33e5e282d2c72ced882ae4c4f1f8c215b018d1f17f8e`. The export contains coefficients, rates, cutoffs and aggregate support counts. It contains no observation rows. The script verifies the model, policy, scorer, WASM, reference parameters and preregistered gate hashes and performs an independent scalar recount. [Frozen reference parameters](../reports/frozen-references.json) · [Frozen candidate](planning/FROZEN_CANDIDATE.md)

Expect `eligible: 1424`, `paired.n: 1333` and `released: 1304`. The displayed Brier skill against calibrated persistence is **35.26%** with a paired UTC day bootstrap interval of **18.90% to 46.48%**. The `AMBIGUOUS` gate is read from the verified development freeze. This runs the published frozen evaluation in isolation. The original development fitting, single-use holdout lock and private replay files are outside this workflow. [Published scorecard](../reports/scorecard.md) · [Preregistered gate](planning/EVALUATION_GATE.md)

## Retrieve the observations

1. Open the Iowa Environmental Mesonet airport archive and select station **VIDP** in the India network. [Station metadata](https://mesonet.agron.iastate.edu/sites/site.php?network=IN__ASOS&station=VIDP)
2. Download METAR reports in comma-separated format using UTC. Use **1 December** as the start and **1 February** of the following year as the end. Repeat for the 2023–24, 2024–25 and 2025–26 winter periods to reproduce the initial research scope. Change the start and end years in the example for each winter. [Download form](https://mesonet.agron.iastate.edu/request/download.phtml?network=IN__ASOS) · [2025–26 request](https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=VIDP&data=metar&year1=2025&month1=12&day1=1&year2=2026&month2=2&day2=1&tz=Etc%2FUTC&format=onlycomma&latlon=no&elev=no&missing=M&trace=T&direct=no&report_type=3)
3. Save the downloads in a local working directory. Record the URL, retrieval timestamp, file hash and raw report count for each winter. Redistribution rights for the raw files are unverified.

## Construct the baseline

The baseline uses IEM. Begin the [evaluation gate](planning/EVALUATION_GATE.md) with a 20-minute availability and class-support check of 2020–21 through 2022–23. If unavailable or unsupported, use chronological development splits within 2023–24 and 2024–25 and commit the dated fallback boundaries before any model run. Reserve 2025–26 acquisition and scoring for the frozen run. The earlier audit and selected event are exploratory.

- Use the observed **prevailing visibility** in metres. Treat runway visual range and embedded forecast groups as separate report elements.
- Remove TREND, TEMPO, BECMG and NOSIG sections. Keep reported steps without interpolation. Flag 0000 as below 50 m and 9999 as at least 10 km. Use 0 and 10,000 only as censored feature encodings, never exact observations. [METAR decoding](https://www.weather.gov.hk/en/aviat/decode_metar.htm)
- Use exact UTC hourly timestamps. Exclude off-hour records, invalid visibility and unresolved duplicate reports. Keep counts of all exclusions.
- For each valid issue observation at time `t`, match a valid observation from the same winter at exactly `t + 2h`. Skip absent target observations. Exactly 500 m is outside the positive class.
- Mark the target positive when the matched observation is below 500 m. Mark persistence positive when the issue observation is below 500 m. Compare the two flags for each matched pair.

## Reproduce the development audit

Download the five development winters starting in 2020 through 2024 to
`local/raw/vidp-YYYY.csv`. Use the accepted Phase 1 receipt at
`local/evidence/phase-1.json`. The audit compares snapshot hashes, exact-pair
counts and fold metrics against that receipt before writing the private ledger.

```powershell
uv run --locked --python 3.12 python -m whiteout audit --archive-dir local/raw
uv run --locked --python 3.12 pytest -q
```

The audit writes `local/audit/development.json` with source URLs, UTC windows,
snapshot timestamps, exclusions, embargo lengths and the aligned baseline ledger.
Both development folds reproduced the Phase 1 **AMBIGUOUS** result. Phase 5
used the frozen protocol once. The [final scorecard](../reports/scorecard.md#population-reconciliation)
accounts for the 50 correction-linked pairs excluded from the prior reference.

## Prior research reference

The earlier archive audit counted 4,453 raw reports across the three winters, including 494 reports below 500 m. After exact pairing, the 2025–26 persistence comparison contained the counts below.

| Outcome | Pairs |
|---|---:|
| True positive | 85 |
| False positive | 51 |
| True negative | 1,289 |
| False negative | 49 |
| **Total** | **1,474** |

Recall below 500 m was 85 / 134, or 63.4%. These figures are a prior reference. Document revisions or parser exclusions that change the counts. The archive has limited quality control, and historical corrections can affect what would have been available at an actual issue time. [IEM archive notes](https://mesonet.agron.iastate.edu/request/download.phtml?network=IN__ASOS)
