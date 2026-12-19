"use strict";
// Live issue, verification and hash-chained ledger for the frozen Whiteout model.
// Nothing here fits, tunes or changes the model, cutoff or policy.

const { sha256 } = require("./frozen.cjs");
const { parseCsv } = require("./metar.cjs");

const HOUR = 3600000;
const MINUTE = 60000;
const IST = 330 * MINUTE;
const HORIZON = 2 * HOUR;
const THRESHOLD_M = 500;
const LATE_AFTER = 90 * MINUTE;          // no forecast issued more than 90 min after its issue hour
const VERIFY_AFTER = 30 * MINUTE;        // wait for the target report to reach the archive
const UNAVAILABLE_AFTER = 12 * HOUR;     // then record the target as unavailable, never substitute
const LEDGER_SCHEMA = "whiteout-live-ledger-v1";
const RECORD_SCHEMA = "whiteout-live-record-v1";
const SOURCE = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py";
const DISCLAIMER = "Experimental research ledger. The frozen historical model is applied to current " +
  "Delhi IGI (VIDP) reports. Not a forecast service, and not aviation, safety, travel or flight advice.";
const ATTRIBUTION = "Observations: Iowa Environmental Mesonet, Iowa State University, VIDP METAR archive.";

const iso = ms => new Date(ms).toISOString().replace(".000Z", "Z");

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  }
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Non-finite number in ledger");
  return JSON.stringify(value);
}
const digest = value => sha256(canonical(value) + "\n");

function sourceUrl(fromMs, toMs) {
  const a = new Date(fromMs), b = new Date(toMs + 24 * HOUR);
  const q = new URLSearchParams({
    station: "VIDP", data: "metar",
    year1: a.getUTCFullYear(), month1: a.getUTCMonth() + 1, day1: a.getUTCDate(),
    year2: b.getUTCFullYear(), month2: b.getUTCMonth() + 1, day2: b.getUTCDate(),
    tz: "Etc/UTC", format: "onlycomma", latlon: "no", elev: "no", missing: "M",
    trace: "T", direct: "no", report_type: 3,
  });
  return SOURCE + "?" + q;
}

// Same features, order and IST hour encoding as whiteout/features.py features_at.
function features(observations, t) {
  const r = [0, 1, 2, 3].map(h => observations.get(t - h * HOUR));
  if (r.includes(undefined)) return null;
  const angle = 2 * Math.PI * new Date(t + IST).getUTCHours() / 24;
  return [
    r[0].visibility, r[0].visibility - r[1].visibility, r[0].visibility - r[3].visibility,
    r[0].low ? 1 : 0, r[0].high ? 1 : 0, r[0].spread, r[0].wind, Math.sin(angle), Math.cos(angle),
  ];
}

const reading = (t, o) => ({ issue: iso(t), metres: o ? o.visibility : null, low: o ? o.low : false, high: o ? o.high : false });

const REASONS = {
  MissingObservation: "A required hourly report (issue hour or one of the three before it) is missing.",
  StaleObservation: "A required report is out of sequence.",
  OutOfRange: "The inputs fall outside the range the model was fitted on.",
  LowBinSupport: "Too few tuning examples support this probability level.",
  ProbabilityBand: "The probability is within 10 per thousand of the fixed cutoff.",
  WrongModelVersion: "The model version does not match the release.",
};

function withheld(by, reason, cedar = null) {
  return { released: false, withheld_by: by, reason, probability: null, permille: null, alert: null, cedar };
}

/** Decide one issue hour from already parsed observations. Pure apart from Cedar. */
function decide(frozen, observations, issueMs) {
  const usable = new Map([...observations].filter(([ms]) => ms <= issueMs)); // never read past the issue time
  const history = [3, 2, 1, 0].map(h => reading(issueMs - h * HOUR, usable.get(issueMs - h * HOUR)));
  const input = features(usable, issueMs);
  const score = input ? frozen.scorer.score(input) : { probability: null, permille: null, alert: -1 };
  const inputs = { history, features: input };
  let result;
  try {
    [result] = frozen.evaluate([{ issue: iso(issueMs), history, features: input,
      score: { ...score }, modelId: frozen.identity.model_id }]);
  } catch {
    result = null;
  }
  if (!result) return { inputs, decision: withheld("cedar", "Cedar authorization was unavailable.") };
  const cedar = {
    permitted: result.permitted === true,
    diagnostics: result.diagnostics,
    traces: result.traces.map(t => ({ action: t.action, decision: t.decision, determining_rules: t.determining_rules, errors: t.errors })),
  };
  const permitted = result.ReleaseModel === true && result.ShowForecast === true && result.permitted === true &&
    Array.isArray(result.diagnostics) && result.diagnostics.length === 0;
  if (Array.isArray(result.diagnostics) && result.diagnostics.length) {
    return { inputs, decision: withheld("cedar", "Cedar reported an evaluation error, so the forecast is withheld.", cedar) };
  }
  if (!permitted) {
    const rules = result.traces.flatMap(t => (t.decision === "Deny" ? t.determining_rules : []));
    const reason = rules.map(id => REASONS[id]).filter(Boolean)[0] || "Forecast authorization was denied.";
    return { inputs, decision: withheld("cedar", reason, cedar) };
  }
  const { probability, permille, alert } = score;
  if (!Number.isFinite(probability) || probability < 0 || probability > 1 || (alert !== 0 && alert !== 1)) {
    return { inputs, decision: withheld("model", "This hour falls outside the model's evidence rules.", cedar) };
  }
  return { inputs, decision: { released: true, withheld_by: null, reason: "", probability, permille, alert, cedar } };
}

