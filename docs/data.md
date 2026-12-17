# Historical data and baseline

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
