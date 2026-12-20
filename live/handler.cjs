"use strict";
// AWS Lambda entry point and local CLI for the hourly Whiteout ledger run.
// Lambda reads LEDGER_BUCKET and LEDGER_KEY. The schedule fires at :40 UTC.
//   Local:   node live/handler.cjs --ledger <file> [--issue 2026-12-19T18:00:00Z] [--trigger manual]

const path = require("node:path");
const { load } = require("./frozen.cjs");
const { run, HOUR, iso } = require("./core.cjs");
const { fileStore, s3Store } = require("./store.cjs");

const USER_AGENT = "whiteout-live/1 (research ledger; one request per hourly run)";

async function fetchText(url) {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
  return { status: response.status, text: await response.text() };
}

let frozen;

async function execute({ store, issue, scheduledTime, trigger, nowMs = Date.now() }) {
  const scheduleMs = scheduledTime === undefined ? nowMs : Date.parse(scheduledTime);
  const issueMs = issue ? Date.parse(issue) : Math.floor(scheduleMs / HOUR) * HOUR;
  if (!Number.isFinite(issueMs)) throw new Error("Invalid issue time");
  frozen ??= load(process.env.WHITEOUT_ROOT || path.resolve(__dirname, ".."));
  const before = await store.read();
  const { ledger, record, issued, verified } = await run(before, issueMs, { frozen, fetchText, nowMs, trigger });
  if (issued || verified) await store.write(ledger);
  const d = record.decision;
  return {
    issue_utc: record.issue_utc, issued, verified, records: ledger.records.length,
    released: d.released, probability: d.probability, alert: d.alert, withheld_by: d.withheld_by, reason: d.reason,
    latest_report_utc: record.source.latest_report_utc, run_utc: iso(nowMs),
  };
}

exports.handler = async (event = {}) => {
  if (!event.manual && (typeof event.scheduledTime !== "string" || !Number.isFinite(Date.parse(event.scheduledTime)))) {
    throw new Error("Missing or invalid scheduled time");
  }
  const store = s3Store(process.env.LEDGER_BUCKET, process.env.LEDGER_KEY || "live/ledger.json");
  // Scheduled runs never accept an issue override; manual runs may only name a recent hour.
  const summary = await execute({ store, issue: event.manual ? event.issue : undefined,
    scheduledTime: event.manual ? undefined : event.scheduledTime,
    trigger: event.manual ? "manual" : "scheduled" });
  console.log(JSON.stringify(summary));
  return summary;
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const file = option("--ledger");
  if (!file) {
    console.error("Usage: node live/handler.cjs --ledger <file> [--issue <UTC hour>] [--trigger manual]");
    process.exit(2);
  }
  execute({ store: fileStore(path.resolve(file)), issue: option("--issue"), trigger: option("--trigger") || "manual" })
    .then(summary => console.log(JSON.stringify(summary, null, 1)))
    .catch(error => { console.error(error.message); process.exit(1); });
}

module.exports.execute = execute;
