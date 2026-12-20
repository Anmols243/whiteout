// Live ledger panel. Check the issuance chain before displaying entries or totals.
(() => {
  "use strict";
  const STALE_AFTER = 150 * 60000;
  const RECENT_ISSUES = 14;
  const el = id => document.getElementById(id);
  const format = fields => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...fields });
  const day = format({ day: "numeric", month: "short" });
  const time = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const stamp = iso => day.format(Date.parse(iso)) + ", " + time.format(Date.parse(iso)) + " IST";
  const clock = iso => time.format(Date.parse(iso)) + " IST";
  const percent = p => (p < 0.001 ? "below 0.1%" : (p * 100).toFixed(1) + "%");
  const metres = v => (v.target_low ? "below 50 m" : (v.target_high ? "10 km or more" : v.target_metres.toLocaleString("en-GB") + " m"));
  const observedMetres = obs => metres({ target_low: obs.low, target_high: obs.high, target_metres: obs.metres });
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

  // Match the frozen policy's permit IDs, including the evaluation trace.
  function authorizedRelease(cedar) {
    const permits = [
      ["EvaluateModel", "RetrospectiveOnly"],
      ["ReleaseModel", "ValidatedRelease"],
      ["ShowForecast", "EligibleIssue"],
    ];
    return cedar?.permitted === true &&
      Array.isArray(cedar.diagnostics) && cedar.diagnostics.length === 0 &&
      Array.isArray(cedar.traces) && cedar.traces.length === permits.length &&
      permits.every(([action, id]) => cedar.traces.some(t =>
        t?.action === action && t.decision === "Allow" &&
        Array.isArray(t.errors) && t.errors.length === 0 &&
        Array.isArray(t.determining_rules) && t.determining_rules.length === 1 &&
        t.determining_rules[0] === id));
  }

  async function intact(ledger) {
    if (ledger?.schema !== "whiteout-live-ledger-v1" || !Array.isArray(ledger.records)) return false;
    let prev = null;
    for (const [i, record] of ledger.records.entries()) {
      const { record_hash, verification, ...body } = record;
      const decision = record.decision;
      if (!Number.isFinite(Date.parse(record.issue_utc)) ||
          Date.parse(record.target_utc) - Date.parse(record.issue_utc) !== 7200000 ||
          !Array.isArray(record.inputs?.history) ||
          (decision?.released && (!authorizedRelease(decision.cedar) || ![0, 1].includes(decision.alert))) ||
          record.seq !== i || record.prev_hash !== prev ||
          !["verified", "pending", "unavailable"].includes(verification?.status) ||
          typeof decision?.released !== "boolean" ||
          (decision.released && (!Number.isFinite(decision.probability) ||
            decision.probability < 0 || decision.probability > 1)) ||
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

  function visibilityChange(board, history, obs) {
    const group = add(board, "fieldset", undefined, "visibility-change");
    add(group, "legend", "Observed visibility change");
    const options = add(group, "div");
    const result = add(group, "output");

    function compare(hours) {
      const at = Date.parse(obs.issue) - hours * 3600000;
      const prior = history.find(row => Date.parse(row?.issue) === at);
      const when = stamp(new Date(at).toISOString());
      result.replaceChildren();
      if (!Number.isFinite(prior?.metres)) {
        add(result, "b", "No report");
        add(result, "span", when);
        return;
      }
      const delta = obs.metres - prior.metres;
      const bounded = obs.low || obs.high || prior.low || prior.high;
      const change = bounded ? "Exact change unavailable" : delta === 0 ? "Unchanged" :
        (delta > 0 ? "Up " : "Down ") + Math.abs(delta).toLocaleString("en-GB") + " m";
      add(result, "b", change);
      add(result, "span", observedMetres(prior) + " · " + when);
    }

    for (const hours of [1, 2, 3]) {
      const label = add(options, "label");
      const radio = add(label, "input", undefined, "sr");
      radio.type = "radio";
      radio.name = "visibility-hours";
      radio.checked = hours === 1;
      radio.addEventListener("change", () => compare(hours));
      add(label, "span", hours + " h earlier");
    }
    compare(1);
  }

  function latest(card, issues) {
    const record = issues.at(-1);
    const d = record.decision;
    const issue = Date.parse(record.issue_utc);
    const target = Date.parse(record.target_utc);
    const obs = record.inputs.history.find(row => row?.issue === record.issue_utc);
    const visibility = Number.isFinite(obs?.metres) ? observedMetres(obs) : "Unavailable";
    const traces = d.cedar?.traces || [];
    const last = issues.findLast(r => r.decision.released);

    function refresh() {
      const now = Date.now();
      const stale = now > issue + STALE_AFTER;
      const expired = now >= target;
      const state = stale ? "stale" : expired ? "expired" : d.released ? "released" : "withheld";
      if (card.dataset.state === state) return;
      card.replaceChildren();
      card.dataset.state = state;
      if (stale) add(card, "p", "No new entry since " + stamp(record.issue_utc) + ". Refresh for updates.", "live-stale");
      else if (expired) add(card, "p", "Forecast expired. Refresh for updates.", "live-stale");
      const board = add(card, "div", undefined, "live-board");
      const observed = add(board, "div");
      add(observed, "h2", "VIDP at issue · " + stamp(record.issue_utc));
      add(observed, "p", "Observed visibility");
      add(observed, "strong", visibility);
      const forecast = add(board, "div");
      add(forecast, "h2", "Target +2 h · " + stamp(record.target_utc));
      add(forecast, "p", "Chance of visibility below 500 m");
      if (d.released) {
        if (expired || stale) {
          add(forecast, "strong", "Expired");
        } else {
          add(forecast, "strong", d.probability < 0.001 ? "<0.1%" : percent(d.probability));
          add(forecast, "p", (d.alert === 1 ? "Low visibility alert" : "No alert") + " · fixed cutoff 34.9%");
        }
        const rules = traces.filter(t => t.decision === "Allow" && t.action !== "EvaluateModel")
          .flatMap(t => t.determining_rules);
        add(card, "p", "Cedar released the forecast · " + rules.join(" and "));
      } else {
        add(forecast, "strong", "Withheld", "live-stale");
        add(card, "p", d.reason);
        const denied = traces.filter(t => t.decision === "Deny").flatMap(t => t.determining_rules);
        if (d.withheld_by === "pipeline") add(card, "p", "Pipeline stopped before Cedar evaluation.");
        else if (denied.length) add(card, "p", "Cedar · Denied by " + [...new Set(denied)].join(", "));
        else if (d.withheld_by === "model") add(card, "p", "Model score unavailable.");
        else if (traces.some(t => t.decision === "Deny")) add(card, "p", "Cedar denied release.");
        if (!last) add(card, "p", "No previous release.");
        else add(card, "p", "Last released issue · " + stamp(last.issue_utc));
      }
      if (!expired && Number.isFinite(obs?.metres)) visibilityChange(board, record.inputs.history, obs);
      add(card, "p", (stale ? "Stale data" : expired ? "Past target" : "Within forecast window") + " · retrieved " + stamp(record.source.retrieved_utc) + " · " + resultText(record));
      if (!stale) setTimeout(refresh, (expired ? issue + STALE_AFTER + 1 : target) - now);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
  }

  function trend(recent) {
    const plot = el("ledger-trend");
    const labels = recent.map(({ decision }) => decision.released ? percent(decision.probability) : "withheld");
    plot.setAttribute("aria-label", "Forecast probability by issue, oldest first: " + labels.join(", ") + ".");
    el("trend-window").textContent = recent.length === 1 ? "Latest issue" : "Last " + recent.length + " issues";

    function draw(tag, attributes) {
      const shape = document.createElementNS(plot.namespaceURI, tag);
      for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
      plot.append(shape);
    }

    // Each issue has a slot. Leave a gap across abstentions and missing hours.
    let previous;
    for (const [index, record] of recent.entries()) {
      const x = recent.length === 1 ? 120 : 4 + 232 * index / (recent.length - 1);
      if (!record.decision.released) {
        draw("path", { d: `M${x - 3} 24h6`, class: "withheld-mark" });
        previous = null;
        continue;
      }
      const y = 44 - 40 * record.decision.probability;
      const hour = Date.parse(record.issue_utc);
      if (previous && hour - previous.hour === 3600000) {
        draw("line", { x1: previous.x, y1: previous.y, x2: x, y2: y });
      }
      draw("circle", { cx: x, cy: y, r: index === recent.length - 1 ? 4 : 2.5 });
      previous = { x, y, hour };
    }
  }

  function summary(issues, recent) {
    const verified = issues.filter(r => r.verification.status === "verified").length;
    const pending = issues.filter(r => r.verification.status === "pending").length;
    const withheld = issues.filter(r => !r.decision.released).length;
    const unavailable = issues.length - verified - pending;
    el("issued-count").textContent = issues.length;
    el("verified-count").textContent = verified;
    el("pending-count").textContent = pending;
    el("withheld-count").textContent = withheld;
    el("abstention-rate").textContent = (100 * withheld / issues.length).toFixed(1) + "%";
    if (unavailable) {
      el("missing-targets").textContent = "Target reports unavailable: " + unavailable;
      el("missing-targets").hidden = false;
    }
    trend(recent);
    el("ledger-stats").hidden = false;
  }

  function rows(tbody, records) {
    tbody.replaceChildren();
    for (const record of records.slice().reverse()) {
      const tr = add(tbody, "tr");
      add(tr, "th", stamp(record.issue_utc)).scope = "row";
      add(tr, "td", decisionText(record.decision)).dataset.label = "Decision";
      const v = record.verification;
      const missingObservation = v.status === "unavailable" ? "Unavailable" : "Not yet";
      add(tr, "td", v.status === "verified" ? metres(v) : missingObservation).dataset.label = "Observed 2 h later";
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
    latest(card, issues);
    const recent = issues.slice(-RECENT_ISSUES);
    summary(issues, recent);
    rows(el("ledger-rows"), recent);
    el("ledger-wrap").hidden = false;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
