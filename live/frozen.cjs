"use strict";
// Load the frozen model, the frozen Cedar bundle and the frozen browser scorer.
// Every file is checked against the digests pinned at the release freeze.
// A mismatch throws: the live job never runs with anything else.

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const PINNED = Object.freeze({
  model: "05e337902a680631569562de59e910dc78021b1041ad3eb50a547c5a10c27b59",
  policy: "beee6348c5d7debae476d7972d7accbb6957872d6f268ff6920731eb2039f5e2",
  // web/model.js with LF line endings, as recorded in the Phase 3 freeze.
  scorer: "ceafbdb47fd9dda37ac24e90d70cb7926bf742c675f584848845f41d4428cba9",
  wasm: "158c806ecb03dc28d9c04fe71a5928302bfef9a1719ac9b5e0d1d011c11cda07",
});
const VERSION = "whiteout-replay-policy-v1";

const sha256 = data => createHash("sha256").update(data).digest("hex");

function pinned(file, expected, { text = false } = {}) {
  let data = fs.readFileSync(file);
  if (text) data = Buffer.from(data.toString("utf8").replace(/\r\n/g, "\n"));
  if (sha256(data) !== expected) throw new Error("Frozen asset digest mismatch: " + path.basename(file));
  return data;
}

function load(root = path.resolve(__dirname, "..")) {
  const modelBytes = pinned(path.join(root, "release/frozen/model.json"), PINNED.model);
  const policyBytes = pinned(path.join(root, "release/frozen/policy.json"), PINNED.policy);
  const scorer = pinned(path.join(root, "web/model.js"), PINNED.scorer, { text: true }).toString("utf8");
  const wasmDir = path.dirname(require.resolve("@cedar-policy/cedar-wasm/nodejs"));
  pinned(path.join(wasmDir, "cedar_wasm_bg.wasm"), PINNED.wasm);

  const model = JSON.parse(modelBytes);
  const config = JSON.parse(policyBytes);
  if (config.wasmHash !== PINNED.wasm || config.version !== VERSION || config.verified !== true) {
    throw new Error("Frozen Cedar bundle does not match the release");
  }
  const WhiteoutModel = vm.runInNewContext(scorer + "\nWhiteoutModel;", {}, { filename: "web/model.js" });
  const scorerInstance = WhiteoutModel.parse(modelBytes.toString("utf8"));
  const cedar = require("@cedar-policy/cedar-wasm/nodejs");
  const { compile } = require(path.join(root, "web/cedar.js"));
  const manifest = { modelId: model.model_id, modelHash: PINNED.model, version: VERSION };
  const evaluate = compile(cedar, manifest, config, model);
  return Object.freeze({
    model, scorer: scorerInstance, evaluate,
    identity: Object.freeze({
      model_id: model.model_id, model_sha256: PINNED.model,
      policy_version: VERSION, policy_sha256: PINNED.policy,
      cedar_version: cedar.getCedarVersion(), wasm_sha256: PINNED.wasm,
    }),
  });
}

module.exports = { load, sha256, PINNED, VERSION };
