# Whiteout release asset register

This register covers the curated static assets Anmol approved for public deployment on GitHub Pages. [Live Whiteout replay](https://anmols243.github.io/whiteout/) · [Deployment record](RUNBOOK.md#live-deployment-on-2026-12-18)

| Asset | Provenance and redistribution basis | Release scope |
|---|---|---|
| HTML, CSS, replay code and Cedar policies | Whiteout project material. The project owner controls deployment permission. A public reuse licence for the project is a separate decision. | Included in the approved GitHub Pages release. |
| Portable model and frozen policy configuration | Whiteout's trained parameters, calibration, fixed cutoff and evidence rules. No training rows or dependency binaries are embedded in the model. The hashes are recorded in the [final scorecard](../../reports/scorecard.md#audit-trail). | Frozen JSON only. Keep the full freeze record and training caches local. |
| Cedar WASM and loader | [Cedar 4.16.0](https://github.com/cedar-policy/cedar/tree/v4.16.0), [Apache 2.0](https://github.com/cedar-policy/cedar/blob/v4.16.0/LICENSE), [Cedar contributors notice](https://github.com/cedar-policy/cedar/blob/v4.16.0/NOTICE). | Distribute the pinned web runtime with both licence and notice. |
| Historical scene facts | Iowa Environmental Mesonet, Iowa State University, VIDP archive. IEM permits reuse of material on its website and requests attribution. Its archive combines several upstream feeds. [Usage policy](https://mesonet.agron.iastate.edu/disclaimer.php) · [Dataset provenance](https://mesonet.agron.iastate.edu/info/datasets/) | Small attributed excerpts containing only the numeric facts and issue times needed for the scenes. Raw reports and bulk redistribution remain outside scope. |
| Scene forecasts, chart paths, policy decisions and aggregate metrics | Whiteout's outputs from the frozen evaluation and IEM observations. The [scorecard](../../reports/scorecard.md) identifies the cohort, comparisons and selected examples. | Curated issue context and observation facts, aggregate statistics, chart rendered in the browser. Withheld probabilities and the full score ledger stay local. |

The IEM terms support the limited, attributed scene excerpts. IMD separately places conditions on data it supplies to recipients through its procurement process. Whiteout's source is the IEM archive. Full third-party report and archive redistribution remains **NOT VERIFIED** and outside the deployed release. [IMD data supply terms](https://mausam.imd.gov.in/shimla/docs/data-procedure.pdf#page=4)

The deployment excludes the architecture sketch with its embedded font. The application uses system fonts and draws the visibility trace from the included scene facts. No raw METAR strings, source CSV, private ledger, full-winter replay, caches, screenshots, credentials or service keys belong in the hosted archive.
