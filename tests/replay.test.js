const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

for (const name of ["model.js", "replay.js"]) {
  vm.runInThisContext(readFileSync(join(__dirname, "../web", name), "utf8"));
}

const digest = text => createHash("sha256").update(text).digest("hex");
const model = JSON.stringify({
  schema: "whiteout-browser-model-v1", model_id: "a".repeat(64),
  features: ["visibility_m", "visibility_change_1h_m", "visibility_change_3h_m",
    "visibility_below_50", "visibility_capped", "temperature_dewpoint_spread_c",
    "wind_kt", "ist_hour_sin", "ist_hour_cos"],
  transform: {
    medians: Array(9).fill(0), mean: Array(9).fill(0), scale: Array(9).fill(1),
    lower: Array(5).fill(-1000), upper: Array(5).fill(1000),
  },
  logistic: { coefficients: Array(9).fill(0), intercept: 0 },
  sigmoid: { a: -1, b: 0 },
  policy: { version: "whiteout-replay-policy-v1", gate_outcome: "AMBIGUOUS",
    band_permille: 10, minimum_bin_support: 30, bin_edges_permille: [100, 300],
    tuning_bin_support: [50, 50, 50], cutoff_permille: 300 },
});
const first = "2024-12-28T18:00:00Z";
const next = "2024-12-28T19:00:00Z";
const input = JSON.stringify({
  issue: first,
  history: Array.from({ length: 9 }, (_, index) => ({
    issue: "2024-12-28T" + (10 + index) + ":00:00Z", metres: 800, low: false, high: false,
  })),
  features: [800, 0, 0, 0, 0, 1, 2, -0.258819, 0.965926],
});
const second = JSON.stringify({ issue: next, features: null, history: [
  ...JSON.parse(input).history.slice(1), { issue: next, metres: null, low: false, high: false },
] });
const assets = {
  "model.json": model,
  "manifest.json": JSON.stringify({
    modelId: "a".repeat(64), modelHash: digest(model),
    issues: [{ issue: first, digest: digest(input) }, { issue: next, digest: digest(second) }],
  }),
  "issues/2024122818.json": input,
  "issues/2024122819.json": second,
  "truth/2024122818.json": JSON.stringify({
    issue: "2024-12-28T20:00:00Z", metres: 500, low: false, high: false,
  }),
};
const requests = [];
let pending;
globalThis.fetch = async path => {
  requests.push(path);
  if (pending?.path === path) await pending.promise;
  return new Response(assets[path], { status: path in assets ? 200 : 404 });
};
const permit = async () => ({ ReleaseModel: true, ShowForecast: true, diagnostics: [] });

async function seal() {
  const replay = await WhiteoutReplay.open({ authorize: permit });
  const point = await replay.seek(first);
  assert.equal(point.digest, digest(input));
  assert.equal(await replay.reveal(null), null);
  const receipt = await replay.commit();
  assert.equal(receipt.issue, first);
  assert.equal(receipt.digest, point.digest);
  assert.equal(receipt.modelId, "a".repeat(64));
  assert.ok(receipt.run);
  assert.equal(receipt.decision.probability, 0.5);
  assert.ok(Object.isFrozen(receipt) && Object.isFrozen(receipt.decision));
  assert.equal(await replay.reveal({ ...receipt }), null);
  assert.equal(requests.some(path => path.startsWith("truth/")), false);
  assert.equal((await replay.reveal(receipt)).metres, 500);
  const loading = replay.seek(next);
  assert.equal(replay.receipt, null);
  await loading;
  assert.equal((await replay.commit()).decision.probability, null);
  await replay.seek(first);
  assert.notEqual((await replay.commit()).run, receipt.run);
  assert.equal(await replay.reveal(receipt), null);
  replay.reset();
  assert.equal(replay.receipt, null);
  assert.equal(requests.filter(path => path.startsWith("truth/")).length, 1);
}

