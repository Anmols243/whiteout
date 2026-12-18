(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const text = (id, value) => { el(id).textContent = value; };
  const format = fields => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...fields });
  const day = format({ day: "numeric", month: "short", year: "numeric" });
  const time = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const stamp = ms => day.format(ms) + ", " + time.format(ms) + " IST";
  const metres = point => {
    if (point.metres === null) return "Missing";
    if (point.low) return "<50 m";
    return (point.high ? "≥" : "") + point.metres.toLocaleString("en-GB") + " m";
  };

  // Keep the horizon empty between the last input and the exact target.
  // A line across the gap would imply an observation at the intermediate hour.
  function plot(history, actual) {
    const svg = el("plot");
    const width = svg.clientWidth, height = svg.clientHeight;
    if (!width || !history) return;
    svg.replaceChildren();
    const compact = width < 510;
    const left = compact ? 38 : 52, right = width - 21, bottom = height - 30;
    const last = history.length - 1;
    const x = i => left + i * (right - left) / (last + 2);
    const points = actual ? [...history, actual] : history;
    const top = Math.max(1000, Math.ceil(Math.max(...points.map(p => p.metres)) / 500) * 500);
    const y = m => bottom - (bottom - 16) * m / top;
    const issueX = x(last);
    function node(type, attrs, parent = svg) {
      const item = document.createElementNS("http://www.w3.org/2000/svg", type);
      for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
      parent.append(item);
      return item;
    }
    function label(px, py, content, fill = "var(--mist)", anchor = "middle") {
      node("text", { x: px, y: py, fill, "text-anchor": anchor }).textContent = content;
    }
    const defs = node("defs", {});
    const shade = node("linearGradient", { id: "area", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    for (const [offset, opacity] of [[0, .3], [1, .01]]) {
      node("stop", { offset, "stop-color": "var(--sea)", "stop-opacity": opacity }, shade);
    }
    const pattern = node("pattern", { id: "veil", width: 8, height: 8, patternUnits: "userSpaceOnUse" }, defs);
    node("path", { d: "M0 8L8 0", stroke: "#314b5b" }, pattern);
    if (!actual) node("rect", { x: issueX, y: 8, width: right - issueX, height: bottom - 8, fill: "url(#veil)" });

    const step = Math.ceil(top / 2000) * 500;
    const ticks = new Set([0, 500, top]);
    for (let m = step; m < top; m += step) ticks.add(m);
    for (const m of ticks) {
      const threshold = m === 500;
      if (!threshold && m !== top && (Math.abs(y(m) - y(500)) < 16 || y(m) - y(top) < 16)) continue;
      node("line", { x1: left, x2: right, y1: y(m), y2: y(m),
        stroke: threshold ? "var(--amber)" : "var(--line)", "stroke-dasharray": threshold ? "6 5" : "none" });
      label(left - 7, y(m) + 4, m.toString(), threshold ? "var(--amber)" : "var(--mist)", "end");
    }
    node("line", { x1: issueX, x2: issueX, y1: 8, y2: bottom, stroke: "var(--mist)", "stroke-dasharray": "3 4" });
    let segment = [];
    function finishLine() {
      if (segment.length > 1) {
        const line = "M" + segment.map(([px, py]) => px + "," + py).join(" L");
        node("path", { d: line + " V" + bottom + " H" + segment[0][0] + " Z", fill: "url(#area)" });
        node("path", { d: line, stroke: "var(--sea)", fill: "none", "stroke-width": 3, "stroke-linejoin": "round" });
      }
      segment = [];
    }
    history.forEach((point, i) => {
      if (point.metres === null) finishLine();
      else segment.push([x(i), y(point.metres)]);
    });
    finishLine();
    points.forEach((point, i) => {
      const target = i > last;
      const px = target ? right : x(i);
      if (point.metres !== null) {
        const mark = node("circle", { cx: px, cy: y(point.metres), r: i >= last ? 6 : 3.8,
          fill: target ? "var(--ink)" : "var(--night)", stroke: target ? "var(--ink)" : "var(--sea)", "stroke-width": 2 });
        node("title", {}, mark).textContent = time.format(Date.parse(point.issue)) + " — " + metres(point);
      } else label(px, bottom - 5, "×");
      if (!target && (i === last || (!compact && i % 2 === 0) || (compact && i === 0))) {
        label(px, bottom + 21, time.format(Date.parse(point.issue)), i === last ? "var(--sea)" : "var(--mist)");
      }
    });
    label(right, bottom + 21, time.format(Date.parse(history[last].issue) + 7200000));
    text("description", points.map(p => stamp(Date.parse(p.issue)) + " " + metres(p)).join(". "));
  }

  function record(ticket) {
    const list = el("receipt").querySelector("dl");
    list.replaceChildren();
    for (const [key, value] of Object.entries({
      "Issue (IST)": stamp(Date.parse(ticket.issue)), "Replay run": ticket.run,
      "Model ID": ticket.modelId, "Input SHA-256": ticket.digest,
    })) {
      const term = document.createElement("dt"), entry = document.createElement("dd");
      term.textContent = key;
      entry.textContent = value;
      list.append(term, entry);
    }
    el("receipt").hidden = false;
  }

  function describe(trace) {
    return [trace.action, trace.decision, trace.determining_rules.join(", "), ...trace.errors].filter(Boolean).join(" · ");
  }

  function showPolicy(ticket, scene) {
    const policy = ticket.policy;
    if (!policy) return;
    const output = el("policy");
    output.hidden = false;
    for (const line of ["Cedar WASM · " + policy.version, ...policy.traces.map(describe)]) {
      const row = document.createElement("div");
      row.textContent = line;
      output.append(row);
    }
    if (ticket.decision.probability !== null) {
      const info = document.createElement("div");
      info.textContent = "Tuning observations in this bin · " + policy.support;
      output.append(info);
      if (scene !== "hero") return;
      el("sandbox").hidden = false;
      el("minimum").value = policy.support + 1;
      el("minimum").oninput();
    }
  }

  async function start() {
    const replay = await WhiteoutReplay.open();
    const { issues, hero, random, misses, abstention } = replay.manifest;
    const scenes = { hero, random, worst: misses[0], abstention };
    const slots = new Map(issues.map(slot => [slot.issue, slot]));
    const notes = {
      hero: "Featured winter night. Cedar checks the saved forecast before release.",
      random: "Seeded random day from the saved winter, selected by date hash.",
      worst: "Review case from the saved winter. Reveal the reading to see why it was selected.",
      abstention: "Four consecutive hourly readings are required. A gap can lead Cedar to withhold the forecast.",
    };
    let history, actual, active, scene, revision = 0;
    new ResizeObserver(() => plot(history, actual)).observe(el("plot"));

    async function seek(slot, selection = "") {
      const version = ++revision;
      active = slot;
      scene = selection;
      history = actual = null;
      el("policy").hidden = el("sandbox").hidden = true;
      el("sandbox").open = false;
      el("policy").replaceChildren();
      text("sandbox-result", "");
      text("extra", "");
      el("minimum").value = "";
      el("plot").replaceChildren();
      el("receipt").hidden = true;
      el("receipt").open = false;
      el("receipt").querySelector("dl").replaceChildren();
      el("error").hidden = true;
      el("action").disabled = true;
      el("instrument").removeAttribute("data-issue");
      text("reading", "—");
      text("description", "");
      text("stage", "Loading archive…");
      text("verdict", "Below 500 m?");
      text("reason", "Commit the forecast before you see the airport reading.");
      text("actual", "");
      text("action", "Commit forecast");
      text("keyTarget", "Future hidden");
      el("keyTarget").removeAttribute("data-revealed");
      const at = Date.parse(slot.issue);
      text("issued", stamp(at));
      text("target", stamp(at + 7200000));
      for (const id of Object.keys(scenes)) el(id).setAttribute("aria-pressed", String(id === scene));
      text("context", notes[scene]);
      try {
        const input = await replay.seek(slot.issue);
        if (version !== revision || !input) return;
        history = input.history;
        plot(history, null);
        text("reading", metres(history.at(-1)));
        text("stage", "Future hidden");
        if (selection === "abstention") text("reason", "The earlier hourly reading is missing.");
        el("instrument").dataset.issue = slot.issue;
        el("action").disabled = false;
      } catch {
        if (version === revision) fail("This scene could not be verified. Choose another scene or reset.");
      }
    }

    for (const [key, issue] of Object.entries(scenes)) {
      el(key).disabled = false;
      el(key).onclick = () => seek(slots.get(issue), key);
    }
    el("reset").disabled = false;
    el("reset").onclick = () => seek(active, scene);

    let edit = 0;
    el("minimum").oninput = () => {
      edit++;
      const input = el("minimum");
      el("apply").disabled = !input.validity.valid;
      text("sandbox-result", "");
      text("extra", input.validity.valid ?
        'forbid(principal, action == Action::"ShowForecast", resource) when { context.scored && context.support < ' +
          input.valueAsNumber + " };" : "Choose a whole number between 31 and 9,999.");
    };
    el("apply").onclick = async () => {
      const version = revision, change = edit;
      const decision = await replay.sandbox(el("minimum").valueAsNumber);
      if (version !== revision || change !== edit) return;
      text("sandbox-result", decision?.diagnostics.length === 0 ?
        describe(decision.traces[2]) : "Sandbox unavailable. No permission granted.");
    };
    el("action").onclick = async () => {
      const version = revision;
      el("action").disabled = true;
      try {
        if (!replay.receipt) {
          const ticket = await replay.commit();
          if (!ticket || version !== revision) return;
          const { probability, reason } = ticket.decision;
          const percent = probability < .001 ? "<0.1" : probability > .999 ? ">99.9" :
            (100 * probability).toFixed(1);
          text("verdict", probability === null ? "Withheld" : percent + "% risk");
          text("reason", reason || (ticket.decision.alert === 1
            ? "Low visibility alert at the fixed cutoff."
            : "No low visibility alert at the fixed cutoff."));
          text("stage", probability === null ? "Abstention committed" : "Forecast committed");
          record(ticket);
          showPolicy(ticket, scene);
          text("action", "Reveal actual");
          el("action").disabled = false;
        } else if (!actual) {
          const point = await replay.reveal(replay.receipt);
          if (!point || version !== revision) return;
          actual = point;
          const missing = actual.metres === null;
          if (scene === "worst" && !missing && actual.metres < 500) {
            text("context", "Worst issued miss in the saved winter. This low reading was unflagged.");
          }
          text("stage", missing ? "Actual unavailable" : "Actual revealed");
          text("actual", missing ? "No exact pair available" : metres(point) + (point.metres < 500 ? " · Below 500 m" : " · At or above 500 m"));
          text("keyTarget", missing ? "No target" : "Actual at +2 h");
          el("keyTarget").toggleAttribute("data-revealed", !missing);
          text("action", "Replay this hour");
          plot(history, actual);
          el("action").disabled = false;
        } else await seek(active, scene);
      } catch {
        if (version === revision) fail("The decision could not be verified. Reset this hour to try again.");
      }
    };
    await seek(slots.get(hero), "hero");
  }
  function fail(message) {
    text("error", message);
    el("error").hidden = false;
    text("stage", "Replay unavailable");
    el("action").disabled = true;
  }
  start().catch(() => fail("Archive unavailable. Open the local build over HTTP and check its files."));
})();
