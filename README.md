# Whiteout

Whiteout is a planned, hosted forecasting instrument for Winter Hacks 2026 by Monolith builders. It uses archived Delhi IGI airport weather reports to estimate the probability that prevailing visibility will be below **500 metres exactly two hours after the issue time**.

The historical replay is designed to record a forecast or abstention before revealing the observed outcome. The first replay starts at **23:30 IST on 28 December 2025**, when VIDP reported **600 m**. At **01:30 IST on 29 December**, the two-hour target was **250 m**.

## Project status

The repository currently holds design and research notes. Model results and the live application are pending. The replay is for retrospective research only.

- [Project documentation index](docs/PROJECT_DOCUMENTATION_INDEX.md)
- [Current system design](docs/architecture/RFC-001-system-design.md)
- [Data and baseline reproduction notes](docs/data.md) · archive settings, pairing rules and prior counts.

## Planned AWS integration

Cedar WASM will authorise model release against frozen validation evidence and check each forecast in the browser before display. A denied decision, evaluator failure or missing required observation will withhold the forecast and show a reason. AWS Amplify Hosting is the planned host, with GitHub Pages as the fallback. AutoGluon is an optional AWS-originated training tool whose event acceptance remains unverified. NOAA on AWS is an alternate archive. [Cedar](https://docs.cedarpolicy.com/auth/authorization.html) · [Amplify Hosting](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html) · [AutoGluon](https://aws.amazon.com/blogs/opensource/machine-learning-with-autogluon-an-open-source-automl-library/) · [NOAA on AWS](https://registry.opendata.aws/noaa-isd/)

## Evaluation

The reference is **persistence**. It predicts below 500 m at the target hour whenever the issue-hour visibility is already below 500 m. An earlier 2025–26 archive audit measured **93.2% accuracy** and **63.4% recall below 500 m** over **1,474 exact two-hour pairs**. These are historical baseline figures awaiting reproduction against the frozen snapshot.

The planned model evaluation uses chronological training, calibration, validation and evaluation splits. It compares the model with persistence on matching timestamps and reports missed onsets, false alerts and abstentions alongside accuracy and recall.

Archive research and documentation were prepared with OpenAI Codex.
