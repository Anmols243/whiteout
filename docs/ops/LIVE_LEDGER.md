# Whiteout live ledger

**Status, 19 December 2026: built and tested locally. Not deployed.** No AWS service runs yet. Do not describe Amplify, Lambda, EventBridge or S3 as part of Whiteout until each is deployed and smoke-tested. Deployment needs Anmol's approval.

## What it does

Once a day the frozen model and the frozen Cedar policy are applied to current Delhi IGI (VIDP) reports. Each run appends one entry to a public, hash-chained ledger and later checks it against the report exactly two hours on. Misses, false alerts and withheld entries stay in the ledger. Nothing is fitted, tuned or recalibrated on live data.

- **Schedule:** 18:40 UTC daily (EventBridge Scheduler), for the 18:00 UTC issue hour, which is 23:30 IST. The target is 20:00 UTC (01:30 IST).
- **Source:** Iowa Environmental Mesonet `asos.py`, station VIDP, METAR, `report_type=3`, the same query family as the training archive. One request per run.
- **Parser and features:** `live/metar.cjs` and `live/core.cjs` port `whiteout/archive.py` and `whiteout/features.py`. Parity is tested against the Python code on the full 2023-24 and 2024-25 development winters.
- **Scoring and release:** the unchanged `web/model.js` and `web/cedar.js`, loaded only if their digests match the freeze. The Cedar WASM build for Node.js is pinned to 4.16.0 and must match the release WASM digest.

## Fail-closed rules

| Condition | Result |
|---|---|
| Issue-hour report or any of the three before it missing | Cedar `MissingObservation` withholds the forecast |
| Inputs outside the fitted range, weak bin support, probability within 10 per thousand of the cutoff | Cedar `OutOfRange`, `LowBinSupport` or `ProbabilityBand` withholds |
| Any Cedar diagnostic error, even with Allow | Withheld |
| Run earlier than the issue hour or more than 90 minutes after it | Withheld by the pipeline, nothing scored |
| Source unavailable, non-200 or malformed | Withheld by the pipeline, error recorded |
| Reports after the issue time | Never read as inputs |
| Target report missing | Entry stays pending; after 12 hours it is marked unavailable. A nearby report is never substituted |
| Ledger hash, sequence or back-link broken | The run stops without writing. The page shows an integrity failure and no entries |

Withheld entries never store or show a probability.

## Ledger format

`live/ledger.json`, schema `whiteout-live-ledger-v1`, with `disclaimer`, `attribution`, `updated_utc` and `records`. Each record (`whiteout-live-record-v1`) holds:

- `seq`, `prev_hash`, `record_hash`: SHA-256 over the canonical JSON of the record without `record_hash` and `verification`.
- `issue_utc`, `target_utc`, `run_utc`, `trigger` (`scheduled` or `manual`).
- `source`: query URL, retrieval time, SHA-256 of the response, latest report time and parser counts.
- `inputs`: the four hourly readings and nine features; `input_digest` hashes them.
- `model_id`, `model_sha256`, `policy_version`, `policy_sha256`, `cedar_version`, `wasm_sha256`.
- `decision`: `released`, `withheld_by` (`cedar`, `model`, `pipeline` or null), `reason`, `probability`, `permille`, `alert`, and the Cedar traces per action with determining policy IDs.
- `verification` (write-once): `pending`, `verified` (target metres, `below_500`, `outcome`) or `unavailable`. A later disagreeing source value is added as `conflict` without overwriting.

Outcomes: `alert_low_observed`, `false_alert`, `miss`, `no_alert_none_observed`, `withheld_low_observed`, `withheld`. A handful of daily entries cannot measure skill; the page does not compute or claim any.

## Page

The release page adds a **Live ledger** panel (`release/overlay/today.html`, `web/live.js`). It fetches `live/ledger.json` from the same origin, re-checks the hash chain in the browser and renders text only. States: released, withheld (with the denying policy IDs), stale (newest entry older than 26 hours), integrity failure, and not published on this host (GitHub Pages). The ledger file is generated data served beside the verified ZIP, never inside it.

## Tests

```powershell
cd live; npm ci; npm test; cd ..
uv run --locked --python 3.12 pytest -q tests/test_live.py
uv run --locked --python 3.12 pytest -q release/test_replay.py
uv run --locked --python 3.12 --with playwright==1.66.0 pytest -q release/browser_replay.py release/browser_live.py
```

`tests/test_live.py` compares the live path with the saved release decisions (no private data needed) and, when `local/audit/remeasured` exists, with the Python parser and features on two full development winters.

## Deployment (Anmol, after approval)

Credentials stay in the AWS CLI profile, never in the repository.

1. `uv run --no-project --python 3.12 python live/package_lambda.py` stages `dist/lambda/` and re-checks every frozen digest.
2. `sam deploy --guided --template-file live/template.yaml --stack-name whiteout-live --capabilities CAPABILITY_IAM`. Enter the cost-alert email at the prompt. The stack creates a versioned, encrypted bucket where only `live/ledger.json` is publicly readable; a function that can read and write only that object; the daily schedule; 14-day logs; and a monthly budget alert.
3. Seed the first entry with a manual invoke shortly after an on-the-hour report: payload `{"manual": true}`. Check CloudWatch Logs and the `LedgerUrl` output.
4. Amplify Hosting: create the app with manual deploy and upload the verified release ZIP. Add a 200 (reverse proxy) rewrite from `/live/ledger.json` to the `LedgerUrl` output. **Verify in the console that Amplify accepts the external 200 rewrite.** If it does not, stop and report rather than changing the page.
5. Signed-out smoke test at 1366 and 375 px: replay scenes, Cedar permit and sandbox denial, abstention, reveal, disclaimer, and the live panel state.
6. Only then update the README, the write-up and the runbook with the deployed services and URL.

**Fallback if AWS wiring blocks:** keep Amplify and Cedar, and run the same handler from a GitHub Actions cron with the file store. Name whichever runs; never claim both.
