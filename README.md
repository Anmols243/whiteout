# Whiteout

Whiteout is an experimental visibility forecast for airport-bound travellers, built by Monolith builders for Winter Hacks 2026. It uses Delhi IGI airport weather reports to estimate the probability that prevailing visibility will be below **500 metres exactly two hours after the issue time**. The latest entry shows the observation, target hour and release decision. When a forecast is withheld, the page identifies the last release without carrying its probability forward. [Open Whiteout on AWS Amplify Hosting](https://main.d4o47gojm9ds8.amplifyapp.com/)

Choose an archived hour to inspect the Cedar decision, or compare a historical forecast directly with the observed outcome. The featured collapse began at **23:30 IST on 28 December 2025**, when VIDP reported **600 m**. At **01:30 IST on 29 December**, the two-hour target was **250 m**. Whiteout is for research only. Check official sources for travel decisions.

## Project status

The frozen 2025–26 evaluation showed **35.26% Brier skill** against calibrated persistence on 1,333 paired probability scores (95% interval 18.90% to 46.48%). Brier skill measures the reduction in mean squared probability error. The detection gate remains **AMBIGUOUS**. [Final winter scorecard](reports/scorecard.md)

The public reproduction command downloads the original IEM query, verifies the snapshot hash, and reruns the scorecard with the frozen model and comparison parameters. [Reproduce the evaluation](docs/data.md#reproduce-the-published-202526-evaluation)

- [Project documentation index](docs/PROJECT_DOCUMENTATION_INDEX.md)
- [Deployed architecture](docs/architecture/whiteout-deployed.html)
- [Data and baseline reproduction notes](docs/data.md)
- [Competition write-up](docs/submission.md)

## Build and preview

Run these PowerShell commands from the repository root with `uv` and Python 3.12. The build uses the Python standard library, the vendored Cedar WASM runtime, and the committed scene extracts and saved decisions. It builds the current checkout from tracked inputs. The hosted live ledger is generated separately from the ZIP.

```powershell
$preview = New-Item -ItemType Directory -Path (Join-Path ([System.IO.Path]::GetTempPath()) ('whiteout-preview-' + [guid]::NewGuid()))
$zip = Join-Path $preview.FullName 'whiteout.zip'
uv run --no-project --python 3.12 python release/build.py $zip
if ($LASTEXITCODE) { throw 'Release build failed' }
uv run --no-project --python 3.12 python release/build.py $zip --verify
if ($LASTEXITCODE) { throw 'Release verification failed' }
uv run --no-project --python 3.12 python -m zipfile -e $zip (Join-Path $preview.FullName 'site')
if ($LASTEXITCODE) { throw 'Release extraction failed' }
uv run --no-project --python 3.12 python -m http.server 8040 --bind 127.0.0.1 --directory (Join-Path $preview.FullName 'site')
```

Open [the local preview](http://127.0.0.1:8040/). The local ZIP has no live ledger. Scroll to **Forecast vs observation** for the **Featured collapse**, **Abstention**, **Seeded random day** and **Worst miss**. Each case shows the recorded outcome and runs Cedar in the browser. The full-winter replay and source archive stay in the private research workspace. [Release asset register](docs/ops/RELEASE_ASSETS.md)

### Test a fresh clone

Use Node.js 20 or newer, npm, `uv` with Python 3.12, and an installed Chromium browser or Microsoft Edge. Set `WHITEOUT_BROWSER` to the browser executable if automatic discovery fails. Run these commands from the repository root. The Python and packaged replay suites use separate invocations because both suites contain a module named `test_replay.py`.

```powershell
npm ci --prefix live
npm test --prefix live
uv run --locked --python 3.12 --with playwright==1.66.0 pytest -q -rs
uv run --locked --python 3.12 --with playwright==1.66.0 pytest -q -rs release/test_replay.py release/browser_replay.py release/browser_live.py
```

The policy tests stage the checked-in Cedar adapter with the npm-locked WASM runtime and exercise real authorizations with synthetic inputs. The packaged browser tests exercise the shipped replay and ledger panel. Pytest reports explicit skips for private development snapshot comparisons, the private baseline freeze check, and browser parity over the full private development replay. [Private research checks](docs/planning/REPLAY.md#private-research-checks)

Use the [public reproduction guide](docs/data.md#reproduce-the-published-202526-evaluation) to verify the published headline from the original IEM query. The private recount of the original ledger requires the archived sealed source tree and private evidence. Running it from current `main` fails the sealed-source check because the release and test files have changed. [Private recount requirements](docs/planning/REPLAY.md#final-winter--private-preview)

## Repository layout

| Path | Contents |
| --- | --- |
| [`whiteout/`](whiteout/) and [`tools/recount.py`](tools/recount.py) | Archive parsing, features, training, evaluation and a read-only recount |
| [`policy/`](policy/) and [`web/`](web/) | Cedar policy and Node adapter, plus the static browser interface |
| [`release/`](release/) | Reproducible ZIP builder, curated scenes, frozen bundles, Cedar WASM and release checks |
| [`live/`](live/) | Experimental hourly ledger and deployment template |
| [`tests/`](tests/) | Research pipeline, policy and replay tests |
| [`docs/`](docs/) and [`reports/`](reports/) | Project documentation and aggregate evaluation evidence |

## Cedar and hosting

Cedar WASM runs `ReleaseModel` and `ShowForecast` in the browser before the interface displays a saved forecast. Both decisions must allow without diagnostic errors. On denial the interface gives the reason and leaves the probability blank. The sandbox lets visitors raise the minimum supporting sample count and see a separate policy decision. Hosted assets are publicly inspectable.

AWS Amplify Hosting serves the replay. Amazon EventBridge Scheduler invokes AWS Lambda hourly at minute 40 UTC. Lambda applies the frozen model and Cedar release policy, then writes the result to the ledger in Amazon S3. Amplify proxies `/live/ledger.json` to that single public S3 object, and the browser checks the ledger's hash chain before displaying entries. [Deployment record](docs/ops/RUNBOOK.md#aws-deployment-on-2026-12-20)

The historical evaluation uses archived VIDP observations. The replay uses four saved scenes from that work and applies Cedar in the browser before displaying a forecast. The hourly ledger is separate from both.

![Whiteout architecture showing the live hourly ledger and the separate historical evaluation and saved replay](docs/architecture/whiteout-deployed.png)

[Interactive diagram](docs/architecture/whiteout-deployed.html) · [SVG](docs/architecture/whiteout-deployed.svg) · [Archify source](docs/architecture/whiteout-deployed.archify.json)

## Evaluation

The alert reference is **persistence**. It predicts below 500 m at the target hour whenever the issue-hour visibility is already below 500 m. The paired recall difference was +1.59 percentage points (95% interval −13.34 to +13.68). Whiteout caught 10 of 22 evaluable onsets (95% recall interval 23.81% to 66.67%), with 10 correct among 40 onset-subset alerts (95% precision interval 12.49% to 41.67%). Seventeen withheld positives count as misses. [Final winter scorecard](reports/scorecard.md)

The evaluation fixed the cutoff on earlier winters. Across 1,424 eligible pairs, false-alert hours were 40 for Whiteout and 45 for persistence. On the 1,333 pairs with a finite Whiteout score they were 40 and 37. The 2025–26 archive had already been explored and the December example was selected before the single frozen evaluation. [Evaluation protocol](docs/planning/EVALUATION_GATE.md)

## Credits and licensing

- The observations come from the Iowa Environmental Mesonet at Iowa State University, using the VIDP METAR archive. The replay includes small attributed numeric excerpts. [Source and query](docs/data.md) · [IEM usage policy](https://mesonet.agron.iastate.edu/disclaimer.php)
- The release bundles Cedar WASM 4.16.0 under Apache License 2.0. [Apache 2.0 text](release/vendor/Apache-2.0.txt) · [Cedar contributors notice](release/vendor/CEDAR-NOTICE.txt) · [Distribution notice](release/vendor/NOTICE.txt)
- NumPy and scikit-learn support the research pipeline. pytest and Playwright support tests. The repository pins the research dependencies with `uv`. [Python dependencies](pyproject.toml)
- Built by Anmol Singh, Shabeeh (Dominic), Shivam Agarwal. OpenAI Codex assisted with archive research, implementation, testing, review and documentation.
- The release includes Motion, Barlow and JetBrains Mono with their original notices. [Motion](release/vendor/Motion-LICENSE.txt) · [Barlow](release/vendor/Barlow-OFL.txt) · [JetBrains Mono](release/vendor/JetBrainsMono-OFL.txt)

Whiteout's original software and documentation are available under the MIT licence. Third-party code, fonts and data retain their own terms. [MIT licence](LICENSE) · [Release asset register](docs/ops/RELEASE_ASSETS.md)
