# Whiteout

Whiteout is a planned, hosted forecasting instrument for Winter Hacks 2026 by Monolith builders. It uses archived Delhi IGI airport weather reports to estimate the probability that prevailing visibility will be below **500 metres exactly two hours after the issue time**.

An airport-bound traveller can revisit one question. Would I have left earlier that winter night? This is a historical experiment with no travel or flight advice. The replay is designed to record a forecast or abstention before revealing the observed outcome. The first replay starts at **23:30 IST on 28 December 2025**, when VIDP reported **600 m**. At **01:30 IST on 29 December**, the two-hour target was **250 m**.

## Project status

The [final winter scorecard](reports/scorecard.md) covers 1,424 eligible issue hours. The gate remains **AMBIGUOUS**. The Cedar replay is available privately for retrospective research. Hosting is pending.

- [Project documentation index](docs/PROJECT_DOCUMENTATION_INDEX.md)
- [Current system design](docs/architecture/RFC-001-system-design.md)
- [Data and baseline reproduction notes](docs/data.md) · archive settings, pairing rules and prior counts.

## AWS integration

Cedar WASM authorises model release against frozen validation evidence and checks each forecast in the browser before display. A denial, evaluator failure or missing required observation withholds the forecast. AWS Amplify Hosting is the planned host, with GitHub Pages as the fallback. [Cedar](https://docs.cedarpolicy.com/auth/authorization.html) · [Amplify Hosting](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html)

## Evaluation

The reference is **persistence**. It predicts below 500 m at the target hour whenever the issue-hour visibility is already below 500 m. It caught 82 of 126 low targets on the frozen cohort. Whiteout caught 84, counting 17 withheld positives as misses. The 95% interval for the recall difference spans zero. The [population reconciliation](reports/scorecard.md#population-reconciliation) explains why the earlier exploratory reference included 50 more pairs.

The [evaluation protocol](docs/planning/EVALUATION_GATE.md) sets the alert budget on earlier winters and compares recall, missed onsets and false alerts on later dates. It measures probability skill against calibrated persistence and reports uncertainty and hourly abstention. The December example was selected during exploration. If the comparison is inconclusive, the replay still shows individual forecasts and abstentions under the same Cedar checks. It makes no claim of better detection.

Archive research and documentation were prepared with OpenAI Codex.
