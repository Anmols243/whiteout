const { test } = require("node:test");
const assert = require("node:assert/strict");

test("the real WASM engine allows boundary values and denies out-of-range integers", () => {
  const { probe } = require("./cedar.cjs");
  const evidence = probe();
  assert.match(evidence.engine, /^\d+\.\d+/);
  assert.deepEqual(evidence.integer, { "-1": "deny", 0: "allow", 1000: "allow", 1001: "deny" });
});

test("the real WASM engine compares decimals and rejects a fractional JSON number", () => {
  const { probe } = require("./cedar.cjs");
  assert.deepEqual(probe().decimal, { boundary: "allow", below: "deny", raw: "rejected" });
});

test("an engine Allow with a policy error is withheld", () => {
  const { probe } = require("./cedar.cjs");
  const { diagnostics } = probe();
  assert.equal(diagnostics.engineDecision, "allow");
  assert.ok(diagnostics.errorCount > 0);
  assert.equal(diagnostics.release, "withhold");
});
