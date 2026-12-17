# Whiteout product requirements

A Delhi winter shift coordinator can open a public replay to see the probability that VIDP prevailing visibility will be below 500 m exactly two hours from the selected historical issue time. The viewer can commit a forecast or refusal, reveal the actual and inspect the measured comparison with persistence.

**Goals**

- A runnable web link with browser inference, Cedar decisions and a visible missing-history refusal.
- Chronological training, calibration, validation and out-of-time evaluation, with persistence and event-level comparison. [Baseline and data notes](../data.md)
- A 2:35 demo that shows actual Cedar decisions and the actual deployment host. Show AutoGluon only if it ran.

**Scope** covers one station, one weather threshold, one horizon and archived data. Live feeds, maps, accounts, deep learning, LLM explanations and operational or safety use are outside scope.

**Positioning.** The previous Bharat Builds cohorts included live products and decision screens. Whiteout’s entry centres on testable out-of-time forecasts, calibration, and a recorded release or refusal. Compare approaches on the evidence each publishes. The full cross-entry comparison remains unverified. [First Commit projects](https://www.wemakedevs.org/aws/first-commit/projects) · [Environmental Hacks projects](https://www.wemakedevs.org/aws/env/projects)

## Open questions

Whether the trained model passes its frozen release criteria, and which historical scene assets can be republished, remain unverified.
