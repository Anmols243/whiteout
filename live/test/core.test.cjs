"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("../frozen.cjs");
const { run, checkLedger, HOUR } = require("../core.cjs");
const { execute, handler } = require("../handler.cjs");

const frozen = load();
const ISSUE = Date.UTC(2026, 11, 19, 18); // 23:30 IST
const MIN = 60000;

function line(ms, vis, { wind = "03", temp = "10/09" } = {}) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, "0");
  const valid = `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:00`;
  return `VIDP,${valid},VIDP ${p(d.getUTCDate())}${p(d.getUTCHours())}00Z 270${wind}KT ${vis} BR NSC ${temp} Q1020 NOSIG`;
}

function csv(readings) {
  return "station,valid,metar\n" + readings.map(([h, vis, opts]) => line(ISSUE + h * HOUR, vis, opts)).join("\n") + "\n";
}

const fetchOf = (text, status = 200) => async () => ({ text, status });
const complete = [[-3, "1200"], [-2, "0800"], [-1, "0650"], [0, "0600"]];
const issue = (ledger, text, nowMs = ISSUE + 40 * MIN, deps = {}) =>
  run(ledger, ISSUE, { frozen, fetchText: fetchOf(text), nowMs, ...deps });

test("complete current reports: Cedar permits and the forecast is released", async () => {
  const { ledger, record } = await issue(null, csv(complete));
  assert.equal(record.decision.released, true);
  assert.ok(record.decision.probability > 0 && record.decision.probability < 1);
  assert.deepEqual(record.decision.cedar.traces.map(t => t.decision), ["Allow", "Allow", "Allow"]);
  assert.equal(record.issue_utc, "2026-12-19T18:00:00Z");
  assert.equal(record.target_utc, "2026-12-19T20:00:00Z");
  assert.equal(record.model_sha256, "05e337902a680631569562de59e910dc78021b1041ad3eb50a547c5a10c27b59");
  assert.equal(record.verification.status, "pending");
  checkLedger(ledger);
});

test("missing observation: Cedar withholds with MissingObservation and no probability", async () => {
  const { record } = await issue(null, csv(complete.filter(([h]) => h !== -1)));
  assert.equal(record.decision.released, false);
  assert.equal(record.decision.withheld_by, "cedar");
  assert.equal(record.decision.probability, null);
  assert.match(record.decision.reason, /missing/);
  const show = record.decision.cedar.traces.find(t => t.action === "ShowForecast");
  assert.deepEqual(show.determining_rules, ["MissingObservation"]);
});

test("stale run: more than 90 minutes after the issue hour never issues a forecast", async () => {
  const { record } = await issue(null, csv(complete), ISSUE + 91 * MIN);
  assert.equal(record.decision.released, false);
  assert.equal(record.decision.withheld_by, "pipeline");
  assert.deepEqual(record.inputs, { history: [], features: null });
});

test("reports after the issue time are never used as inputs", async () => {
  const plain = (await issue(null, csv(complete))).record;
  const leaky = (await issue(null, csv([...complete, [1, "0400"], [2, "0200"]]))).record;
  assert.equal(leaky.input_digest, plain.input_digest);
  assert.equal(leaky.decision.probability, plain.decision.probability);
});

test("invalid source data: bad header and HTTP errors become pipeline abstentions", async () => {
  for (const [text, status] of [["date,metar\nx,y\n", 200], [csv(complete), 503]]) {
    const { record } = await run(null, ISSUE, { frozen, fetchText: fetchOf(text, status), nowMs: ISSUE + 40 * MIN });
    assert.equal(record.decision.released, false);
    assert.equal(record.decision.withheld_by, "pipeline");
    assert.ok(record.source.error);
  }
});

test("Cedar denial: inputs outside the fitted range are withheld by OutOfRange", async () => {
  const windUpper = frozen.model.transform.upper[4];
  const wind = String(Math.ceil(windUpper) + 5).padStart(2, "0");
  const { record } = await issue(null, csv(complete.map(([h, v]) => [h, v, h === 0 ? { wind } : {}])));
  assert.equal(record.decision.released, false);
  const show = record.decision.cedar.traces.find(t => t.action === "ShowForecast");
  assert.ok(show.determining_rules.includes("OutOfRange"));
});

test("diagnostic errors reject even an apparent Allow, and a Cedar failure fails closed", async () => {
  const allowWithError = () => [{
    EvaluateModel: true, ReleaseModel: true, ShowForecast: true, permitted: true, support: 159,
    version: "whiteout-replay-policy-v1", diagnostics: ["Evaluation error"],
    traces: ["EvaluateModel", "ReleaseModel", "ShowForecast"].map(action =>
      ({ action, decision: "Allow", determining_rules: [], errors: ["Evaluation error"] })),
  }];
  const throwing = () => { throw new Error("wasm failure"); };
  for (const evaluate of [allowWithError, throwing]) {
    const { record } = await issue(null, csv(complete), undefined, { frozen: { ...frozen, evaluate } });
    assert.equal(record.decision.released, false);
    assert.equal(record.decision.probability, null);
    assert.equal(record.decision.withheld_by, "cedar");
  }
});