function emptyLedger() {
  return { schema: LEDGER_SCHEMA, disclaimer: DISCLAIMER, attribution: ATTRIBUTION, records: [] };
}

function recordHash(record) {
  const { record_hash, verification, ...body } = record;
  return digest(body);
}

/** Throw unless every record hash, sequence number and back-link is intact. */
function checkLedger(ledger) {
  if (!ledger || ledger.schema !== LEDGER_SCHEMA || !Array.isArray(ledger.records)) {
    throw new Error("Ledger verification mismatch: unexpected ledger format");
  }
  let prev = null;
  ledger.records.forEach((record, i) => {
    if (record.schema !== RECORD_SCHEMA || record.seq !== i || record.prev_hash !== prev ||
        record.record_hash !== recordHash(record) || record.input_digest !== digest(record.inputs)) {
      throw new Error("Ledger verification mismatch at record " + i);
    }
    prev = record.record_hash;
  });
  return ledger;
}

function appendRecord(ledger, body) {
  const prev = ledger.records.at(-1);
  const record = { schema: RECORD_SCHEMA, seq: ledger.records.length, prev_hash: prev ? prev.record_hash : null, ...body };
  record.input_digest = digest(record.inputs);
  record.record_hash = recordHash(record);
  record.verification = { status: "pending" };
  ledger.records.push(record);
  return record;
}

function outcome(decision, low) {
  if (!decision.released) return low ? "withheld_low_observed" : "withheld";
  if (decision.alert === 1) return low ? "alert_low_observed" : "false_alert";
  return low ? "miss" : "no_alert_none_observed";
}

/** Fill pending verifications from exact-time target reports. Write once; flag later disagreements. */
function verify(ledger, observations, runMs) {
  let changed = 0;
  for (const record of ledger.records) {
    const target = Date.parse(record.target_utc);
    const v = record.verification;
    const seen = observations.get(target);
    if (v.status === "verified") {
      if (seen && seen.visibility !== v.target_metres && !v.conflict) {
        v.conflict = { source_metres: seen.visibility, checked_utc: iso(runMs) };
        changed++;
      }
      continue;
    }
    if (v.status !== "pending" || runMs < target + VERIFY_AFTER) continue;
    if (seen) {
      const low = seen.visibility < THRESHOLD_M;
      record.verification = { status: "verified", target_metres: seen.visibility, target_low: seen.low,
        target_high: seen.high, below_500: low, outcome: outcome(record.decision, low), checked_utc: iso(runMs) };
      changed++;
    } else if (runMs >= target + UNAVAILABLE_AFTER) {
      record.verification = { status: "unavailable", reason: "No valid report at exactly the target time.", checked_utc: iso(runMs) };
      changed++;
    }
  }
  return changed;
}

/**
 * One scheduled run: issue for issueMs (unless already recorded), then verify pending records.
 * deps: { frozen, fetchText(url) -> {text, status}, nowMs, trigger }
 */
async function run(ledgerIn, issueMs, { frozen, fetchText, nowMs, trigger = "scheduled" }) {
  const ledger = checkLedger(ledgerIn ? JSON.parse(JSON.stringify(ledgerIn)) : emptyLedger());
  if (issueMs % HOUR !== 0) throw new Error("Issue time must be on the hour (UTC)");
  const pending = ledger.records.filter(r => r.verification.status === "pending").map(r => Date.parse(r.issue_utc));
  const from = Math.min(issueMs - 4 * HOUR, ...pending);
  const url = sourceUrl(from, nowMs);
  const source = { url, retrieved_utc: iso(nowMs), sha256: null, latest_report_utc: null, counts: null };
  let parsed = null;
  try {
    const { text, status } = await fetchText(url);
    if (status !== 200) throw new Error("HTTP " + status);
    source.sha256 = sha256(text);
    parsed = parseCsv(text);
    source.latest_report_utc = parsed.latestReport === null ? null : iso(parsed.latestReport);
    source.counts = parsed.counts;
  } catch (error) {
    source.error = String(error.message || error).slice(0, 120);
  }

  let record = ledger.records.find(r => r.issue_utc === iso(issueMs)) || null;
  let issued = false;
  if (!record) {
    const base = { issue_utc: iso(issueMs), target_utc: iso(issueMs + HORIZON), run_utc: iso(nowMs), trigger,
      source, ...frozen.identity };
    if (nowMs < issueMs || nowMs - issueMs > LATE_AFTER) {
      record = appendRecord(ledger, { ...base, inputs: { history: [], features: null },
        decision: withheld("pipeline", "The run was outside the 90-minute issue window, so no forecast was issued.") });
    } else if (!parsed) {
      record = appendRecord(ledger, { ...base, inputs: { history: [], features: null },
        decision: withheld("pipeline", "The observation source was unavailable or invalid.") });
    } else {
      const { inputs, decision } = decide(frozen, parsed.observations, issueMs);
      record = appendRecord(ledger, { ...base, inputs, decision });
    }
    issued = true;
  }
  const verified = parsed ? verify(ledger, parsed.observations, nowMs) : 0;
  ledger.updated_utc = iso(nowMs);
  checkLedger(ledger);
  return { ledger, record, issued, verified };
}

module.exports = {
  HOUR, IST, LEDGER_SCHEMA, RECORD_SCHEMA, canonical, digest, sourceUrl, features, decide,
  emptyLedger, checkLedger, appendRecord, verify, run, iso,
};