async function deny() {
  for (const authorize of [
    undefined, async () => { throw Error("0.5"); },
    async () => ({ ReleaseModel: true, ShowForecast: false, diagnostics: [], reason: "0.5" }),
    async () => ({ ReleaseModel: false, ShowForecast: true, diagnostics: [] }),
    async () => ({ ReleaseModel: true, ShowForecast: true, diagnostics: ["error"] }),
    async () => ({ ReleaseModel: "true", ShowForecast: true, diagnostics: [] }),
  ]) {
    const replay = await WhiteoutReplay.open({ authorize });
    await replay.seek(first);
    const receipt = await replay.commit();
    assert.deepEqual(Object.keys(receipt.decision).sort(), ["probability", "reason"]);
    assert.equal(receipt.decision.probability, null);
    assert.ok(receipt.decision.reason);
    assert.ok(!JSON.stringify(receipt).includes("0.5"));
    assert.equal((await replay.reveal(receipt)).metres, 500);
  }
  const replay = await WhiteoutReplay.open({ authorize: permit });
  assets["issues/2024122818.json"] = second;
  await assert.rejects(replay.seek(first));
  assert.equal(await replay.commit(), null);
  assets["model.json"] = model + " ";
  await assert.rejects(WhiteoutReplay.open({ authorize: permit }));
}

async function race() {
  const authorizing = Promise.withResolvers();
  const replay = await WhiteoutReplay.open({ authorize: () => authorizing.promise });
  pending = { path: "issues/2024122818.json", ...Promise.withResolvers() };
  const stale = replay.seek(first);
  await replay.seek(next);
  pending.resolve();
  assert.equal(await stale, null);
  await replay.seek(first);
  const committing = replay.commit();
  replay.reset();
  authorizing.resolve(await permit());
  assert.equal(await committing, null);
  assert.equal(replay.receipt, null);
  await replay.seek(first);
  const receipt = await replay.commit();
  pending = { path: "truth/2024122818.json", ...Promise.withResolvers() };
  const revealing = replay.reveal(receipt);
  await replay.seek(next);
  pending.resolve();
  assert.equal(await revealing, null);
}

async function weak() {
  const decisions = [];
  const authorize = async context => {
    decisions.push(context);
    return permit();
  };
  const replay = await WhiteoutReplay.open({ authorize });
  await replay.seek(next);
  assert.equal((await replay.commit()).decision.probability, null);
  assert.equal(decisions[0]?.features, null);
  assert.equal(decisions[0].score.alert, -1);
  const outOfRange = JSON.parse(input);
  outOfRange.features[5] = 1001;
  const raw = JSON.stringify(outOfRange);
  const manifest = JSON.parse(assets["manifest.json"]);
  manifest.issues[0].digest = digest(raw);
  assets["manifest.json"] = JSON.stringify(manifest);
  assets["issues/2024122818.json"] = raw;
  const another = await WhiteoutReplay.open({ authorize });
  await another.seek(first);
  assert.equal((await another.commit()).decision.probability, null);
  assert.deepEqual(decisions[1]?.features, outOfRange.features);
  assert.equal(decisions[1].score.alert, -1);
}

async function invalid() {
  const replay = await WhiteoutReplay.open();
  await replay.seek(first);
  const receipt = await replay.commit();
  const path = "truth/2024122818.json";
  const actual = JSON.parse(assets[path]);
  for (const bad of [{ metres: -1 }, { metres: "500" }, { issue: null },
                     { issue: first }, { metres: 10001 }, { low: true }, { high: true }]) {
    assets[path] = JSON.stringify({ ...actual, ...bad });
    assert.deepEqual(await replay.reveal(receipt), { ...actual, metres: null });
  }
  for (const value of [{ metres: 0, low: true }, { metres: 10000, high: true }]) {
    assets[path] = JSON.stringify({ ...actual, ...value });
    assert.deepEqual(await replay.reveal(receipt), { ...actual, ...value });
  }
}

async function mixed() {
  for (const saved of [false, undefined]) {
    const manifest = JSON.parse(assets["manifest.json"]);
    manifest.saved = saved;
    const payload = JSON.stringify({ ...JSON.parse(input), recorded: null });
    manifest.issues[0].digest = digest(payload);
    assets["manifest.json"] = JSON.stringify(manifest);
    assets["issues/2024122818.json"] = payload;
    const replay = await WhiteoutReplay.open({ authorize: permit });
    await assert.rejects(replay.seek(first));
    assert.equal(await replay.commit(), null);
  }
}

({ seal, deny, race, weak, invalid, mixed })[process.argv[2]]().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
