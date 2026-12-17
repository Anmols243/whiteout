# ADR 001 · Static browser runtime and hosting

**Accepted for planning · 18 December 2026**

## Context

Viewers need a reproducible, live replay link. Forecast evaluation remains a local chronological workflow, and AWS credits are pending.

## Decision

Package numeric model parameters, Cedar WASM and cleared replay assets into one static build. Use AWS Amplify Hosting first. Use the same bundle on GitHub Pages if Amplify access, credit or cost terms prevent use. Keep training in Python. Validate the browser model against Python before release. Prefer portable logistic JSON over a tied larger model. AutoGluon remains an optional offline benchmark with explicit forward day splits. Test the hosting path early with a separately authorised empty page, then publish the reviewed build only after verification.

## Consequences

The browser supports an interactive replay without running an inference service. Public assets require a release review. A model without a verified browser export stays evaluation-only. The former desktop-only design is superseded.
