"use strict";
// Test driver for tests/test_live.py: exposes the live parser, features and decision as JSON.
const fs = require("node:fs");
const { load } = require("../frozen.cjs");
const { parseCsv } = require("../metar.cjs");
const { features, decide, HOUR } = require("../core.cjs");

const request = JSON.parse(fs.readFileSync(0, "utf8"));
if (request.mode === "csv") {
  const { observations, counts } = parseCsv(fs.readFileSync(request.path, "utf8"));
  const rows = [...observations.keys()].sort((a, b) => a - b).map(ms => {
    const o = observations.get(ms);
    return [new Date(ms).toISOString(), o.visibility, o.low, o.high, o.wind, o.spread, features(observations, ms)];
  });
  process.stdout.write(JSON.stringify({ rows, counts }));
} else if (request.mode === "decide") {
  const frozen = load();
  const observations = new Map(request.observations.map(o => [Date.parse(o.at), o]));
  const issueMs = Date.parse(request.issue);
  const { inputs, decision } = decide(frozen, observations, issueMs);
  process.stdout.write(JSON.stringify({ inputs, decision, hour: HOUR }));
} else {
  throw new Error("Unknown mode");
}
