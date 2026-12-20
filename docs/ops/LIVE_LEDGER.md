# Whiteout live ledger

**Status, 20 December 2026.** The experimental ledger runs in AWS Mumbai (`ap-south-1`) and is served by AWS Amplify Hosting alongside the replay. [Deployment record](RUNBOOK.md#aws-deployment-on-2026-12-20)

## What it does

The hourly job applies the frozen model and Cedar policy to Delhi IGI (VIDP) reports. A run appends at most one entry per issue hour and verifies all due pending entries against their exact two-hour reports. Misses, false alerts and withheld entries stay in the ledger. The job uses the existing model, calibration and cutoff.

- **Amazon EventBridge Scheduler** invokes AWS Lambda every hour at minute 40 UTC (minute 10 IST). It uses the scheduler's original invocation time to identify the issue hour across retries. An 18:40 UTC run handles the 18:00 UTC issue (23:30 IST) and its 20:00 UTC target (01:30 IST next day). [Scheduler context attributes](https://docs.aws.amazon.com/scheduler/latest/UserGuide/managing-schedule-context-attributes.html)
- **Source:** Iowa Environmental Mesonet `asos.py`, station VIDP, METAR, `report_type=3`, the same query family as the training archive. One request per run.
- **Parser and features:** `live/metar.cjs` and `live/core.cjs` port `whiteout/archive.py` and `whiteout/features.py`. Parity is tested against the Python code on the full 2023-24 and 2024-25 development winters.
- **Scoring and release:** the unchanged `web/model.js` and `web/cedar.js`, loaded only if their digests match the freeze. The Cedar WASM build for Node.js is pinned to 4.16.0 and must match the release WASM digest.

## Fail-closed rules

| Condition | Result |
|---|---|
| Issue-hour report or any of the three before it missing | Cedar `MissingObservation` withholds the forecast |
| Inputs outside the fitted range, weak bin support, probability within 10 per thousand of the cutoff | Cedar `OutOfRange`, `LowBinSupport` or `ProbabilityBand` withholds |
| Any Cedar diagnostic error, even with Allow | Withheld |
| Scheduler event lacks a valid original timestamp | The invocation fails before reading or writing the ledger |
| Run earlier than the issue hour or more than 90 minutes after it | Withheld by the pipeline, nothing scored |
| Source unavailable, non-200 or malformed | Withheld by the pipeline, error recorded |
| Reports after the issue time | Never read as inputs |
| Target report missing | Verification begins 30 minutes after the target. Missing targets stay pending until 12 hours after the target and then become unavailable. Verification requires the exact target timestamp. |
| Ledger hash, sequence or back-link broken | The run stops without writing. The page shows an integrity failure and no entries |
| Another run changes the ledger before the write | S3 rejects the stale write. A retry reads the current ledger before writing. |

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

Outcomes include `alert_low_observed`, `false_alert`, `miss`, `no_alert_none_observed`, `withheld_low_observed` and `withheld`. The report on model skill comes from the frozen historical evaluation.

## Page

The release page adds a **Live ledger** panel (`release/overlay/today.html`, `web/live.js`). It fetches `live/ledger.json` from the same origin, checks the hash chain in append order and renders entries in issue-time order. The panel marks the newest entry stale once its issue is more than 2.5 hours old. Other states cover a released probability, withheld decision with policy IDs, integrity failure and unavailable ledger. The ledger file is generated in Amazon S3 and served beside the verified ZIP through an Amplify HTTP 200 rewrite. [Live ledger JSON](https://main.d4o47gojm9ds8.amplifyapp.com/live/ledger.json)

## Tests

```powershell
npm ci --prefix live
npm test --prefix live
uv run --locked --python 3.12 pytest -q tests/test_live.py
uv run --locked --python 3.12 pytest -q release/test_replay.py
uv run --locked --python 3.12 --with playwright==1.66.0 pytest -q release/browser_replay.py release/browser_live.py
```

`tests/test_live.py` compares the live path with the saved release decisions (no private data needed) and, when `local/audit/remeasured` exists, with the Python parser and features on two full development winters.

## Deployment (Anmol, after approval)

Credentials stay in the AWS CLI profile, never in the repository.

1. `uv run --no-project --python 3.12 python live/package_lambda.py` stages `dist/lambda/` and re-checks every frozen digest.
2. `sam deploy --guided --template-file live/template.yaml --stack-name whiteout-live --capabilities CAPABILITY_IAM`. Enter the cost-alert email at the prompt. The template declares a versioned, encrypted bucket with public read for one ledger object, a function scoped to that object, the hourly schedule, 14-day logs and a monthly budget alert. The bucket requires conditional writes so concurrent invocations cannot overwrite newer ledger entries.
3. For a new bucket, initialize `live/ledger.json` from the deployer account before invoking the function. The function has object permissions only, so the missing key may return 403. Generate the empty JSON and upload it to that one key using the S3 **If-None-Match: `*`** precondition to protect any existing ledger. Then manually invoke shortly after an on-the-hour report with payload `{"manual": true}`, and check the function logs and `LedgerUrl` output. [Missing-object behaviour](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html) · [Conditional upload](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-object.html#options)
4. Amplify Hosting: create the app with manual deploy and upload the verified release ZIP. Add a 200 (reverse proxy) rewrite from `/live/ledger.json` to the `LedgerUrl` output. **Verify in the console that Amplify accepts the external 200 rewrite.** If it does not, stop and report rather than changing the page.
5. Signed-out smoke test at 1366 and 375 px: replay scenes, Cedar permit and sandbox denial, abstention, reveal, disclaimer, and the live panel state.
6. Only then update the README, the write-up and the runbook with the deployed services and URL.

If deployment or its smoke test is blocked, keep the verified GitHub Pages replay available and record which integration is pending.
