// Live ledger panel. Reads live/ledger.json, checks its hash chain, renders text only.
(() => {
  "use strict";
  const STALE_AFTER = 150 * 60000;
  const el = id => document.getElementById(id);
  const format = fields => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...fields });
  const day = format({ day: "numeric", month: "short" });
  const time = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const stamp = iso => day.format(Date.parse(iso)) + ", " + time.format(Date.parse(iso)) + " IST";
  const clock = iso => time.format(Date.parse(iso)) + " IST";
  const percent = p => (p < 0.001 ? "below 0.1%" : (p * 100).toFixed(1) + "%");
  const metres = v => (v.target_low ? "below 50 m" : (v.target_high ? "10 km or more" : v.target_metres.toLocaleString("en-GB") + " m"));
  const OUTCOMES = {
    alert_low_observed: "Alert, low visibility observed",
    false_alert: "False alert",
    miss: "Miss: low visibility, no alert",
    no_alert_none_observed: "No alert, none observed",
    withheld_low_observed: "Withheld, low visibility observed",
    withheld: "Withheld",
  };

  function canonical(value) {
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
    }
    return JSON.stringify(value);
  }

  async function sha256(text) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  }

  async function intact(ledger) {
    if (ledger?.schema !== "whiteout-live-ledger-v1" || !Array.isArray(ledger.records)) return false;
    let prev = null;
    for (const [i, record] of ledger.records.entries()) {
      const { record_hash, verification, ...body } = record;
      if (record.seq !== i || record.prev_hash !== prev || !verification ||
          record_hash !== await sha256(canonical(body) + "\n") ||
          record.input_digest !== await sha256(canonical(record.inputs) + "\n")) return false;
      prev = record_hash;
    }
    return true;
  }

  function add(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }

  function decisionText(d) {
    if (d.released) return percent(d.probability) + (d.alert === 1 ? " · alert" : " · no alert");
    const rules = (d.cedar?.traces || []).filter(t => t.decision === "Deny").flatMap(t => t.determining_rules);
    return "Withheld" + (rules.length ? " (" + rules.join(", ") + ")" : d.withheld_by === "pipeline" ? " (pipeline)" : "");
  }

  function resultText(record) {
    const v = record.verification;
    if (v.status === "verified") return (OUTCOMES[v.outcome] || v.outcome) + (v.conflict ? " · source later changed" : "");
    if (v.status === "unavailable") return "No report at the target time";
    return "Waiting for the " + clock(record.target_utc) + " report";
  }

  function latest(card, record, now) {
    card.replaceChildren();
    const d = record.decision;
    const stale = now - Date.parse(record.issue_utc) > STALE_AFTER;
    card.dataset.state = stale ? "stale" : d.released ? "released" : "withheld";
    if (stale) add(card, "p", "No new entry since " + stamp(record.issue_utc) + ". The last entry is shown for reference only.", "live-stale");
    add(card, "h3", "Issued " + stamp(record.issue_utc) + " · question: below 500 m at " + clock(record.target_utc) + "?");
    if (d.released) {
      add(card, "p", "Cedar released the forecast: " + percent(d.probability) +
        " chance of visibility below 500 m. " + (d.alert === 1 ? "Low visibility alert at the fixed cutoff." : "No alert at the fixed cutoff."), "live-main");
      // Display needs both ReleaseModel and ShowForecast permits.
      const allowed = d.cedar.traces.filter(t => t.decision === "Allow" && t.action !== "EvaluateModel")
        .flatMap(t => t.determining_rules);
      add(card, "p", "Display permitted by Cedar: " + allowed.join(" and ") + ".");
    } else {
      add(card, "p", "Withheld. " + d.reason, "live-main");
      const denied = (d.cedar?.traces || []).filter(t => t.decision === "Deny").flatMap(t => t.determining_rules);
      add(card, "p", denied.length ? "Denied by " + [...new Set(denied)].join(", ") + "." :
        d.withheld_by === "pipeline" ? "Stopped before scoring by the pipeline's freshness and source checks." : "No forecast was released.");
    }
    const source = record.source;
    add(card, "p", "Latest source report " + (source.latest_report_utc ? stamp(source.latest_report_utc) : "unavailable") +
      " · retrieved " + stamp(source.retrieved_utc) + ".");
    add(card, "p", resultText(record) + ".");
  }

  function rows(tbody, records) {
    tbody.replaceChildren();
    for (const record of records.slice(-14).reverse()) {
      const tr = add(tbody, "tr");
      add(tr, "th", stamp(record.issue_utc)).scope = "row";
      add(tr, "td", decisionText(record.decision)).dataset.label = "Decision";
      const v = record.verification;
      add(tr, "td", v.status === "verified" ? metres(v) : "Not yet").dataset.label = "Observed 2 h later";
      add(tr, "td", resultText(record), v.outcome === "miss" || v.outcome === "false_alert" ? "live-flag" : undefined)
        .dataset.label = "Result";
    }
  }

  async function start() {
    const card = el("today-latest");
    if (!card) return;
    const say = (text, state) => { card.replaceChildren(); add(card, "p", text); card.dataset.state = state; };
    let ledger;
    try {
      const response = await fetch("live/ledger.json", { cache: "no-store" });
      if (!response.ok) throw new Error("unavailable");
      ledger = await response.json();
    } catch {
      say("The live ledger is not published on this host.", "unavailable");
      return;
    }
    try {
      if (!(await intact(ledger))) throw new Error("integrity");
    } catch {
      say("The live ledger failed its integrity check, so no entries are shown.", "invalid");
      return;
    }
    if (!ledger.records.length) {
      say("The live ledger has no entries yet.", "empty");
      return;
    }
    // Retries can append an older issue, so sort only after checking the append-order chain.
    const issues = [...ledger.records].sort((a, b) => Date.parse(a.issue_utc) - Date.parse(b.issue_utc));
    latest(card, issues.at(-1), Date.now());
    rows(el("ledger-rows"), issues);
    el("ledger-wrap").hidden = false;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
