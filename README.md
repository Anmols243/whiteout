# Whiteout

Whiteout is a planned offline experiment for Winter Hacks 2026 by Monolith builders. It uses archived Delhi IGI airport weather reports to ask whether prevailing visibility will fall below **500 metres exactly two hours after the issue time**.

The historical replay is designed to record a forecast or abstention before revealing the observed outcome. The first replay starts at **23:30 IST on 28 December 2025**, when VIDP reported **600 m**. At **01:30 IST on 29 December**, the two-hour target was **250 m**.

## Project status

This repository starts with the design and research notes. Model performance and local execution await verification. The replay is for retrospective research only.

- [Planned architecture diagram](docs/architecture/whiteout.html) · download the standalone HTML and open it in a browser.
- [Data and baseline reproduction notes](docs/data.md) · archive settings, pairing rules and prior counts.

## Planned AWS integration

Local Cedar will authorise model release based on frozen validation evidence and check each forecast before display. A denied decision, evaluator failure or missing required observation will cause the replay to withhold the forecast and show a reason. The design also allows a local AutoGluon Tabular candidate if it runs in the project environment. [Cedar documentation](https://docs.cedarpolicy.com/auth/authorization.html) · [AutoGluon documentation](https://auto.gluon.ai/stable/)

## Evaluation

The reference is **persistence**. It predicts below 500 m at the target hour whenever the issue-hour visibility is already below 500 m. An earlier 2025–26 archive audit measured **93.2% accuracy** and **63.4% recall below 500 m** over **1,474 exact two-hour pairs**. These are historical baseline figures awaiting reproduction against the frozen snapshot.

The planned model evaluation uses chronological training, calibration, validation and evaluation splits. It compares the model with persistence on matching timestamps and reports missed onsets, false alerts and abstentions alongside accuracy and recall.

Archive research and documentation were prepared with OpenAI Codex.
