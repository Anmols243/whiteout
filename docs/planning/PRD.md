# Whiteout product requirements

An airport-bound traveller faces one winter decision at Delhi IGI. Would I have left earlier or kept my planned departure time? The historical replay estimates the chance of VIDP prevailing visibility below 500 m exactly two hours later. It gives no travel, rebooking or flight advice. Keep “Historical replay · No operational use” visible throughout. The viewer can commit a forecast or refusal, reveal the actual and inspect the measured comparison with persistence.

**Goals**

- A runnable web link with browser inference, Cedar decisions and a visible missing-history refusal.
- Chronological training, calibration, validation and out-of-time evaluation, with persistence and event-level comparison. [Baseline and data notes](../data.md)
- One headline number and one visibility trace. Seek any test-winter date, label gaps, and contrast the selected December night with a reproducibly random day and the worst misses. Only publish cleared evidence. No probability on refusal.
- A 2:35 demo that states the comparison and refusal mechanism in the first 20 seconds, edits a stricter Cedar policy live and shows the actual host. Show AutoGluon only if run. Under the [preregistered gate](EVALUATION_GATE.md), AMBIGUOUS keeps both individual forecast and abstention states available. Withhold detection-advantage claims. A Cedar refusal still hides the probability.

**Scope** covers one station, one weather threshold, one horizon and archived data. Live feeds, maps, accounts, deep learning, LLM explanations and operational or safety use are outside scope.

**Positioning.** The previous Bharat Builds cohorts included live products and decision screens. Whiteout’s entry centres on testable out-of-time forecasts, calibration, and a recorded release or refusal. Compare approaches on the evidence each publishes. The full cross-entry comparison remains unverified. [First Commit projects](https://www.wemakedevs.org/aws/first-commit/projects) · [Environmental Hacks projects](https://www.wemakedevs.org/aws/env/projects)

## Open questions

Whether the trained model passes its frozen release criteria, and which historical scene assets can be republished, remain unverified.
