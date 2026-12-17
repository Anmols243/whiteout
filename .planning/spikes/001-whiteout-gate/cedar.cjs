// Minimal Phase 1 probe. Production replay policy is a later phase.
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const installed = createRequire(resolve("local/cedar/package.json"));
const cedar = installed("@cedar-policy/cedar-wasm/nodejs");

function authorize(context, staticPolicies) {
  return cedar.isAuthorized({
    principal: { type: "Viewer", id: "replay" },
    action: { type: "Action", id: "show" },
    resource: { type: "Forecast", id: "probe" },
    entities: [],
    context,
    policies: { staticPolicies },
  });
}

function decision(answer) {
  return answer.type === "success" ? answer.response.decision : "rejected";
}

function probe() {
  const integerPolicy = "permit(principal, action, resource) when { context.q >= 0 && context.q <= 1000 };";
  const integer = Object.fromEntries([-1, 0, 1000, 1001].map(q => [q, decision(authorize({ q }, integerPolicy))]));
  const decimalPolicy = "permit(principal, action, resource) when { !context.q.lessThan(decimal(\"0.5000\")) };";
  const decimalValue = arg => ({ q: { __extn: { fn: "decimal", arg } } });
  const decimal = {
    boundary: decision(authorize(decimalValue("0.5000"), decimalPolicy)),
    below: decision(authorize(decimalValue("0.4999"), decimalPolicy)),
    raw: decision(authorize({ q: 0.5 }, integerPolicy)),
  };
  const outcome = authorize({ q: 500 }, {
    permitProbe: integerPolicy,
    brokenForbid: "forbid(principal, action, resource) when { context.missing };",
  });
  if (outcome.type !== "success") throw new Error(JSON.stringify(outcome));
  const { decision: engineDecision, diagnostics } = outcome.response;
  const errorCount = diagnostics.errors.length;
  const release = engineDecision === "allow" && errorCount === 0 ? "show" : "withhold";
  return {
    engine: cedar.getCedarVersion(), package: "4.16.0", integer, decimal,
    diagnostics: { engineDecision, errorCount, release },
  };
}

module.exports = { probe };
if (require.main === module) process.stdout.write(JSON.stringify(probe()) + "\n");
