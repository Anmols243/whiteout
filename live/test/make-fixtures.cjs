"use strict";
// Build labelled ledger fixtures with the real pipeline code and a synthetic source.
// Usage: node live/test/make-fixtures.cjs <out-dir> <now-ms>
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../frozen.cjs");
const { run, HOUR, digest, checkLedger } = require("../core.cjs");

const frozen = load();
const [out, nowArg] = process.argv.slice(2);
const now = Number(nowArg);
const p = n => String(n).padStart(2, "0");
function line(ms, vis, temp = "10/09") {
  const d = new Date(ms);
  return `VIDP,${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:00,` +
    `VIDP ${p(d.getUTCDate())}${p(d.getUTCHours())}00Z 27003KT ${vis} BR NSC ${temp} Q1020 NOSIG`;
}
const source = rows => async () => ({ status: 200, text: "station,valid,metar\n" + rows.join("\n") + "\n" });
const fog = (t, temp) => [line(t - 3 * HOUR, "1200", temp), line(t - 2 * HOUR, "0800", temp),
  line(t - HOUR, "0650", temp), line(t, "0600", temp)];

async function build() {
  const today = Math.floor((now - 40 * 60000) / HOUR) * HOUR;
  const day = 24 * HOUR;
  const d2 = today - day;
  // The frozen model uses issue hour. This fog input alerts at 18:00 UTC.
  const d3 = Math.floor(today / day) * day - 2 * day + 18 * HOUR;
  let ledger = null;
  // Day 3: released alert, verified as a false alert (target 900 m).
  ({ ledger } = await run(ledger, d3, { frozen, fetchText: source(fog(d3)), nowMs: d3 + 40 * 60000 }));
  ({ ledger } = await run(ledger, d3, { frozen, fetchText: source([...fog(d3), line(d3 + 2 * HOUR, "0900")]), nowMs: d3 + 3 * HOUR }));
  // Day 2: missing report, Cedar withholds; target later low.
  const gap = fog(d2).filter((_, i) => i !== 2);
  ({ ledger } = await run(ledger, d2, { frozen, fetchText: source(gap), nowMs: d2 + 40 * 60000 }));
  ({ ledger } = await run(ledger, d2, { frozen, fetchText: source([...gap, line(d2 + 2 * HOUR, "0200")]), nowMs: d2 + 3 * HOUR }));
  const history = ledger;
  const write = (name, value) => fs.writeFileSync(path.join(out, name + ".json"), JSON.stringify(value, null, 1) + "\n");
  write("stale", history);                                        // newest entry 2 days old
  const released = (await run(history, today, { frozen, fetchText: source(fog(today)), nowMs: today + 40 * 60000 })).ledger;
  write("released", released);
  const limits = ["0000", "9999", "0600", "0600"].map((vis, i) => line(today - (3 - i) * HOUR, vis));
  write("limits", (await run(null, today, { frozen, fetchText: source(limits), nowMs: now })).ledger);
  write("pipeline", (await run(null, today, {
    frozen, fetchText: async () => { throw new Error("offline"); }, nowMs: today + 40 * 60000,
  })).ledger);
  const older = today - HOUR;
  const delayed = (await run(released, older, {
    frozen, fetchText: source(fog(older)), nowMs: today + 25 * 60000,
  })).ledger;
  write("delayed", delayed);
  const withheld = (await run(history, today, { frozen, fetchText: source(fog(today).slice(1)), nowMs: today + 40 * 60000 })).ledger;
  write("withheld", withheld);
  // Keep the chain valid so the browser must check the authorization itself.
  const corruptions = {
    truthy: c => { c.permitted = "false"; },
    absent: c => { delete c.traces; },
    missing: c => { c.traces = c.traces.filter(t => t.action !== "ReleaseModel"); },
    denial: c => { c.traces.find(t => t.action === "ShowForecast").decision = "Deny"; },
    unnamed: c => { c.traces.find(t => t.action === "ShowForecast").determining_rules = [" "]; },
    diagnostics: c => { c.diagnostics = ["failure"]; },
    errors: c => { c.traces[0].errors = ["failure"]; },
  };
  for (const [key, corrupt] of Object.entries(corruptions)) {
    const malformed = JSON.parse(JSON.stringify(released));
    const record = malformed.records.at(-1);
    corrupt(record.decision.cedar);
    const { record_hash, verification, ...body } = record;
    record.record_hash = digest(body);
    checkLedger(malformed);
    write("invalid-" + key, malformed);
  }
  const tampered = JSON.parse(JSON.stringify(released));
  tampered.records.at(-1).decision.probability = 0.99;
  write("tampered", tampered);
}

fs.mkdirSync(out, { recursive: true });
build().catch(error => { console.error(error); process.exit(1); });
