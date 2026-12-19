// Whiteout variant harness. One structure, one data set, five skins.
// Prototype only: Cedar decisions below are the recorded outcomes for these
// four scenes, not a live WASM evaluation. The shipped build keeps web/cedar.js.
(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const H = 3600000;
  const fmtTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const fmtDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  const ist = ms => fmtTime.format(ms);
  const PERMITS = { EvaluateModel: "RetrospectiveOnly", ReleaseModel: "ValidatedRelease", ShowForecast: "EligibleIssue" };
  const CUTOFF = 0.349;

  // Hourly reports through the issue hour, then the exact +2 h target.
  const SCENES = {
    hero: { issue: "2025-12-28T18:00:00Z", history: [1200, 800, 650, 600], actual: 250, p: 0.6003651210885771, alert: 1, support: 159, deny: null },
    random: { issue: "2026-01-19T18:00:00Z", history: [2500, 2200, 2200, 2200], actual: 1800, p: 1.6324867335539024e-5, alert: 0, support: null, deny: null },
    worst: { issue: "2026-01-07T17:00:00Z", history: [2000, 2200, 2000, 1900], actual: 100, p: 2.1377273423353274e-4, alert: 0, support: null, deny: null },
    abstention: { issue: "2025-12-01T00:00:00Z", history: [null, 2100], actual: 1600, p: null, alert: null, support: null, deny: "MissingObservation" },
  };

  // Variant presets: copy, chart labels and motion character. Layout lives in vN.css.
  const VARIANTS = {
    1: { name: "Oscilloscope", thr: "TRIG 500 m", issueLbl: "T0", seal: "Hold to arm and seal", stamp: ["Armed", "Sealed", "Revealed"], flip: "scope" },
    2: { name: "Departure board", thr: "500 m", issueLbl: "Now", seal: "Hold to seal", stamp: ["Boarding", "Sealed", "Arrived"], flip: "flap" },
    3: { name: "Schematic sheet", thr: "500 m threshold", issueLbl: "Issue", seal: "Hold to seal", stamp: ["Draft", "Sealed", "Revealed"], flip: "draw" },
    4: { name: "Datasheet", thr: "V(th) 500 m", issueLbl: "t(issue)", seal: "Hold to seal", stamp: ["Pending", "Sealed", "Reconciled"], flip: "row" },
    5: { name: "Cockpit", thr: "500 m", issueLbl: "Issue", seal: "Hold to seal", stamp: ["Standby", "Sealed", "Revealed"], flip: "lamp" },
  };
  const vNum = Math.min(5, Math.max(1, Number(new URLSearchParams(location.search).get("variant")) || 1));
  const V = VARIANTS[vNum];
  document.documentElement.dataset.variant = vNum;
  $("#skin").href = "v" + vNum + ".css";
  if (V.flip === "flap") $$('[data-bind="clock"], [data-bind="risk"], [data-bind="actual"]').forEach(el => el.classList.add("flap"));
  $(".switch").innerHTML = Object.entries(VARIANTS).map(([n, v]) =>
    `<a href="?variant=${n}"${+n === vNum ? ' aria-current="page"' : ""}>V${n}<span> ${v.name}</span></a>`).join("");

  // ---------- motion layer: every animation goes through here ----------
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const M = () => (!reduce.matches && window.Motion) || null;
  const ease = [0.16, 1, 0.3, 1];
  const motion = {
    draw(path, delay = 0) {
      const m = M(); if (!m || !path) return;
      const len = path.getTotalLength();
      path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
      m.animate(path, { strokeDashoffset: [len, 0] }, { duration: 1.1, delay, ease }).then(() => { path.style.strokeDasharray = ""; path.style.strokeDashoffset = ""; });
    },
    text(el, value) {
      const m = M();
      if (V.flip === "flap" && m && el.classList.contains("flap")) {
        el.replaceChildren(...[...value].map(c => Object.assign(document.createElement("span"), { textContent: c })));
        el.setAttribute("aria-label", value);
        m.animate(el.children, { rotateX: [-90, 0], opacity: [0, 1] }, { duration: 0.32, delay: m.stagger(0.018), ease });
        return;
      }
      el.textContent = value;
      if (V.flip === "flap") el.setAttribute("aria-label", value);
    },
    seal(stamp) { const m = M(); if (m) m.animate(stamp, { opacity: [0, 1], scale: [1.08, 1] }, { duration: 0.3, ease }); },
    gates(rows) {
      const m = M(); if (!m) return Promise.resolve();
      const kf = V.flip === "flap" || V.flip === "row" ? { rotateX: [90, 0] } : V.flip === "lamp" ? { opacity: [0.2, 1] } : { opacity: [0, 1], x: [-6, 0] };
      return m.animate(rows.map(r => r.querySelector(".d")), kf, { duration: 0.34, delay: m.stagger(0.14), ease }).finished;
    },
    meter(fill, value) {
      const m = M();
      fill.style.transform = `scaleX(${value})`;
      if (m) m.animate(fill, { scaleX: [0, value] }, { type: "spring", bounce: 0, duration: 0.8 });
    },
    reveal(veil, dot) {
      const m = M(); if (!m) return Promise.resolve();
      const a = veil ? m.animate(veil, { clipPath: ["inset(0 0 0 0)", "inset(0 0 0 100%)"] }, { duration: 0.65, ease }).finished : Promise.resolve();
      if (dot) m.animate(dot, { opacity: [0, 1], scale: [0.4, 1] }, { duration: 0.4, delay: 0.5, ease });
      return a;
    },
    swap(el) { const m = M(); if (m) m.animate(el, { opacity: [0, 1] }, { duration: 0.2 }); },
  };

  // ---------- state ----------
  let sceneKey = "hero", scene, call = null, state = "armed", sandboxMin = 31, revealed = false;
  const body = document.body;
  const bind = (key, value) => $$(`[data-bind="${key}"]`).forEach(el => motion.text(el, value));
  const say = msg => { $("#announce").textContent = ""; requestAnimationFrame(() => { $("#announce").textContent = msg; }); };
  const pct = p => p === null ? "Withheld" : p < 0.001 ? "<0.1%" : p > 0.999 ? ">99.9%" : (100 * p).toFixed(1) + "%";
  const metres = m => m === null ? "Missing" : m.toLocaleString("en-GB") + " m";

  function setState(next) {
    state = next; body.dataset.state = next;
    const order = ["armed", "called", "sealed", "revealed"];
    $$(".story li").forEach(li => {
      const i = order.indexOf(li.dataset.step), at = order.indexOf(next);
      li.dataset.status = i < at ? "done" : i === at ? "current" : "next";
      if (i === at) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
    const label = { armed: "Make your call first", called: V.seal, sealed: "Reveal " + ist(scene.t + 2 * H) + " IST", revealed: "Replay this hour" }[next];
    $(".primary-label").textContent = label;
    $("#primary").setAttribute("aria-disabled", String(next === "armed"));
    $("#primary-hint").textContent = next === "called" ? "Hold to seal with a pointer, or press Enter." : "";
  }

  function load(key) {
    sceneKey = key; scene = { ...SCENES[key], t: Date.parse(SCENES[key].issue) };
    call = null; revealed = false;
    body.dataset.release = scene.deny ? "withheld" : "allowed";
    delete body.dataset.outcome;
    $$(".scenes button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.scene === key)));
    $$("[data-call]").forEach(b => b.setAttribute("aria-checked", "false"));
    const last = scene.history.at(-1), first = scene.history.find(v => v !== null);
    const day = fmtDay.format(scene.t).toUpperCase(), now = ist(scene.t);
    bind("clock", now);
    bind("metar", `VIDP ${day} ${now} IST VIS ${last === null ? "////" : String(last).padStart(4, "0")} M`);
    bind("reading", metres(last));
    bind("issue", now + " IST");
    bind("target", ist(scene.t + 2 * H) + " IST");
    bind("trend", scene.history.includes(null) ? "Gap in reports" : (last - first > 0 ? "+" : last - first < 0 ? "−" : "±") + Math.abs(last - first).toLocaleString("en-GB") + " m");
    bind("risk", "Sealed"); bind("riskShort", "Sealed");
    bind("riskNote", "Hidden until you seal your call.");
    bind("permits", "0 of 3");
    bind("actual", "Hidden"); bind("actualNote", "Revealed only after you seal.");
    bind("youResult", "Waiting"); bind("modelResult", "Waiting");
    bind("stamp", V.stamp[0]);
    $(".meter-fill").style.transform = "scaleX(0)";
    $$(".gate-table tr[data-gate]").forEach(r => { r.dataset.decision = "pending"; r.querySelector(".d").textContent = "Pending"; r.querySelector("td").textContent = PERMITS[r.dataset.gate]; });
    $("#support").disabled = scene.support === null;
    sandbox();
    setState("armed");
    plot(true);
  }

  function choose(value) {
    if (state === "sealed" || state === "revealed") return;
    call = value;
    $$("[data-call]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.call === value)));
    setState("called");
  }

  async function seal() {
    setState("sealed");
    bind("stamp", V.stamp[1]); motion.seal($(".stamp"));
    const rows = $$(".gate-table tr[data-gate]");
    rows.forEach(r => {
      const denied = scene.deny && r.dataset.gate === "ShowForecast";
      r.dataset.decision = denied ? "deny" : "allow";
      r.querySelector(".d").textContent = denied ? "Deny" : "Allow";
      if (denied) r.querySelector("td").textContent = "Forbid: " + scene.deny;
    });
    await motion.gates(rows);
    const allowed = !scene.deny;
    bind("permits", allowed ? "3 of 3" : "2 of 3");
    bind("risk", pct(allowed ? scene.p : null)); bind("riskShort", pct(allowed ? scene.p : null));
    bind("riskNote", !allowed ? "Cedar withheld it: a required report is missing." :
      scene.alert ? "Above the 34.9% cutoff. Alert: below 500 m likely." : "Below the 34.9% cutoff. No alert.");
    if (allowed) motion.meter($(".meter-fill"), scene.p);
    say(`Sealed. Your call: ${call === "yes" ? "below 500 m" : "500 m or more"}. Model ${allowed ? pct(scene.p) + ", " + (scene.alert ? "alert" : "no alert") : "withheld by Cedar"}.`);
  }

  async function reveal() {
    revealed = true;
    const low = scene.actual < 500;
    const you = (call === "yes") === low;
    const model = scene.deny ? "withheld" : scene.alert ? (low ? "hit" : "false") : (low ? "miss" : "correct");
    body.dataset.outcome = model; body.dataset.low = String(low);
    setState("revealed");
    await plot(false);
    bind("stamp", V.stamp[2]);
    bind("actual", metres(scene.actual));
    bind("actualNote", `at ${ist(scene.t + 2 * H)} IST, ${low ? "below 500 m" : "500 m or more"}.`);
    bind("youResult", you ? "Right call" : "Wrong call");
    bind("modelResult", { hit: "Alert held", false: "False alert", miss: "Missed: no alert", correct: "Right: no alert", withheld: "Withheld, no forecast" }[model]);
    say(`Revealed: ${metres(scene.actual)} at ${ist(scene.t + 2 * H)} IST. You: ${you ? "right" : "wrong"}. Model: ${$("[data-bind=modelResult]").textContent}.`);
  }

  function sandbox() {
    sandboxMin = Number($("#support").value);
    $("[data-bind=minimum]").textContent = sandboxMin;
    bind("sandbox", scene.support === null ? "Bin support is shown for the featured night only." :
      scene.support >= sandboxMin ? `Bin holds ${scene.support} observations. Still released.` :
      `Bin holds ${scene.support}, under ${sandboxMin}. This rule would withhold it. The recorded decision stays.`);
  }

  // ---------- chart ----------
  function node(type, attrs, parent) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", type);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    parent.append(n); return n;
  }
  function plot(fresh) {
    const svg = $("#plot"), W = svg.clientWidth, Hh = svg.clientHeight;
    if (!W || !scene) return Promise.resolve();
    svg.replaceChildren();
    const narrow = W < 520;
    const L = narrow ? 40 : 56, R = W - (narrow ? 14 : 24), T = 18, B = Hh - 30;
    const n = scene.history.length;
    const t0 = scene.t - (n - 1) * H, t1 = scene.t + 2 * H;
    const x = t => L + (R - L) * (t - t0) / (t1 - t0);
    const vals = [...scene.history.filter(v => v !== null), ...(revealed ? [scene.actual] : [])];
    const top = Math.max(1000, Math.ceil(Math.max(...vals) / 500) * 500);
    const y = m => B - (B - T) * m / top;
    const defs = node("defs", {}, svg);
    const pat = node("pattern", { id: "hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    node("line", { x1: 0, y1: 0, x2: 0, y2: 7, class: "hatch-line" }, pat);
    node("rect", { x: L, y: y(500), width: R - L, height: B - y(500), class: "band" }, svg);
    for (let m = 0; m <= top; m += top > 2000 ? 1000 : 500) {
      if (m !== 500) node("line", { x1: L, x2: R, y1: y(m), y2: y(m), class: "grid" }, svg);
      node("text", { x: L - 8, y: y(m) + 4, class: "tick" + (m === 500 ? " tick-thr" : ""), "text-anchor": "end" }, svg).textContent = m;
    }
    for (let t = t0; t <= t1; t += H) {
      node("line", { x1: x(t), x2: x(t), y1: T, y2: B, class: "grid grid-v" }, svg);
      if (!narrow || (t - t0) / H % 2 === 0 || t === t1)
        node("text", { x: x(t), y: B + 20, class: "tick" + (t === scene.t ? " tick-now" : ""), "text-anchor": "middle" }, svg).textContent = ist(t);
    }
    const ix = x(scene.t), tx = x(t1);
    const veil = !revealed || fresh === false ? node("rect", { x: ix, y: T, width: R - ix, height: B - T, fill: "url(#hatch)", class: "veil" }, svg) : null;
    if (veil && !revealed) node("text", { x: (ix + R) / 2, y: T + 18, class: "veil-label", "text-anchor": "middle" }, svg).textContent = "Sealed until " + ist(t1);
    node("line", { x1: L, x2: R, y1: y(500), y2: y(500), class: "thr" }, svg);
    node("text", { x: L + 6, y: y(500) - 7, class: "thr-label" }, svg).textContent = V.thr;
    node("line", { x1: ix, x2: ix, y1: T, y2: B, class: "now" }, svg);
    node("text", { x: ix - 6, y: T + 4, class: "now-label", "text-anchor": "end" }, svg).textContent = V.issueLbl + " " + ist(scene.t);
    node("line", { x1: tx, x2: tx, y1: T, y2: B, class: "target" }, svg);
    const pts = scene.history.map((v, i) => [x(t0 + i * H), v]);
    const segs = []; let cur = [];
    pts.forEach(([px, v]) => { if (v === null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([px, y(v)]); });
    if (cur.length) segs.push(cur);
    const paths = segs.filter(s => s.length > 1).map(s => node("path", { d: "M" + s.map(p => p.join(",")).join("L"), class: "obs" }, svg));
    pts.forEach(([px, v], i) => {
      if (v === null) { node("text", { x: px, y: B - 8, class: "missing", "text-anchor": "middle" }, svg).textContent = "No report"; return; }
      const last = i === pts.length - 1;
      node("circle", { cx: px, cy: y(v), r: last ? 5.5 : 3.5, class: last ? "pt pt-now" : "pt" }, svg);
      if (last) node("text", { x: px + 9, y: y(v) - 9, class: "pt-label" }, svg).textContent = metres(v);
    });
    let dot = null;
    if (revealed) {
      const low = scene.actual < 500;
      dot = node("g", { class: "actual " + (low ? "is-low" : "is-ok") }, svg);
      node("line", { x1: tx, x2: tx, y1: y(500), y2: y(scene.actual), class: "stem" }, dot);
      node("circle", { cx: tx, cy: y(scene.actual), r: 7, class: "act" }, dot);
      node("text", { x: tx - 11, y: y(scene.actual) + (low ? 18 : -12), class: "act-label", "text-anchor": "end" }, dot).textContent = metres(scene.actual) + " at " + ist(t1);
      dot.style.transformOrigin = `${tx}px ${y(scene.actual)}px`;
    }
    $("#plot-desc").textContent = scene.history.map((v, i) => `${ist(t0 + i * H)} IST ${metres(v)}`).join(". ") +
      (revealed ? `. ${ist(t1)} IST ${metres(scene.actual)}.` : `. ${ist(t1)} IST hidden until sealed.`);
    if (fresh === true) paths.forEach((p, i) => motion.draw(p, i * 0.1));
    if (fresh === false) return motion.reveal(veil, dot).then(() => veil && veil.remove());
    return Promise.resolve();
  }

  function calibration() {
    const svg = $("#calplot"), W = svg.clientWidth, Hh = svg.clientHeight;
    if (!W) return; svg.replaceChildren();
    const L = 44, R = W - 12, T = 12, B = Hh - 34;
    const x = v => L + (R - L) * v, y = v => B - (B - T) * v;
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      node("line", { x1: L, x2: R, y1: y(v), y2: y(v), class: "grid" }, svg);
      node("text", { x: L - 6, y: y(v) + 4, class: "tick", "text-anchor": "end" }, svg).textContent = v * 100 + "%";
      node("text", { x: x(v), y: B + 18, class: "tick", "text-anchor": "middle" }, svg).textContent = v * 100 + "%";
    }
    node("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), class: "diag" }, svg);
    node("text", { x: (L + R) / 2, y: Hh - 2, class: "axis", "text-anchor": "middle" }, svg).textContent = "Mean forecast";
    node("text", { x: L + 4, y: T + 12, class: "axis" }, svg).textContent = "Observed rate";
    const bins = [[0.0042, 0.0071, 0.0018, 0.0142, "8/1,128"], [0.1839, 0.2029, 0.0847, 0.3243, "14/69"], [0.679, 0.6471, 0.5103, 0.755, "88/136"]];
    for (const [m, o, lo, hi, n] of bins) {
      const g = node("g", { class: "bin" }, svg);
      node("line", { x1: x(m), x2: x(m), y1: y(lo), y2: y(hi), class: "ci" }, g);
      node("circle", { cx: x(m), cy: y(o), r: 5, class: "pt-cal" }, g);
      node("text", { x: x(m) + 9, y: y(o) + 4, class: "tick" }, g).textContent = n;
    }
  }

  // ---------- primary action: hold to seal, click to reveal ----------
  const primary = $("#primary"), fill = $(".primary-fill");
  let holdAnim = null, holdTimer = 0, heldSeal = false;
  function startHold(e) {
    if (state !== "called" || e.button > 0) return;
    primary.setPointerCapture?.(e.pointerId);
    const m = M();
    if (m) holdAnim = m.animate(fill, { scaleX: [0, 1] }, { duration: 0.6, ease: "linear" });
    holdTimer = setTimeout(() => { holdTimer = 0; heldSeal = true; fill.style.transform = ""; seal(); }, 600);
  }
  function endHold() {
    if (!holdTimer) return;
    clearTimeout(holdTimer); holdTimer = 0;
    const m = M(); if (holdAnim && m) { holdAnim.stop(); m.animate(fill, { scaleX: 0 }, { duration: 0.16 }); }
  }
  primary.addEventListener("pointerdown", startHold);
  ["pointerup", "pointercancel", "pointerleave"].forEach(t => primary.addEventListener(t, endHold));
  primary.addEventListener("click", e => {
    if (heldSeal) { heldSeal = false; return; } // the release that completed a hold is not a reveal
    if (state === "sealed") reveal();
    else if (state === "revealed") { load(sceneKey); say("Replay reset. Make your call."); }
    else if (state === "called" && e.detail === 0) seal(); // keyboard: Enter or Space
    else if (state === "called") say("Keep holding to seal.");
  });

  $$("[data-call]").forEach(b => b.addEventListener("click", () => choose(b.dataset.call)));
  $$(".scenes button").forEach(b => b.addEventListener("click", () => { load(b.dataset.scene); say(b.textContent.trim().replace(/\s+/g, " ") + " loaded."); }));
  $("#support").addEventListener("input", sandbox);
  new ResizeObserver(() => { plot(); calibration(); }).observe(document.body);

  load("hero");
  calibration();
  const m = M();
  if (m) m.inView(".results", el => { m.animate($$(".bar", el), { scaleX: [0, 1] }, { duration: 0.6, delay: m.stagger(0.06), ease }); });
})();
