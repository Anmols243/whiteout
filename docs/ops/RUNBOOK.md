# Whiteout deployment runbook

Budget one hour total. Keep deployment approvals separate from local work. Prepare the verified release bundle only after data, model, browser parity and Cedar checks pass. Record the artifact digest and check that its ZIP contains `index.html` at the root, relative URLs, expected WASM assets, the reviewed portable model and cleared replay data. Keep the previous verified artifact for rollback if available.

| Time | Action |
|---|---|
| Build day 1 after gate · 20 min | With Anmol’s fresh approval, test Amplify manual deployment with a reviewed hello-world ZIP only. Verify the public page signed out. Confirm access and acceptable cost terms. The $100 credit request is pending. [Amplify manual deploys](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html) |
| Saturday · 25 min | With fresh permission for the real bundle, deploy the verified ZIP to Amplify and retain a redacted deployment record. If day-one access, cost or the 20-minute limit blocked Amplify, use GitHub Pages instead. Under the approved release actions, publish the same build to the Pages branch root and select it in repository settings. [Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) |
| Saturday · 15 min | Open the URL signed out and test the frozen result, real Cedar decisions, exact-time reveal and missing-history refusal. Verify the model, WASM and evidence load under the host path. Save the live URL, host and artifact or commit ID. |

On a failed smoke test, preserve the error and restore a previous verified artifact if authorised and available. If no host passes within the hour, record the deployment blocker and use the verified local browser replay for recording. Keep evaluation and rehearsal time protected.

## Live deployment on 2026-12-18

- GitHub Pages reported `built` and enforced HTTPS. Its publishing source was the root of `gh-pages`. [Live Whiteout replay](https://anmols243.github.io/whiteout/)
- The Pages build and deployment workflow `50189208061` succeeded for deployment commit `75a02ce106c5f40296dd5cda023e7aa1313fd998`. The release was built from source commit `c4b826f7991b18f02f2ca906f660954a9a685b93`. [Workflow run](https://github.com/Anmols243/whiteout/actions/runs/50189208061)
- The verified ZIP had SHA-256 `cfa83a6a0a913da20fc23e404f5a46a2fcd306b2d58df3b04845102027d27794`. All 23 files in the ZIP matched the staged files and the files fetched over public HTTPS byte for byte. Pages served the Cedar binary as `application/wasm`.
- Signed-out Chromium smoke checks passed at 1366 and 375 px. They covered the replay disclaimer, Cedar permit and sandbox denial, missing-history abstention, the featured 250 m reveal, the seeded random day, the 100 m worst miss and reset, the calibration scorecard, keyboard controls, and fetching observed values only when requested for reveal. The local record is `local/phase7-053604080/live-smoke.json`.
- AWS Amplify was skipped on 18 December because the deployment environment lacked the AWS CLI and configured AWS CLI credentials.
- Update, 19 December 2026: Anmol reports the AWS account is verified and the Winter Hacks credits are redeemed. No AWS service is deployed yet. Hosting remains GitHub Pages until an Amplify deployment is approved and smoke-tested. [Live ledger deployment](LIVE_LEDGER.md)
