# Whiteout deployment runbook

Budget one hour total. Keep deployment approvals separate from local work. Prepare the verified release bundle only after data, model, browser parity and Cedar checks pass. Record the artifact digest and check that its ZIP contains `index.html` at the root, relative URLs, expected WASM assets, the reviewed portable model and cleared replay data. Keep the previous verified artifact for rollback if available.

1. Upload the verified ZIP manually to the Amplify `main` branch. Record the ZIP digest and deployment job ID. [Amplify manual deployments](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html)
2. Check the exact 200 rewrite from `/live/ledger.json` to the stack's `LedgerUrl`. Fetch it signed out and verify the JSON and hash chain. [Amplify reverse proxy rewrites](https://docs.aws.amazon.com/amplify/hosting/userguide/redirect-rewrite-examples.html)
3. Open the site signed out at 1366 and 375 px. Verify the replay scenes, Cedar permit and denial, live panel, disclaimer, and hosted assets.

On a failed smoke test, preserve the error and restore a previous verified artifact if authorised and available. If no host passes within the hour, record the deployment blocker and use the verified local browser replay for recording. Keep evaluation and rehearsal time protected.

## AWS deployment on 2026-12-20

- AWS Amplify Hosting serves the verified 33-file ZIP from source commit `f3c0bd3b2bfca6ddf606a67b3d741415f6babbff`. Its SHA-256 is `9f9fd2eca49c4ac344e8082ac5065589018a112e406aee35ede5eeb435df2389`. Amplify app `d4o47gojm9ds8`, branch `main`, completed manual deployment job `1`. All 33 files fetched over public HTTPS matched the ZIP byte for byte, including Cedar WASM served as `application/wasm`. [Live Whiteout](https://main.d4o47gojm9ds8.amplifyapp.com/) · [Amplify console](https://ap-south-1.console.aws.amazon.com/amplify/apps/d4o47gojm9ds8/overview?region=ap-south-1)
- Amplify's app settings contain an exact HTTP 200 rewrite from `/live/ledger.json` to the public Amazon S3 ledger. A signed-out GET returned JSON over the Amplify origin without a redirect. The ledger passed its hash-chain check. [Amplify ledger endpoint](https://main.d4o47gojm9ds8.amplifyapp.com/live/ledger.json)
- CloudFormation stack `whiteout-live` is deployed in `ap-south-1` from backend commit `f9dbf81ce409a273e813ffd3ed18e310e94c7083`. Amazon EventBridge Scheduler invokes AWS Lambda at minute 40 UTC each hour. Lambda runs the frozen model and Cedar policy and reads and writes the single ledger object in S3. CloudWatch recorded a successful scheduled invocation at 01:10 IST on 20 December. It reused the existing issue from the first manual run. [Ledger operations](LIVE_LEDGER.md)
- Signed-out Chromium smoke tests passed at 1366 and 375 px. They covered the four replay scenes and exact-time reveals, the Cedar permit, sandbox denial, missing-history abstention, the real live ledger entry and research disclaimer. Both widths passed the horizontal overflow check and recorded zero page errors. Local evidence is in `local/live/amplify-verification/smoke.json`.

## Live deployment on 2026-12-18

- GitHub Pages reported `built` and enforced HTTPS. Its publishing source was the root of `gh-pages`. [Live Whiteout replay](https://anmols243.github.io/whiteout/)
- The Pages build and deployment workflow `50189208061` succeeded for deployment commit `75a02ce106c5f40296dd5cda023e7aa1313fd998`. The release was built from source commit `c4b826f7991b18f02f2ca906f660954a9a685b93`. [Workflow run](https://github.com/Anmols243/whiteout/actions/runs/50189208061)
- The verified ZIP had SHA-256 `cfa83a6a0a913da20fc23e404f5a46a2fcd306b2d58df3b04845102027d27794`. All 23 files in the ZIP matched the staged files and the files fetched over public HTTPS byte for byte. Pages served the Cedar binary as `application/wasm`.
- Signed-out Chromium smoke checks passed at 1366 and 375 px. They covered the replay disclaimer, Cedar permit and sandbox denial, missing-history abstention, the featured 250 m reveal, the seeded random day, the 100 m worst miss and reset, the calibration scorecard, keyboard controls, and fetching observed values only when requested for reveal. The local record is `local/phase7-053604080/live-smoke.json`.
- AWS Amplify was skipped on 18 December because the deployment environment lacked the AWS CLI and configured AWS CLI credentials.
- GitHub Pages serves the earlier replay. The current release and live ledger are recorded in the AWS deployment above.
