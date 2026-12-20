# We built Whiteout to replay a foggy night at Delhi airport

At 11:30 p.m. IST on 28 December 2025, Delhi IGI reported 600 metres of visibility. Two hours later, it reported 250. Put yourself in the shoes of someone getting ready to leave for the airport. Would you have left earlier if all you had was the first reading and the reports that came before it?

That question became Whiteout, our Winter Hacks 2026 project. The first thing you see is the latest Delhi airport reading and whether Whiteout issued a forecast. Further down, you can put a past forecast next to the observation two hours later. The forecast has one job: estimate the chance that visibility at Delhi IGI will be below 500 metres at that exact hour.

## We wrote down the rules before fitting the model

We used Delhi IGI weather reports from Iowa State University’s Iowa Environmental Mesonet. Our baseline was persistence. For the alert comparison, it carries the current reading’s side of the 500-metre threshold forward by two hours. Fog can hang around, which makes that a useful baseline to beat.

Before fitting, we committed an evaluation gate that specified the chronological split, the false-alert budget, and what evidence would justify a detection claim. We fitted on earlier winters, calibrated the probabilities on a separate winter, and chose the alert cutoff on 2024–25. Then we scored the frozen model on 2025–26. We had already explored parts of that archive and picked the opening night, so we disclosed both in the write-up. [Preregistered evaluation gate](https://github.com/Anmols243/whiteout/blob/main/docs/planning/EVALUATION_GATE.md)

## Detection stayed ambiguous

On 1,333 matched probability scores, Whiteout had **35.26% Brier skill** against calibrated persistence (95% CI 18.90% to 46.48%). In plain terms, it reduced squared probability error on that set. For alerts, the recall difference was +1.59 percentage points against hard persistence (95% CI −13.34 to +13.68). Whiteout had 40 false-alert hours to persistence’s 45 across all eligible pairs. On the subset where Whiteout produced a finite score, the counts were 40 to 37.

The gate stayed **AMBIGUOUS**. The recall interval spans zero, so we make no claim of a detection advantage. We kept a miss in the replay. On 7 January, the saved forecast was below 0.1% and the reading two hours later was 100 metres. That’s a scene worth playing alongside the opening night. [Final winter scorecard](https://github.com/Anmols243/whiteout/blob/main/reports/scorecard.md)

## What happens when Whiteout withholds a forecast

Cedar runs in the browser as WebAssembly. It checks whether Whiteout may show a saved forecast for the selected issue. A denial or evaluation error leaves the probability blank. Try the abstention scene to see how the interface handles missing observation history, or use the what-if panel to inspect Cedar’s decision for any of the four archived issue hours.

We also wanted to see what this looked like one hour at a time. Amazon EventBridge Scheduler invokes AWS Lambda at minute 40 UTC every hour. Lambda fetches recent VIDP reports, scores with the same frozen model, and applies Cedar. It writes releases and abstentions to a hash-chained ledger on Amazon S3. Later runs check for the exact two-hour observation. AWS Amplify Hosting serves the page and proxies the ledger, and the browser checks the chain before showing entries. The ledger is a separate research experiment. Whiteout is for research only and should never be used for travel, flight, or operational decisions.

Whiteout was built by **Anmol Singh, Shabeeh (Dominic), and Shivam Agarwal** as Monolith builders. OpenAI Codex assisted with research, implementation, testing, review, and documentation.

[Try Whiteout](https://main.d4o47gojm9ds8.amplifyapp.com/) · [Explore the hourly ledger](https://main.d4o47gojm9ds8.amplifyapp.com/#today) · [Read the code on GitHub](https://github.com/Anmols243/whiteout)