test("ledger verification mismatch: a tampered record stops the run", async () => {
  const { ledger } = await issue(null, csv(complete));
  const tampered = JSON.parse(JSON.stringify(ledger));
  tampered.records[0].decision.probability = 0.99;
  assert.throws(() => checkLedger(tampered), /verification mismatch/);
  await assert.rejects(issue(tampered, csv(complete)), /verification mismatch/);
  const relinked = JSON.parse(JSON.stringify(ledger));
  relinked.records[0].prev_hash = "0".repeat(64);
  assert.throws(() => checkLedger(relinked), /verification mismatch/);
});

test("same issue hour twice records one entry", async () => {
  const first = await issue(null, csv(complete));
  const second = await issue(first.ledger, csv(complete), ISSUE + 50 * MIN);
  assert.equal(second.issued, false);
  assert.equal(second.ledger.records.length, 1);
});

test("an hourly retry crossing midnight keeps the scheduled issue and writes once", async context => {
  context.mock.method(globalThis, "fetch", async () => new Response(csv(complete)));
  let ledger = null;
  const store = { read: async () => ledger, write: async value => { ledger = value; } };
  const t = Date.UTC(2026, 11, 19, 23);
  const invoke = nowMs => execute({
    store, nowMs, trigger: "scheduled", scheduledTime: "2026-12-19T23:40:00Z",
  });
  assert.equal((await invoke(t + 40 * MIN)).issue_utc, "2026-12-19T23:00:00Z");
  assert.equal((await invoke(t + 65 * MIN)).issued, false);
  assert.equal(ledger.records.length, 1);
});

test("a scheduled invocation without an original timestamp fails before accessing storage", async () => {
  await assert.rejects(handler({}), /Missing or invalid scheduled time/);
  await assert.rejects(handler({ scheduledTime: "<aws.scheduler.scheduled-time>" }), /Missing or invalid scheduled time/);
});

test("one hourly run verifies every due exact target and leaves a younger issue pending", async () => {
  let ledger = null;
  const t = ISSUE;
  for (const h of [0, 1, 2]) {
    ({ ledger } = await run(ledger, t + h * HOUR, {
      frozen, fetchText: fetchOf(csv(complete)), nowMs: t + h * HOUR + 40 * MIN,
    }));
  }
  const previousHashes = ledger.records.map(r => r.record_hash);
  const result = await run(ledger, t + 3 * HOUR, {
    frozen, fetchText: fetchOf(csv([...complete.filter(([h]) => h !== 0),
      [0, "0600"], [2, "0250"], [3, "0900"]])),
    nowMs: t + 3 * HOUR + 40 * MIN,
  });
  assert.equal(result.verified, 2);
  assert.deepEqual(result.ledger.records.map(r => [
    r.verification.status, r.verification.target_metres,
  ]), [["verified", 250], ["verified", 900], ["pending", undefined], ["pending", undefined]]);
  assert.deepEqual(result.ledger.records.slice(0, 3).map(r => r.record_hash), previousHashes);
  checkLedger(result.ledger);
});

test("verification uses the exact target report, is write-once, and flags later disagreement", async () => {
  const { ledger } = await issue(null, csv(complete));
  const later = ISSUE + 2 * HOUR + 40 * MIN;
  const withTarget = csv([...complete, [2, "0250"]]);
  const v1 = await run(ledger, ISSUE, { frozen, fetchText: fetchOf(withTarget), nowMs: later });
  const v = v1.ledger.records[0].verification;
  assert.equal(v.status, "verified");
  assert.equal(v.target_metres, 250);
  assert.equal(v.below_500, true);
  assert.equal(v.outcome, v1.ledger.records[0].decision.alert === 1 ? "alert_low_observed" : "miss");
  const changed = csv([...complete, [2, "0900"]]);
  const v2 = await run(v1.ledger, ISSUE, { frozen, fetchText: fetchOf(changed), nowMs: later + HOUR });
  assert.equal(v2.ledger.records[0].verification.target_metres, 250);
  assert.equal(v2.ledger.records[0].verification.conflict.source_metres, 900);
  checkLedger(v2.ledger);
});

test("a missing target is never replaced by a nearby report", async () => {
  const { ledger } = await issue(null, csv(complete));
  const nearby = csv([...complete, [1, "0300"], [3, "0200"]]);
  const early = await run(ledger, ISSUE, { frozen, fetchText: fetchOf(nearby), nowMs: ISSUE + 3 * HOUR });
  assert.equal(early.ledger.records[0].verification.status, "pending");
  const late = await run(ledger, ISSUE, { frozen, fetchText: fetchOf(nearby), nowMs: ISSUE + 15 * HOUR });
  assert.equal(late.ledger.records[0].verification.status, "unavailable");
  assert.equal(late.ledger.records[0].verification.target_metres, undefined);
});

test("Cedar denial: a probability within 10 per thousand of the cutoff is withheld", async () => {
  const { record } = await issue(null, csv(complete.map(([h, v]) => [h, v, { temp: "10/07" }])));
  assert.equal(record.decision.released, false);
  const show = record.decision.cedar.traces.find(t => t.action === "ShowForecast");
  assert.deepEqual(show.determining_rules, ["ProbabilityBand"]);
});
