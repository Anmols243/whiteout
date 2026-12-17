// One isolated WASM instance per batch. No policy or model data from the input rows.
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const cedar = require("../local/cedar/node_modules/@cedar-policy/cedar-wasm/nodejs");
const { compile } = require("../web/cedar.js");

const { manifest, policy, model, contexts, minimum } = JSON.parse(fs.readFileSync(0, "utf8"));
const digest = raw => createHash("sha256").update(raw).digest("hex");
if (digest(model) !== manifest.modelHash || digest(policy) !== manifest.policyHash) {
  throw new Error("Unexpected model or policy");
}
const evaluate = compile(cedar, manifest, JSON.parse(policy), JSON.parse(model));
process.stdout.write(JSON.stringify(evaluate(contexts, minimum)));
