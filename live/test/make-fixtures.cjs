"use strict";
// Build labelled ledger fixtures with the real pipeline code and a synthetic source.
// Usage: node live/test/make-fixtures.cjs <out-dir> <now-ms>
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../frozen.cjs");
const { run, HOUR } = require("../core.cjs");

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
  // Latest 18:00 UTC (23:30 IST) at least 40 minutes before now: the scheduled issue hour.
  let today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate(), 18);
  if (today + 40 * 60000 > now) today -= 24 * HOUR;
  const d2 = today - 24 * HOUR, d3 = today - 48 * HOUR;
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
  const withheld = (await run(history, today, { frozen, fetchText: source(fog(today).slice(1)), nowMs: today + 40 * 60000 })).ledger;
  write("withheld", withheld);
  const tampered = JSON.parse(JSON.stringify(released));
  tampered.records.at(-1).decision.probability = 0.99;
  write("tampered", tampered);
}

fs.mkdirSync(out, { recursive: true });
build().catch(error => { console.error(error); process.exit(1); });
