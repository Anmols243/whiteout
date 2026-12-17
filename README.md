# Whiteout

Whiteout is a planned, hosted forecasting instrument for Winter Hacks 2026 by Monolith builders. It uses archived Delhi IGI airport weather reports to estimate the probability that prevailing visibility will be below **500 metres exactly two hours after the issue time**.

An airport-bound traveller can revisit one question. Would I have left earlier that winter night? This is a historical experiment with no travel or flight advice. The replay is designed to record a forecast or abstention before revealing the observed outcome. The first replay starts at **23:30 IST on 28 December 2025**, when VIDP reported **600 m**. At **01:30 IST on 29 December**, the two-hour target was **250 m**.

## Project status

The 2025–26 holdout showed **35.26% Brier skill** against calibrated persistence on 1,333 paired probability scores (95% interval 18.90% to 46.48%). Brier skill measures the reduction in mean squared probability error. The detection gate remains **AMBIGUOUS**. [Final winter scorecard](reports/scorecard.md)

- [Project documentation index](docs/PROJECT_DOCUMENTATION_INDEX.md)
- [Current system design](docs/architecture/RFC-001-system-design.md)
- [Data and baseline reproduction notes](docs/data.md) · archive settings, pairing rules and prior counts.

## Build and preview

Run from a clean checkout of the Phase 6 release candidate with Python 3.12. The build uses the Python standard library and includes a pinned Cedar WASM runtime. It uses the committed scene extracts and saved model decisions.

```powershell
$preview = New-Item -ItemType Directory -Path ("local/preview-" + [guid]::NewGuid())
$zip = Join-Path $preview.FullName 'whiteout.zip'
python release/build.py $zip
if ($LASTEXITCODE) { throw 'Release build failed' }
python release/build.py $zip --verify
if ($LASTEXITCODE) { throw 'Release verification failed' }
python -m zipfile -e $zip (Join-Path $preview.FullName 'site')
if ($LASTEXITCODE) { throw 'Release extraction failed' }
python -m http.server 8040 --bind 127.0.0.1 --directory (Join-Path $preview.FullName 'site')
```

Open [the local preview](http://127.0.0.1:8040/). Start with the winter night, commit the forecast, and reveal the exact two-hour observation. Try the missing-history refusal, seeded day and worst issued miss. The replay uses four selected scenes. Full-winter scrubbing and the source archive stay in the private research workspace. [Release asset register](docs/ops/RELEASE_ASSETS.md)

Run the standalone ZIP and browser checks from the same checkout. The browser tests require an installed Chromium browser or Microsoft Edge.

```powershell
uv run --locked --python 3.12 --with playwright==1.66.0 pytest -q release/test_replay.py release/browser_replay.py
```

The research workspace can use `uv run --locked --python 3.12 python tools/recount.py` to compare a temporary recount with the saved replay. The replay guide documents the option for the Phase 6 Windows checkout. [Research replay and verification](docs/planning/REPLAY.md)

## AWS integration

Cedar WASM authorises model release against frozen validation evidence and checks each forecast in the browser before display. A denial, evaluator failure or missing required observation withholds the forecast in the interface. Visitors can inspect all hosted assets. AWS Amplify Hosting is the planned host, with GitHub Pages as the fallback. [Cedar](https://docs.cedarpolicy.com/auth/authorization.html) · [Amplify Hosting](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html)

## Evaluation

The alert reference is **persistence**. It predicts below 500 m at the target hour whenever the issue-hour visibility is already below 500 m. The paired recall difference was +1.59 percentage points (95% interval −13.34 to +13.68). Whiteout caught 10 of 22 evaluable onsets (95% recall interval 23.81% to 66.67%), with 10 correct among 40 onset-subset alerts (95% precision interval 12.49% to 41.67%). Seventeen withheld positives count as misses. [Final winter scorecard](reports/scorecard.md)

The evaluation fixed the cutoff on earlier winters. Full-cohort false-alert hours were 40 for Whiteout and 45 for persistence. On hours with a finite Whiteout score they were 40 and 37. The replay includes the December example selected during exploration and a recorded miss. [Evaluation protocol](docs/planning/EVALUATION_GATE.md)

OpenAI Codex assisted with archive research, implementation, tests and documentation.
