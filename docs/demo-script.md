<!-- generated-by: gsd-doc-writer -->
# Whiteout · Winter Hacks demo

**2:35 planned · 16 beats · 313 spoken words.** Read only the middle column. Timing is budgeted, pending a spoken rehearsal. [Open Whiteout](https://main.d4o47gojm9ds8.amplifyapp.com/) at the top of the page. Start in dark mode.

Keep “Experimental research only. No operational, travel or flight use. Check official sources for travel decisions.” visible throughout. Times in the app are IST. The live lines describe the 20 December 2026, 20:30 IST issue. Check the issue time first.

| Time and beat | Narration, word for word | On screen |
| --- | --- | --- |
| 0:00–0:09 · Opening | You’re leaving for Delhi airport on a winter night. Could visibility drop below five hundred metres in two hours? | Start on **Whiteout.** Turn the theme dial from dark to light. Keep the research notice visible. Click **Live visibility**. |
| 0:09–0:20 · Live visibility | Whiteout puts a probability on that question. Here it’s below one tenth of a percent. Low risk still leaves room for a miss. | Show the dated 20 Dec, 20:30 IST issue, 2,500 m observed, 22:30 target, <0.1%, no alert at 34.9%, retrieval time and Cedar release. Use the alternate line below if the issue changes. |
| 0:20–0:26 · Trend | Was visibility getting worse? Three hours earlier, it was exactly the same. | Switch **1 h earlier** to **3 h earlier**. Hold the unchanged 2,500 m comparison. Use the alternate if needed. |
| 0:26–0:36 · Ledger | Open the ledger. Each row pairs a forecast with a later report when available. Here the pipeline withheld the forecast. | Hold issued, verified, pending, withheld, abstention rate and sparkline, then expand **Recent ledger entries**. Point to 17:30 IST on 20 Dec, marked Withheld (pipeline). Show a pending row too. |
| 0:36–0:46 · Archived departure | Let’s look at an archived hour. On December twenty-eighth, visibility had fallen to six hundred metres, just above our threshold. | Collapse the ledger. In **Archived issue hour**, choose 28 Dec 2025, 23:30 IST. Show the saved forecast and Cedar decisions. Move to **Featured collapse** and follow the four readings. |
| 0:46–0:54 · Featured collapse | The model gave it sixty percent. Two hours later, the airport reported two hundred and fifty metres. | Hold the 60.0% forecast, 34.9% cutoff and 250 m actual together. Let the chart and split-flap display settle. |
| 0:54–1:06 · Forecast explainer | Why sixty? Visibility and time of day pushed the odds up. Change one reading and watch the estimate move. The recorded forecast stays put. | Show **What drives this forecast** and its six inputs. Nudge the first slider under **Try other inputs**, then reset. In **What if the reports had read**, change the issue reading. Hold **Hypothetical**, then reset. |
| 1:06–1:15 · Cedar permit | Cedar runs in the browser. All three checks passed. This forecast bin had a hundred and fifty-nine observations. | Show **Cedar release rules** with EvaluateModel, ReleaseModel and ShowForecast Allow. Hold ValidatedRelease, EligibleIssue and 159. Open **Decision record**, then close it. |
| 1:15–1:24 · Sandbox denial | Raise the minimum to a hundred and sixty. Same forecast, stricter rule. Cedar denies display in the sandbox. | Expand **Try a stricter Cedar rule**, enter 160 and click **Run sandbox**. Hold **ShowForecast · Deny · SandboxSupport**. The saved decision remains Allow. |
| 1:24–1:32 · Real abstention | Here’s a real denial. An hourly report is missing, so Whiteout withholds the probability and its explanation. | Return to the case selector. Pick **Abstention**. Show the missing 04:30 reading, Withheld and MissingObservation. No probability overlay. |
| 1:32–1:44 · Random day and worst miss | Two tiny probabilities. On the random day, visibility stayed above the threshold. On January seventh, it fell to a hundred metres. We missed it. | Hold **Seeded random day** at <0.1% and 1,800 m. Switch to **Worst miss** at <0.1% and 100 m. Hold **Missed low visibility**. |
| 1:44–1:54 · Failure gallery | The gallery puts misses beside sudden drops and randomly selected days. You can see exactly where the model struggled. | Use the section rail to reach results. Show all three **Failure gallery** columns. Keep onset counts and intervals together. |
| 1:54–2:06 · AWS services | Every hour, EventBridge Scheduler invokes Lambda. Lambda runs the frozen model and Cedar, then writes to a hash-chained ledger in S3. Amplify serves Whiteout. | Show real read-only AWS CLI results for whiteout-live, the enabled :40 UTC schedule, Lambda, S3 and Amplify job status. Crop all identifiers. Return to the app. Keep this separate from the browser replay diagram. |
| 2:06–2:15 · Evaluation design | We preregistered the evaluation, calibrated on earlier data and froze the model before scoring one winter we’d already explored. | Follow **From report to runway** into **How Whiteout is built**. Show chronological fit, frozen bundle and browser Cedar gate. Label the scored winter 2025–26. |
| 2:15–2:25 · Probability quality | Brier skill was thirty-five point two six percent against calibrated persistence. Our probabilities were closer to the outcomes on average. | Show **35.26% Brier skill** vs calibrated persistence, **95% CI 18.90%–46.48%**, 1,333 matched scores. Move to the calibration plot. Show both false-alert comparisons together. |
| 2:25–2:35 · Detection and close | Did we catch more low-visibility events? The evidence is ambiguous. Whiteout is research only. Check official sources before travelling. | Hold **AMBIGUOUS** and recall difference +1.59 pp (95% CI −13.34 to +13.68). Finish on the footer with all three names and the disclaimer. |

## If the ledger changes before the take

Use the same time slots and read only the line that matches the screen. Never substitute a previous probability for a withheld or expired issue.

- **0:09–0:20, changed release** — “Here’s the observation, the target two hours later and the probability Cedar allowed through. The alert uses the same fixed cutoff every hour.”
- **0:09–0:20, withheld** — “Whiteout has withheld this forecast. Here’s the reason. The last release has its own timestamp. We don’t carry that probability forward.”
- **0:09–0:20, expired** — “This forecast window has closed. Whiteout marks it expired and hides the old probability. The ledger keeps the original decision.”
- **0:20–0:26, changed trend** — “Compare the latest reading with one, two or three hours earlier.” If unavailable, show the ledger instead and say “The ledger shows which reports are available and which are missing.”
- **0:26–0:36, different rows** — “Each entry has an issue time and a decision. We keep pending and withheld entries visible, so you can see the gaps.” Show only actual rows. The reviewed snapshot had 21 issued, 19 verified, 2 pending and 4 withheld. Withheld is a decision, independent of verification status.

## Screen checks before a take

- **AWS** — The app shows Cedar WASM and the offline and browser paths. The infrastructure view is separate. Use read-only AWS service output, with account details, resource identifiers and console navigation cropped out. If unavailable, keep the app on the Cedar decision record and omit any suggestion that a console is on screen.
- **Scorecard** — Keep both false-alert counts visible together, Whiteout first. All 1,424 eligible pairs **40 vs 45**. The 1,333 finite-score pairs **40 vs 37**. The recall interval includes zero. The 17 withheld positives counted as misses. The live ledger supports individual checks only.
- **Credits** — Anmol Singh, Shabeeh (Dominic), Shivam Agarwal. Hold the names for the last four seconds.

[Evaluation gate](planning/EVALUATION_GATE.md) · [Frozen candidate](planning/FROZEN_CANDIDATE.md) · [Winter scorecard](../reports/scorecard.md) · [Deployment evidence](ops/RUNBOOK.md)
