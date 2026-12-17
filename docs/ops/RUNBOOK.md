# Planned Whiteout publishing procedure

Budget one hour total. Keep deployment approvals separate from local work. Prepare the verified release bundle only after data, model, browser parity and Cedar checks pass. Record the artifact digest and check that its ZIP contains `index.html` at the root, relative URLs, expected WASM assets, the reviewed portable model and cleared replay data. Keep the previous verified artifact for rollback if available.

| Time | Action |
|---|---|
| Build day 1 after gate · 20 min | With Anmol’s fresh approval, test Amplify manual deployment with a reviewed hello-world ZIP only. Verify the public page signed out. Confirm access and acceptable cost terms. The $100 credit request is pending. [Amplify manual deploys](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html) |
| Saturday · 25 min | With fresh permission for the real bundle, deploy the verified ZIP to Amplify and retain a redacted deployment record. If day-one access, cost or the 20-minute limit blocked Amplify, use GitHub Pages instead. Under the approved release actions, publish the same build to the Pages branch root and select it in repository settings. [Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) |
| Saturday · 15 min | Open the URL signed out and test the frozen result, real Cedar decisions, exact-time reveal and missing-history refusal. Verify the model, WASM and evidence load under the host path. Save the live URL, host and artifact or commit ID. |

On a failed smoke test, preserve the error and restore a previous verified artifact if authorised and available. If no host passes within the hour, record the deployment blocker and use the verified local browser replay for recording. Keep evaluation and rehearsal time protected. Provider access and the live URL await verification.
