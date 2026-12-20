(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const text = (id, value) => { el(id).textContent = value; };
  const clock = hour => String(hour).padStart(2, "0") + ":30";
  const format = fields => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...fields });
  const day = format({ day: "numeric", month: "short", year: "numeric" });
  const time = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const short = format({ day: "2-digit", month: "short" });
  // The board clock follows the replay: the issue time, then the reading time once revealed.
  const board = ms => { motion.flap(el("clock"), time.format(ms)); text("clock-day", short.format(ms).toUpperCase() + " IST"); };
  const stamp = ms => day.format(ms) + ", " + time.format(ms) + " IST";
  const H = 3600000;
  const metres = point => {
    if (point.metres === null) return "Missing";
    if (point.low) return "<50 m";
    return (point.high ? "≥" : "") + point.metres.toLocaleString("en-GB") + " m";
  };
  const percent = p => p < .001 ? "<0.1" : p > .999 ? ">99.9" : (100 * p).toFixed(1);

  // Motion layer. Every animation goes through here and nothing animates
  // when the reader asks for reduced motion: final states land instantly.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  // The phone dock is fixed; publish its height so the page can clear it.
  const dock = document.querySelector(".dock");
  if (dock) new ResizeObserver(() => document.documentElement.style.setProperty("--dock-h", dock.offsetHeight + "px")).observe(dock);
  const engine = () => (!still.matches && window.Motion) || null;
  const ease = [.16, 1, .3, 1];
  const motion = {
    flap(node, value) {
      const m = engine();
      // Tiles are grouped per word so a narrow board wraps between words, never inside one.
      const tile = c => Object.assign(document.createElement("span"), { className: "tile", textContent: c });
      node.replaceChildren(...value.split(/( )/).filter(Boolean).map(part => {
        if (part === " ") return tile(" ");
        const word = Object.assign(document.createElement("span"), { className: "word" });
        word.append(...Array.from(part, tile));
        return word;
      }));
      if (m) m.animate(node.querySelectorAll(".tile"), { rotateX: [-90, 0], opacity: [0, 1] }, { duration: .32, delay: m.stagger(.018), ease });
    },
    flip(node) { const m = engine(); if (m) m.animate(node, { rotateX: [-90, 0], opacity: [0, 1] }, { duration: .34, ease }); },
    rows(nodes) { const m = engine(); if (m && nodes.length) m.animate(nodes, { rotateX: [90, 0], opacity: [0, 1] }, { duration: .34, delay: m.stagger(.14), ease }); },
    meter(fill, value) {
      fill.style.transform = "scaleX(" + value + ")";
      const m = engine();
      if (m) m.animate(fill, { scaleX: [0, value] }, { type: "spring", bounce: 0, duration: .8 });
    },
    draw(path) {
      const m = engine();
      if (!m) return;
      const length = path.getTotalLength();
      path.style.strokeDasharray = length;
      m.animate(path, { strokeDashoffset: [length, 0] }, { duration: 1.1, ease })
        .then(() => { path.style.strokeDasharray = path.style.strokeDashoffset = ""; });
    },
    lift(veil, mark) {
      const m = engine();
      if (!m) { veil?.remove(); return; }
      if (veil) m.animate(veil, { clipPath: ["inset(0 0 0 0)", "inset(0 0 0 100%)"] }, { duration: .65, ease }).then(() => veil.remove());
      if (mark) m.animate(mark, { opacity: [0, 1], scale: [.4, 1] }, { duration: .4, delay: .45, ease });
    },
  };

  // Ambient fog. The hue of the turbulence turns continuously, which makes the
  // displacement drift. Reduced motion keeps the same fog, standing still.
  // Timing follows the ported component at scale 100, speed 90: one turn in 5.84 s.
  function fog() {
    const hue = el("fog-hue"), m = engine();
    if (!hue || !m) return;
    const drift = m.animate(0, 360, { duration: 5.84, repeat: Infinity, ease: "linear",
      onUpdate: value => hue.setAttribute("values", String(value)) });
    document.addEventListener("visibilitychange", () => document.hidden ? drift.pause() : drift.play());
    still.addEventListener("change", () => { if (still.matches) { drift.stop(); hue.setAttribute("values", "180"); } });
  }
  fog();

  // From report to runway: a jet taxis past the four steps as the page scrolls.
  // Adapted from the 21st.dev taxiing-jet-steps component. The stage holds the
  // screen; the ground moves under a jet that stays put, then the jet turns onto
  // the runway, speeds up and lifts off. Reduced motion: one still frame.
  function taxi() {
    const section = el("taxi");
    if (!section) return;
    const stage = section.querySelector(".taxi-stage"), ground = section.querySelector(".taxi-ground");
    const [shadow, jet] = section.querySelectorAll(".taxi-jet");
    const steps = [...section.querySelectorAll(".taxi-steps li")];
    const T = { ground: 620, stations: [96, 168, 240, 312], runway: 372, lift: [452, 520] };
    const clamp = v => Math.min(1, Math.max(0, v)), smooth = t => t * t * (3 - 2 * t);
    const narrowQuery = matchMedia("(max-width: 640px), (max-aspect-ratio: 4/5)");
    let narrow = narrowQuery.matches, frame = 0, near = false, data = null, plates = [], vis = null;
    const jetY = () => narrow ? 66 : 42;
    const taxiX = y => {
      const s = (a, b) => smooth(clamp((y - a) / (b - a)));
      const base = narrow ? 50 : 66, bend = narrow ? 12 : 8;
      return base - bend * s(130, 180) + bend * 1.25 * s(206, 270);
    };
    const taxiY = p => 28 + 500 * (.76 * p + .24 * p ** 4);
    const at = y => (y / T.ground * 100).toFixed(4) + "%";
    function paint() {
      ground.replaceChildren();
      const add = (cls, styles, content = "") => {
        const item = Object.assign(document.createElement("span"), { className: cls, textContent: content });
        Object.assign(item.style, styles);
        ground.append(item);
        return item;
      };
      const rx = taxiX(T.runway), half = narrow ? 34 : 12;
      const runway = add("taxi-runway", { top: at(T.runway), left: rx - half + "%", right: 100 - rx - half + "%" });
      runway.innerHTML = '<span class="taxi-threshold">' + "<span></span>".repeat(8) + '</span><span class="taxi-designator">28</span><span class="taxi-centre"></span>';
      // The actual reading stands beside the runway, clear of the centreline the jet rolls along.
      vis = add("taxi-vis", { top: at(T.runway + 34), left: "calc(" + (rx + half) + "% + 1.5rem)" });
      vis.append(document.createElement("small"), document.createElement("b"));
      const points = [];
      for (let y = -30; y <= T.runway + 4; y += 2) points.push(taxiX(y).toFixed(3) + "," + y);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 100 " + T.ground);
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("class", "taxi-paint");
      for (const cls of ["taxi-tyres", "taxi-line"]) {
        const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        line.setAttribute("points", points.join(" "));
        line.setAttribute("class", cls);
        svg.append(line);
      }
      ground.append(svg);
      for (let y = 8; y < T.runway - 6; y += 22) {
        const x = taxiX(y), gap = narrow ? 30 : 13;
        add("taxi-light", { top: at(y), left: "calc(" + x + "% - " + gap + "vmin)" });
        // The right-hand edge light gives way to the station signs.
        if (!T.stations.some(s => Math.abs(y - s) < 14)) add("taxi-light", { top: at(y), left: "calc(" + x + "% + " + gap + "vmin)" });
      }
      plates = T.stations.map((y, i) => {
        const station = add("taxi-station", { top: at(y), left: "calc(" + taxiX(y) + "% + clamp(55px, 11vmin, 95px) + 1rem)" });
        station.append(Object.assign(document.createElement("span"), { className: "taxi-mark", textContent: "0" + (i + 1) }));
        return station.appendChild(Object.assign(document.createElement("dl"), { className: "taxi-plate" }));
      });
      fill();
    }
    // Live replay facts for each station. The future stays sealed until the reader reveals it.
    function fill() {
      if (!data || !vis) return;
      const { history, actual, ticket, outcome, drivers } = data;
      const last = history?.[history.length - 1];
      const end = last ? time.format(Date.parse(last.issue) + 2 * H) : "";
      const p = ticket?.decision.probability;
      const shown = actual ? metres(actual) : end ? "Sealed" : "Loading";
      const low = !!actual && actual.metres !== null && actual.metres < 500;
      const facts = [
        history ? history.map(h => [time.format(Date.parse(h.issue)), metres(h)]) : [["Reports", "Loading"]],
        ticket?.policy ? ticket.policy.traces.map(t => [t.action, t.decision]) : [["Cedar", ticket ? "No trace" : "Checks on commit"]],
        [["Model", !ticket ? "Sealed" : p === null ? "Withheld" : percent(p) + "% risk"], ...(p != null && drivers ? drivers : [])],
        [["Model", outcome ? outcome.model : "Sealed"]],
      ];
      plates.forEach((plate, i) => plate.replaceChildren(...facts[i].flatMap(([k, v]) => {
        const dd = Object.assign(document.createElement("dd"), { textContent: v });
        return [Object.assign(document.createElement("dt"), { textContent: k }), dd];
      })));
      steps.forEach((step, i) => {
        if (i === 3) facts[3] = [["Actual " + end, actual ? metres(actual) : "Sealed"], ...(outcome ? facts[3] : [])];
        const live = step.querySelector(".taxi-live") || step.appendChild(Object.assign(document.createElement("span"), { className: "taxi-live" }));
        live.replaceChildren(...facts[i].flatMap(([k, v], n) => {
          const value = Object.assign(document.createElement("b"), { textContent: v, className: i === 3 && n === 0 && low ? "is-low" : "" });
          return [(n ? " · " : "") + k + " ", value];
        }));
      });
      vis.firstChild.textContent = end ? "Actual " + end + " IST" : "Actual";
      vis.lastChild.textContent = shown;
      vis.classList.toggle("is-low", low);
      vis.classList.toggle("is-sealed", !actual);
    }
    function draw(p) {
      const w = stage.clientWidth, h = stage.clientHeight;
      const y = taxiY(p), x = taxiX(y);
      const angle = 180 - Math.atan2((taxiX(y + 2) - taxiX(y - 2)) / 100 * w, .04 * h) * 180 / Math.PI;
      const up = smooth(clamp((y - T.lift[0]) / (T.lift[1] - T.lift[0])));
      ground.style.transform = "translate3d(0, " + (-(y - jetY()) / T.ground * 100).toFixed(3) + "%, 0)";
      const place = "translate3d(" + (x / 100 * w).toFixed(1) + "px, 0, 0) translate(-50%, -50%)";
      jet.style.transform = place + " rotate(" + angle.toFixed(2) + "deg) scale(" + (1 + up * .32).toFixed(4) + ")";
      const off = h * (.05 + up * .16);
      shadow.style.transform = place + " translate(" + (-off * .9).toFixed(1) + "px, " + (off * .8).toFixed(1) + "px) rotate(" +
        angle.toFixed(2) + "deg) scale(" + (1 - up * .08).toFixed(4) + ")";
      shadow.style.opacity = (.62 * (1 - up * .85)).toFixed(3);
      shadow.style.filter = "blur(" + (2 + up * 12).toFixed(1) + "px)";
      const active = Math.max(0, T.stations.reduce((n, s) => y >= s - 6 ? n + 1 : n, 0) - 1);
      steps.forEach((step, i) => {
        step.classList.toggle("is-on", i === active || (!narrow && i < active));
        step.classList.toggle("is-now", i === active);
      });
    }
    function update() {
      frame = 0;
      if (still.matches) {
        draw(.42);
        steps.forEach(step => step.classList.add("is-on"));
        return;
      }
      const box = section.getBoundingClientRect();
      draw(clamp(-box.top / Math.max(1, box.height - stage.clientHeight)));
    }
    const request = () => { if (near && !frame) frame = requestAnimationFrame(update); };
    new IntersectionObserver(([entry]) => { near = entry.isIntersecting; request(); }, { rootMargin: "50% 0px" }).observe(section);
    addEventListener("scroll", request, { passive: true });
    addEventListener("resize", () => { narrow = narrowQuery.matches; paint(); near = true; request(); });
    for (const query of [narrowQuery, still]) query.addEventListener("change", () => {
      narrow = narrowQuery.matches; section.classList.toggle("is-still", still.matches); paint(); update();
    });
    section.classList.toggle("is-still", still.matches);
    paint();
    update();
    return { feed(next) { data = next; fill(); } };
  }
  const runway = taxi();

  // Section rail: one short tick per section on the right edge. The current section's tick is
  // longer; hover or focus names it; a press jumps there.
  function sectionRail() {
    const stops = [[".mast", "replay", "Replay"], [".why", "why", "Forecast drivers"], [".gates", "gates", "Cedar gates"], ["#taxi", "taxi", "Runway"], ["#how", "how", "How it is built"],
      ["#comparison", "comparison", "Results"], [".calib", "calibration", "Calibration"], ["footer", "sources", "Sources"]]
      .map(([selector, id, name]) => ({ node: document.querySelector(selector), id, name }))
      .filter(stop => stop.node);
    if (stops.length < 2) return;
    const rail = Object.assign(document.createElement("nav"), { className: "rail" });
    rail.setAttribute("aria-label", "Sections");
    const links = stops.map(({ node, id, name }) => {
      if (!node.id) node.id = id;
      const link = Object.assign(document.createElement("a"), { href: "#" + node.id });
      link.append(Object.assign(document.createElement("span"), { className: "rail-label", textContent: name }));
      link.onclick = event => {
        event.preventDefault();
        node.scrollIntoView({ block: "start", behavior: still.matches ? "auto" : "smooth" });
        if (!node.matches("a, button, input, [tabindex]")) node.setAttribute("tabindex", "-1");
        node.focus({ preventScroll: true });
      };
      rail.append(link);
      return link;
    });
    document.body.append(rail);
    let frame = 0;
    const mark = () => {
      frame = 0;
      const line = innerHeight * .35, end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const at = end ? stops.length - 1 : Math.max(0, stops.reduce((n, stop, i) => stop.node.getBoundingClientRect().top <= line ? i : n, 0));
      links.forEach((link, i) => i === at ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current"));
    };
    addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(mark); }, { passive: true });
    addEventListener("resize", mark);
    mark();
  }
  sectionRail();

  // How it is built: a route board. The track fills with scroll, each stop lights when the
  // track reaches it and its status flips in once. Without Motion, or with reduced motion,
  // the whole route is shown lit and still.
  function howRoute() {
    const how = el("how"), route = el("route"), fill = el("route-fill");
    if (!how || !route || !fill) return;
    const stops = [...route.querySelectorAll(".stop")];
    const tag = stop => stop.querySelector(".stop-tag .flap");
    const m = engine();
    if (!m || !m.scroll || !m.inView) {
      motion.flap(el("how-route"), el("how-route").textContent);
      for (const stop of stops) { stop.classList.add("is-lit"); motion.flap(tag(stop), tag(stop).textContent); }
      return;
    }
    how.classList.add("is-moving");
    m.inView(how.querySelector(".how-head"), () => motion.flap(el("how-route"), el("how-route").textContent), { amount: .6 });
    for (const item of how.querySelectorAll(".leg-name, .stop, .handoff")) {
      const order = Array.prototype.indexOf.call(item.parentElement.children, item);
      m.inView(item, node => {
        m.animate(node, { opacity: [0, 1], x: [-14, 0] }, { duration: .5, delay: .06 * order, ease });
      }, { amount: .4 });
    }
    const flipped = new WeakSet();
    m.scroll(progress => {
      fill.style.transform = "scaleY(" + progress + ")";
      const inset = 6.4, reach = inset + progress * (route.offsetHeight - 2 * inset);
      for (const stop of stops) {
        const lit = reach >= stop.offsetTop + 24;
        stop.classList.toggle("is-lit", lit);
        if (lit && !flipped.has(stop)) { flipped.add(stop); motion.flap(tag(stop), tag(stop).textContent); }
      }
    }, { target: route, offset: ["start 0.7", "end 0.55"] });
  }
  howRoute();

  // What drives this forecast. The frozen model is a logistic score with a monotone calibration,
  // so a released probability splits exactly into one push per input on the log-odds scale.
  // Nothing here runs until Cedar has released the forecast, and the breakdown is shown only
  // when the recorded inputs reproduce the released number.
  function explainer(manifest, changed) {
    const hourOf = format({ hour: "2-digit", hourCycle: "h23" });
    const signed = v => (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toLocaleString("en-GB");
    const times = v => "\u00d7" + (v >= 10 ? Math.round(v).toLocaleString("en-GB") : v.toPrecision(2));
    // The headline verdict keeps the site's "<0.1%" floor; the breakdown needs the small numbers to compare.
    const fine = p => p >= .001 ? percent(p) : (100 * p).toPrecision(2);
    const groups = [
      ["Visibility at issue", [0, 3, 4], x => metres({ metres: x[0], low: x[3] === 1, high: x[4] === 1 })],
      ["Change over 1 hour", [1], x => signed(x[1]) + " m"],
      ["Change over 3 hours", [2], x => signed(x[2]) + " m"],
      ["Dew-point spread", [5], x => x[5] + " \u00b0C"],
      ["Wind", [6], x => x[6] + " kt"],
      ["Time of day", [7, 8], (x, hour) => String(hour).padStart(2, "0") + " h IST"],
    ];
    const fields = [[0, "Visibility at issue", 50, " m"], [1, "Change over 1 hour", 50, " m"],
      [2, "Change over 3 hours", 50, " m"], [5, "Dew-point spread", 1, " \u00b0C"], [6, "Wind", 1, " kt"]];
    const ranged = [0, 1, 2, 5, 6];
    let model = null, version = 0, now = null, what = null, top = null;

    const logit0 = m => -(m.sigmoid.a * m.logistic.intercept + m.sigmoid.b);
    const push = (m, x, i) => -m.sigmoid.a * m.logistic.coefficients[i] * (x[i] - m.transform.mean[i]) / m.transform.scale[i];
    const sigmoid = l => { const e = Math.exp(-Math.abs(l)); return l >= 0 ? 1 / (1 + e) : e / (1 + e); };
    const prob = (m, x) => sigmoid(x.reduce((sum, _, i) => sum + push(m, x, i), logit0(m)));

    async function verified(path, digest) {
      if (typeof digest !== "string") throw new Error("No digest");
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable");
      const bytes = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      if (Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") !== digest) throw new Error("Digest mismatch");
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    function inputs(data, hour) {
      if (Array.isArray(data.features) && data.features.length === 9) {
        const x = data.features.map((v, i) => v === null && (i === 5 || i === 6) ? model.transform.medians[i] : v);
        return x.every(Number.isFinite) ? x : null;
      }
      const h = data.history, extra = data.policyInputs;
      if (!Array.isArray(h) || h.length !== 4 || h.some(r => !Number.isFinite(r.metres)) || !extra) return null;
      const v = h[3].metres, angle = 2 * Math.PI * hour / 24;
      return [v, v - h[2].metres, v - h[0].metres, Number(h[3].low), Number(h[3].high), extra.spread, extra.wind, Math.sin(angle), Math.cos(angle)];
    }
    function status(message) {
      now = top = null;
      el("why-status").hidden = false;
      text("why-status", message);
      el("why-body").hidden = true;
      changed();
    }
    function tipping(x) {
      const cut = model.policy.cutoff_permille;
      if (cut === null) return "";
      const goal = Math.log((cut - .5) / (1000 - cut + .5));
      const rest = x.reduce((sum, _, i) => i === 0 || i === 3 ? sum : sum + push(model, x, i), logit0(model)) +
        push(model, x.map((v, i) => i === 3 ? 0 : v), 3);
      const k = -model.sigmoid.a * model.logistic.coefficients[0] / model.transform.scale[0];
      const at = model.transform.mean[0] + (goal - rest) / k;
      const [low, high] = [model.transform.lower[0], model.transform.upper[0]];
      const lead = "Holding the trends, dew-point spread, wind and hour as recorded, ";
      if (at >= high) return lead + "the model would alert at any visibility up to " + high.toLocaleString("en-GB") + " m.";
      if (at < low) return lead + "no visibility in the model's range reaches its alert cutoff.";
      return lead + "the model reaches its " + (cut / 10).toFixed(1) + "% alert cutoff at <b>" +
        (Math.floor(at / 10) * 10).toLocaleString("en-GB") + " m</b> or lower. This hour read " + metres({ metres: x[0] }) + ".";
    }
    function render() {
      const { x, hour, p } = now;
      el("why-status").hidden = true;
      el("why-body").hidden = false;
      el("why-base").innerHTML = "An hour with average training inputs scores <b>" + fine(sigmoid(logit0(model))) +
        "%</b>. This hour's inputs take the model to <b>" + fine(p) + "%</b>.";
      const rows = groups.map(([name, index, show]) => ({ name, value: show(x, hour), push: index.reduce((s, i) => s + push(model, x, i), 0) }))
        .sort((a, b) => Math.abs(b.push) - Math.abs(a.push));
      const widest = Math.max(...rows.map(r => Math.abs(r.push)), 1e-9);
      el("drivers").replaceChildren(...rows.map(row => {
        const item = document.createElement("li");
        const label = Object.assign(document.createElement("span"), { className: "driver-name" });
        label.append(Object.assign(document.createElement("b"), { textContent: row.name }), Object.assign(document.createElement("span"), { textContent: row.value }));
        const bar = Object.assign(document.createElement("span"), { className: "driver-bar" });
        bar.setAttribute("aria-hidden", "true");
        const fill = Object.assign(document.createElement("i"), { className: row.push < 0 ? "is-down" : "" });
        fill.style.width = (50 * Math.abs(row.push) / widest).toFixed(2) + "%";
        fill.style[row.push < 0 ? "right" : "left"] = "50%";
        bar.append(fill);
        const value = Object.assign(document.createElement("span"), { className: "driver-x" });
        value.append(Object.assign(document.createElement("span"), { className: "sr", textContent: row.push < 0 ? "lowers the odds, " : "raises the odds, " }), times(Math.exp(row.push)));
        item.append(label, bar, value);
        return item;
      }));
      top = rows.slice(0, 2).map(r => [r.name, times(Math.exp(r.push))]);
      el("why-tip").innerHTML = tipping(x);
      what = x.slice();
      el("whatif-fields").replaceChildren(...fields.map(([index, name, step, unit], n) => {
        const label = document.createElement("label");
        const output = document.createElement("output");
        const input = Object.assign(document.createElement("input"), { type: "range", step,
          min: model.transform.lower[ranged.indexOf(index)], max: model.transform.upper[ranged.indexOf(index)] });
        input.value = x[index];
        input.dataset.index = index;
        const say = () => {
          output.textContent = (index === 1 || index === 2 ? signed(what[index]) : what[index].toLocaleString("en-GB")) + unit;
          input.setAttribute("aria-valuetext", output.textContent);
        };
        input.oninput = () => {
          what[index] = Number(input.value);
          if (index === 0) { what[3] = Number(what[0] === 0); what[4] = Number(what[0] === 10000); }
          say();
          update();
        };
        say();
        label.append(name, output, input);
        return label;
      }));
      update();
      changed();
    }
    // Same withholding rules as model.js: out-of-range inputs and the band around the cutoff.
    function judge(x) {
      const p = prob(model, x), q = Math.floor(p * 1000 + .5);
      const cut = model.policy.cutoff_permille, band = model.policy.band_permille;
      const out = ranged.findIndex((index, i) => x[index] < model.transform.lower[i] || x[index] > model.transform.upper[i]);
      if (out >= 0) return { p, status: "withheld", verdict: "Outside the training range for " + fields[out][1].toLowerCase() + ", so the policy would withhold this forecast." };
      const near = cut !== null && Math.abs(q - cut) <= band;
      return { p, status: near ? "withheld" : cut !== null && q >= cut ? "alert" : "clear",
        verdict: (cut === null ? "" : q >= cut ? "At or above the " + (cut / 10).toFixed(1) + "% cutoff: the model would alert." :
          "Below the " + (cut / 10).toFixed(1) + "% cutoff: no alert.") +
          (near ? " This close to the cutoff, the policy withholds the forecast." : "") };
    }
    function update() {
      const { p, verdict } = judge(what);
      const same = what.every((v, i) => v === now.x[i]);
      text("whatif-risk", fine(p) + "%");
      el("whatif-fill").style.transform = "scaleX(" + p + ")";
      text("whatif-verdict", (same ? "Recorded inputs. " : "Hypothetical inputs. ") + verdict);
    }
    el("whatif-reset").onclick = () => {
      if (!now) return;
      what = now.x.slice();
      for (const input of el("whatif-fields").querySelectorAll("input")) input.value = what[input.dataset.index];
      for (const input of el("whatif-fields").querySelectorAll("input")) input.dispatchEvent(new Event("input"));
    };
    return {
      top: () => top,
      // The readings the model reads, keyed by history index: 3 is the issue hour,
      // 2 is one hour before and 0 is three hours before. Index 1 is not a model input.
      readings: () => now ? { 0: now.x[0] - now.x[2], 2: now.x[0] - now.x[1], 3: now.x[0] } : null,
      range: () => [model.transform.lower[0], model.transform.upper[0]],
      probe(r) {
        if (!now) return null;
        const x = now.x.slice(), v = r[3];
        x[0] = v; x[1] = v - r[2]; x[2] = v - r[0]; x[3] = Number(v === 0); x[4] = Number(v === 10000);
        const { p, status, verdict } = judge(x);
        return { p, status, verdict, risk: p < 1e-4 ? "<0.01%" : fine(p) + "%" };
      },
      reset() { version++; status("Commit the forecast to see which inputs pushed the risk up or down."); },
      async show(ticket) {
        const mine = ++version, p = ticket.decision.probability;
        if (p === null) return status("Cedar withheld this forecast, so its breakdown stays hidden too.");
        try {
          model ??= await verified("model.json", manifest.modelHash);
          const slot = manifest.issues.find(s => s.issue === ticket.issue);
          const data = await verified("issues/" + ticket.issue.slice(0, 13).replace(/[-T]/g, "") + ".json", slot?.digest);
          if (mine !== version) return;
          const hour = Number(hourOf.format(Date.parse(ticket.issue)));
          const x = inputs(data, hour);
          if (!x || Math.abs(prob(model, x) - p) > 1e-9) {
            return status("Breakdown unavailable: the recorded inputs did not reproduce the released forecast.");
          }
          now = { x, hour, p };
          render();
        } catch {
          if (mine === version) status("Breakdown unavailable: the model or issue file could not be verified.");
        }
      },
    };
  }

  // Keep the horizon empty between the last input and the exact target.
  // A line across the gap would imply an observation at the intermediate hour.
  // Chart scrubber: arrow keys or the pointer step through the known readings and the revealed
  // actual. The sealed future is never in the list, so scrubbing cannot leak it.
  const cursor = { points: [], at: -1, on: false, box: null };
  function drawScrub() {
    const svg = el("plot"), point = cursor.points[cursor.at];
    svg.querySelector(".scrub")?.remove();
    svg.classList.toggle("is-scrubbing", cursor.on && !!point);
    if (!cursor.on || !point) return;
    const make = (type, attrs, parent) => {
      const item = document.createElementNS("http://www.w3.org/2000/svg", type);
      for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
      return parent.appendChild(item);
    };
    const { top, bottom, left, right } = cursor.box;
    const group = make("g", { class: "scrub", "aria-hidden": "true" }, svg);
    make("line", { x1: point.x, x2: point.x, y1: top, y2: bottom }, group);
    make("circle", { cx: point.x, cy: point.y, r: 9 }, group);
    const pad = 6, above = point.y - 22 > top;
    const label = make("text", { x: point.x, y: above ? point.y - 18 : point.y + 28, "text-anchor": "middle" }, group);
    label.textContent = point.label;
    const box = label.getBBox(), shift = Math.min(right - pad - box.x - box.width, Math.max(left + pad - box.x, 0));
    label.setAttribute("x", point.x + shift);
    group.insertBefore(make("rect", { x: box.x + shift - pad, y: box.y - 3, width: box.width + 2 * pad, height: box.height + 6 }, group), label);
  }
  function scrubTo(index) {
    const svg = el("plot"), count = cursor.points.length;
    if (!count) return;
    cursor.at = Math.max(0, Math.min(count - 1, index));
    const point = cursor.points[cursor.at];
    svg.setAttribute("aria-valuemax", String(count - 1));
    svg.setAttribute("aria-valuenow", String(cursor.at));
    svg.setAttribute("aria-valuetext", point.text);
    drawScrub();
  }

  // What-if probe: hypothetical readings drawn over the real ones, in ink, never in sea.
  // v and base map history index to metres for the three readings the model reads.
  const ghost = { v: null, base: null, geo: null, drag: -1 };
  function drawGhost() {
    const svg = el("plot"), g = ghost.geo;
    svg.querySelector(".ghost")?.remove();
    if (!ghost.v || !g) return;
    const make = (type, attrs, parent) => {
      const item = document.createElementNS("http://www.w3.org/2000/svg", type);
      for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
      return parent.appendChild(item);
    };
    const group = make("g", { class: "ghost", "aria-hidden": "true" }, svg);
    const keys = [0, 2, 3].filter(i => g.points[i]);
    const at = i => [g.points[i][0], i in ghost.v ? Math.max(g.top, g.y(ghost.v[i])) : g.points[i][1]];
    const moved = keys.some(i => ghost.v[i] !== ghost.base[i]);
    if (moved) {
      const path = g.points.map((p, i) => p && at(i)).filter(Boolean);
      make("path", { d: "M" + path.map(p => p.join(",")).join(" L"), class: "ghost-line" }, group);
    }
    for (const i of keys) {
      const [cx, cy] = at(i), changed = ghost.v[i] !== ghost.base[i];
      make("circle", { cx, cy, r: 16, class: "ghost-grab", "data-i": i }, group);
      make("circle", { cx, cy, r: changed ? 5.5 : i === 3 ? 10 : 8, class: changed ? "ghost-dot" : "ghost-ring" }, group);
    }
  }

  function plot(history, actual, fresh) {
    const svg = el("plot");
    const width = svg.clientWidth, height = svg.clientHeight;
    if (!width || !history) return;
    svg.replaceChildren();
    const compact = width < 520;
    const left = compact ? 40 : 54, right = width - (compact ? 12 : 20), top = 16, bottom = height - 28;
    const last = history.length - 1;
    const start = Date.parse(history[0].issue), issue = Date.parse(history[last].issue), end = issue + 2 * H;
    const x = ms => left + (right - left) * (ms - start) / (end - start);
    const values = [...history, ...(actual ? [actual] : [])].filter(p => p.metres !== null).map(p => p.metres);
    const ceiling = Math.max(1000, Math.ceil(Math.max(...values, 0) / 500) * 500);
    const y = m => bottom - (bottom - top) * m / ceiling;
    function node(type, attrs, parent = svg) {
      const item = document.createElementNS("http://www.w3.org/2000/svg", type);
      for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
      parent.append(item);
      return item;
    }
    function label(px, py, content, cls, anchor = "middle", parent = svg) {
      node("text", { x: px, y: py, class: cls, "text-anchor": anchor }, parent).textContent = content;
    }
    const pattern = node("pattern", { id: "veil", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, node("defs", {}));
    node("line", { x1: 0, y1: 0, x2: 0, y2: 7, class: "hatch" }, pattern);
    node("rect", { x: left, y: y(500), width: right - left, height: bottom - y(500), class: "band" });
    const step = ceiling > 2000 ? 1000 : 500;
    for (let m = 0; m <= ceiling; m += step) {
      if (m !== 500) node("line", { x1: left, x2: right, y1: y(m), y2: y(m), class: "grid" });
      label(left - 7, y(m) + 4, m.toString(), m === 500 ? "tick tick-thr" : "tick", "end");
    }
    for (let at = start, i = 0; at <= end; at += H, i++) {
      node("line", { x1: x(at), x2: x(at), y1: top, y2: bottom, class: "grid" });
      if (at === issue || at === end || (!compact && i % 2 === 0) || (compact && i === 0)) {
        label(x(at), bottom + 19, time.format(at), at === issue ? "tick tick-now" : "tick");
      }
    }
    const issueX = x(issue), endX = x(end);
    const veil = !actual || fresh ? node("rect", { x: issueX, y: top, width: right - issueX, height: bottom - top, fill: "url(#veil)", class: "veil" }) : null;
    // A high last reading puts its value label at the top of the veil, so the seal note drops to the floor.
    const lastY = history[last].metres === null ? bottom : y(history[last].metres);
    if (!actual) label((issueX + right) / 2, lastY < top + 40 ? bottom - 10 : top + 16, "Sealed until " + time.format(end), "veil-label");
    node("line", { x1: left, x2: right, y1: y(500), y2: y(500), class: "threshold" });
    label(left + 6, y(500) - 7, "500 m", "tick-thr", "start");
    node("line", { x1: issueX, x2: issueX, y1: top, y2: bottom, class: "now" });
    node("line", { x1: endX, x2: endX, y1: top, y2: bottom, class: "target" });
    let segment = [];
    const lines = [];
    function finishLine() {
      if (segment.length > 1) lines.push(node("path", { d: "M" + segment.map(p => p.join(",")).join(" L"), class: "observed" }));
      segment = [];
    }
    history.forEach(point => {
      if (point.metres === null) finishLine();
      else segment.push([x(Date.parse(point.issue)), y(point.metres)]);
    });
    finishLine();
    history.forEach((point, i) => {
      const px = x(Date.parse(point.issue));
      if (point.metres === null) return label(px, bottom - 8, "No report", "missing");
      const mark = node("circle", { cx: px, cy: y(point.metres), r: i === last ? 5.5 : 3.5, class: i === last ? "dot dot-now" : "dot" });
      node("title", {}, mark).textContent = time.format(Date.parse(point.issue)) + " IST, " + metres(point);
      if (i === last) label(px + 9, y(point.metres) - 9, metres(point), "dot-label", "start");
    });
    let mark = null;
    if (actual && actual.metres !== null) {
      const low = actual.metres < 500;
      mark = node("g", { class: low ? "actual is-low" : "actual" });
      node("line", { x1: endX, x2: endX, y1: y(500), y2: y(actual.metres), class: "stem" }, mark);
      node("circle", { cx: endX, cy: y(actual.metres), r: 7, class: "hit" }, mark);
      label(endX - 11, !low ? y(actual.metres) - 12 : y(actual.metres) + 24 < bottom ? y(actual.metres) + 18 : y(500) - 8, metres(actual) + " at " + time.format(end), "dot-label", "end", mark);
      mark.style.transformOrigin = endX + "px " + y(actual.metres) + "px";
    }
    const known = [...history, ...(actual ? [actual] : [])].filter(p => p.metres !== null);
    const before = cursor.points.length;
    cursor.box = { top, bottom, left, right };
    ghost.geo = history.length !== 4 ? null : { top, bottom, ceiling, y,
      points: history.map(p => p.metres === null ? null : [x(Date.parse(p.issue)), y(p.metres)]) };
    cursor.points = known.map(p => {
      const at = Date.parse(p.issue);
      return { x: x(at), y: y(p.metres), label: time.format(at) + " · " + metres(p), text: stamp(at) + ", " + metres(p) };
    });
    // A new hour starts at its issue reading; a reveal keeps the reader's place.
    if (fresh || before !== cursor.points.length || cursor.at < 0) cursor.at = Math.max(0, known.indexOf(history[last]));
    if (fresh && actual) cursor.at = cursor.points.length - 1;
    scrubTo(cursor.at);
    const points = actual ? [...history, actual] : history;
    text("description", points.map(p => stamp(Date.parse(p.issue)) + " " + metres(p)).join(". "));
    drawGhost();
    if (fresh && !actual) lines.forEach(motion.draw);
    if (fresh && actual) motion.lift(veil, mark);
  }

  function calibration() {
    const svg = el("calplot");
    if (!svg || !svg.clientWidth) return;
    svg.replaceChildren();
    const width = svg.clientWidth, height = svg.clientHeight;
    const left = 46, right = width - 14, top = 12, bottom = height - 36;
    const x = v => left + (right - left) * v, y = v => bottom - (bottom - top) * v;
    const node = (type, attrs) => {
      const item = document.createElementNS("http://www.w3.org/2000/svg", type);
      for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
      svg.append(item);
      return item;
    };
    for (const v of [0, .25, .5, .75, 1]) {
      node("line", { x1: left, x2: right, y1: y(v), y2: y(v), class: "grid" });
      node("text", { x: left - 6, y: y(v) + 4, class: "tick", "text-anchor": "end" }).textContent = v * 100 + "%";
      node("text", { x: x(v), y: bottom + 17, class: "tick", "text-anchor": "middle" }).textContent = v * 100 + "%";
    }
    node("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), class: "diagonal" });
    node("text", { x: (left + right) / 2, y: height - 3, class: "tick", "text-anchor": "middle" }).textContent = "Mean forecast";
    node("text", { x: left + 6, y: top + 12, class: "tick" }).textContent = "Observed";
    for (const [mean, observed, low, high, count] of JSON.parse(svg.dataset.bins)) {
      node("line", { x1: x(mean), x2: x(mean), y1: y(low), y2: y(high), class: "interval" });
      node("circle", { cx: x(mean), cy: y(observed), r: 5, class: "bin" });
      node("text", { x: x(mean) + 9, y: y(observed) + 4, class: "tick" }).textContent = count;
    }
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

  // One board row per Cedar action. The separators stay in the text so the
  // row reads the same to a screen reader as it does on the board.
  function row(parts, cls) {
    const line = document.createElement("div");
    line.className = cls;
    parts.forEach((part, i) => {
      if (i) line.append(Object.assign(document.createElement("span"), { className: "sep", textContent: " · " }));
      line.append(Object.assign(document.createElement("span"), { textContent: part }));
    });
    return line;
  }

  function showPolicy(ticket, scene, saved) {
    const policy = ticket.policy;
    if (!policy) return;
    const output = el("policy");
    output.hidden = false;
    el("gates-wait").hidden = true;
    output.append(row(["Cedar WASM", policy.version], "gate-head"));
    const rows = policy.traces.map(trace => {
      const line = row([trace.action, trace.decision, trace.determining_rules.join(", "), ...trace.errors].filter(Boolean), "gate");
      line.dataset.decision = trace.decision.toLowerCase();
      return line;
    });
    output.append(...rows);
    motion.rows(rows);
    if (ticket.decision.probability !== null) {
      output.append(row(["Tuning observations in this bin", String(policy.support)], "gate-note"));
      if (saved && scene !== "hero") return;
      el("sandbox").hidden = false;
      el("minimum").value = policy.support + 1;
      el("minimum").oninput();
    }
  }

  function comparison(report, year) {
    const output = el("final-results");
    const m = report.displayed, hard = report.methods.hard_persistence;
    const pct = n => n == null ? "unavailable" : (100 * n).toFixed(1) + "%";
    const interval = name => report.intervals[name].ci95?.map(pct).join(" to ") || "unavailable";
    const heading = document.createElement("h3");
    heading.textContent = year + "–" + (Number(year) + 1) + " · Saved decisions";
    output.append(heading);
    for (const line of [
      "Whiteout flagged " + m.tp + " of " + m.positives + " low readings. Recall was " + pct(m.recall) +
        " (95% interval " + interval("recall") + "). Persistence flagged " + hard.tp + ".",
      "False-alert hours · Whiteout " + m.fp + " · Persistence " + hard.fp + ". The cutoff stayed fixed.",
      "Released " + report.released + " of " + report.eligible + " decisions. " +
        m.positive_abstentions + " withheld low readings count as misses.",
    ]) {
      const lineNode = document.createElement("p");
      lineNode.textContent = line;
      output.append(lineNode);
    }
    output.hidden = false;
  }

  async function start() {
    const replay = await WhiteoutReplay.open();
    const { issues, hero, random, misses = [], abstention, saved, example, report } = replay.manifest;
    const scenes = { hero, random, worst: misses[0], abstention, example };
    const notes = saved ? {
      hero: "Featured winter night. Cedar checks the saved forecast before release.",
      random: "Seeded random day from the saved winter, selected by date hash.",
      worst: "Review case from the saved winter. Reveal the reading to see why it was selected.",
      abstention: "Four consecutive hourly readings are required. A gap can lead Cedar to withhold the forecast.",
    } : {
      hero: "A night from the tuning winter. Only observations through the issue time enter the model.",
      random: "A reproducible random day from the tuning winter, selected by date hash.",
      worst: "A case from the tuning winter. Reveal the reading to see why this hour was selected.",
      abstention: "A tuning case where the model could not issue a forecast.",
    };
    if (saved) el("random").firstChild.textContent = "Seeded random day";
    if (example) el("example").hidden = false;
    if (report) comparison(report, hero.slice(0, 4));
    // The development archive adds date and hour controls; the saved release has scenes only.
    const scrub = Boolean(el("day")) && issues.every(slot => slot.date);
    const dates = new Map(), slots = new Map(issues.map(slot => [slot.issue, slot]));
    if (scrub) for (const slot of issues) {
      if (!dates.has(slot.date)) {
        dates.set(slot.date, []);
        el("day").add(new Option(day.format(Date.parse(slot.issue)), slot.date));
      }
      dates.get(slot.date).push(slot);
    }
    let history, actual, active, scene, issued = null, revision = 0, ticketNow = null;
    const why = explainer(replay.manifest, () => { syncRunway(); syncProbe(); });
    const tags = { alert: "Alert", clear: "No alert", withheld: "Withheld" };
    const names = [[0, "3 h before"], [1, "2 h before"], [2, "1 h before"], [3, "Issue hour"]];
    function sayProbe() {
      const result = why.probe(ghost.v);
      if (!result) return;
      for (const i of [0, 2, 3]) {
        const input = el("probe-" + i);
        if (!input) continue;
        const shown = metres({ metres: ghost.v[i] }), changed = ghost.v[i] !== ghost.base[i];
        input.nextElementSibling.textContent = shown;
        input.setAttribute("aria-valuetext", shown + (changed ? ", recorded " + metres({ metres: ghost.base[i] }) : ", as recorded"));
        input.closest("li").classList.toggle("is-changed", changed);
      }
      const moved = [0, 2, 3].some(i => ghost.v[i] !== ghost.base[i]);
      text("probe-risk", result.risk);
      el("probe-fill").style.transform = "scaleX(" + result.p + ")";
      const tag = tags[result.status];
      if (el("probe-tag").dataset.v !== tag) { el("probe-tag").dataset.v = tag; motion.flap(el("probe-tag"), tag); }
      el("probe-reset").disabled = !moved;
      text("probe-out", (moved ? "Hypothetical readings: " : "Recorded readings: ") + result.risk + " risk. " + result.verdict);
      drawGhost();
    }
    function syncProbe() {
      const base = why.readings();
      el("probe").hidden = !base || !history || history.length !== 4;
      if (el("probe").hidden) { ghost.v = ghost.base = null; drawGhost(); return; }
      ghost.base = base;
      ghost.v = { ...base };
      const [low, high] = why.range();
      el("probe-rows").replaceChildren(...names.map(([i, name]) => {
        const row = Object.assign(document.createElement("li"), { className: "probe-row" });
        const clock = time.format(Date.parse(history[i].issue));
        row.append(Object.assign(document.createElement("span"), { className: "probe-time", textContent: clock }),
          Object.assign(document.createElement("b"), { className: "probe-label", textContent: name }));
        if (!(i in base)) {
          row.classList.add("is-locked");
          row.append(Object.assign(document.createElement("span"), { className: "probe-skip", textContent: "Not a model input" }),
            Object.assign(document.createElement("output"), { textContent: metres(history[i]) }));
          return row;
        }
        const input = Object.assign(document.createElement("input"), { type: "range", id: "probe-" + i, min: low, max: high, step: 50 });
        input.value = base[i];
        input.setAttribute("aria-label", "Reading at " + clock + " IST, " + name);
        input.addEventListener("input", () => { ghost.v[i] = Number(input.value); sayProbe(); });
        row.append(input, document.createElement("output"));
        return row;
      }));
      el("probe-tag").dataset.v = "";
      sayProbe();
    }
    el("probe-reset").addEventListener("click", () => {
      if (!ghost.base) return;
      ghost.v = { ...ghost.base };
      for (const i of [0, 2, 3]) if (el("probe-" + i)) el("probe-" + i).value = ghost.base[i];
      sayProbe();
    });
    function dragProbe(event) {
      const g = ghost.geo, input = el("probe-" + ghost.drag);
      if (!g || !input) return;
      const py = event.clientY - el("plot").getBoundingClientRect().top;
      const [low, high] = why.range();
      const v = Math.round(g.ceiling * (g.bottom - py) / (g.bottom - g.top) / 50) * 50;
      input.value = Math.max(low, Math.min(high, g.ceiling, v));
      input.dispatchEvent(new Event("input"));
    }
    const syncRunway = () => runway?.feed({ history, actual, ticket: ticketNow, drivers: why.top(),
      outcome: document.body.dataset.state === "revealed" ? { model: el("model").textContent } : null });
    new ResizeObserver(() => { plot(history, actual); calibration(); }).observe(document.body);
    const chart = el("plot");
    chart.setAttribute("role", "slider");
    chart.setAttribute("tabindex", "0");
    chart.setAttribute("aria-valuemin", "0");
    chart.addEventListener("focus", () => { cursor.on = true; drawScrub(); });
    chart.addEventListener("blur", () => { cursor.on = false; drawScrub(); });
    chart.addEventListener("keydown", event => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (step) scrubTo(cursor.at + step);
      else if (event.key === "Home") scrubTo(0);
      else if (event.key === "End") scrubTo(Infinity);
      else return;
      event.preventDefault();
    });
    chart.addEventListener("pointerdown", event => {
      const grab = event.target.closest(".ghost-grab");
      if (!grab || !ghost.v) return;
      ghost.drag = Number(grab.dataset.i);
      cursor.on = false;
      drawScrub();
      chart.setPointerCapture(event.pointerId);
      chart.classList.add("is-dragging");
      event.preventDefault();
    });
    const drop = () => { ghost.drag = -1; chart.classList.remove("is-dragging"); };
    chart.addEventListener("pointerup", drop);
    chart.addEventListener("pointercancel", drop);
    chart.addEventListener("pointermove", event => {
      if (ghost.drag >= 0) return dragProbe(event);
      if (!cursor.points.length || event.pointerType === "touch") return;
      const px = event.clientX - chart.getBoundingClientRect().left;
      cursor.on = true;
      scrubTo(cursor.points.reduce((best, p, i) => Math.abs(p.x - px) < Math.abs(cursor.points[best].x - px) ? i : best, 0));
    });
    chart.addEventListener("pointerleave", () => { if (document.activeElement !== chart) { cursor.on = false; drawScrub(); } });

    function setState(state) {
      document.body.dataset.state = state;
      if (state === "loading") ticketNow = null;
      syncRunway();
      const order = ["ready", "committed", "gated", "revealed"];
      const at = state === "committed" ? 2 : order.indexOf(state);
      document.querySelectorAll(".story li").forEach((item, i) => {
        item.dataset.status = i < at ? "done" : i === at ? "current" : "next";
        if (i === at) item.setAttribute("aria-current", "step"); else item.removeAttribute("aria-current");
      });
    }
    function announce(message) {
      text("announce", "");
      requestAnimationFrame(() => text("announce", message));
    }

    async function seek(slot, selection = "") {
      const version = ++revision;
      active = slot;
      scene = selection;
      history = actual = null;
      why.reset();
      setState("loading");
      el("policy").hidden = el("sandbox").hidden = true;
      el("gates-wait").hidden = false;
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
      document.body.removeAttribute("data-release");
      document.body.removeAttribute("data-low");
      el("meter-fill").style.transform = "scaleX(0)";
      text("reading", "—");
      text("description", "");
      text("stage", "Loading archive…");
      text("verdict", "Sealed");
      text("reason", "Commit the forecast, then reveal the airport reading two hours on.");
      text("actual", "");
      text("model", "Waiting");
      text("action-label", "Commit forecast");
      text("hint", "Cedar checks the forecast before it is shown");
      text("keyTarget", "Future hidden");
      el("keyTarget").removeAttribute("data-revealed");
      const at = Date.parse(slot.issue);
      text("issued", stamp(at));
      text("target", stamp(at + 2 * H));
      board(at);
      for (const id of Object.keys(scenes)) el(id)?.setAttribute("aria-pressed", String(id === scene));
      text("context", notes[scene] || "Development archive. Gaps mark missing readings. Times are local to Delhi.");
      if (scrub) {
        const hours = dates.get(slot.date);
        el("day").value = slot.date;
        const missing = hours.filter(h => h.missing).length;
        text("gaps", missing ? missing + " missing " + (missing === 1 ? "hour" : "hours") : "");
        text("start", clock(hours[0].hour));
        text("end", clock(hours.at(-1).hour));
        el("hour").replaceChildren(...hours.map(h => new Option(clock(h.hour) + (h.missing ? " · Gap" : ""), h.hour)));
        el("hour").value = slot.hour;
        const slider = el("time");
        slider.min = hours[0].hour;
        slider.max = hours.at(-1).hour;
        slider.value = slot.hour;
        slider.setAttribute("aria-valuetext", stamp(at) + (slot.missing ? ", missing" : ""));
      }
      try {
        const input = await replay.seek(slot.issue);
        if (version !== revision || !input) return;
        history = input.history;
        plot(history, null, true);
        const reading = history.at(-1);
        text("reading", metres(reading));
        motion.flap(el("metar"), "VIDP " + day.format(at).toUpperCase() + " " + time.format(at) + " IST VIS " +
          (reading.metres === null ? "////" : String(reading.metres).padStart(4, "0")) + " M");
        text("stage", "Future hidden");
        if (slot.missing || selection === "abstention") text("reason", "The earlier hourly reading is missing.");
        el("instrument").dataset.issue = slot.issue;
        el("action").disabled = false;
        setState("ready");
      } catch {
        if (version === revision) fail("This scene could not be verified. Choose another scene or reset.");
      }
    }

    for (const [key, issue] of Object.entries(scenes)) {
      if (!slots.has(issue)) {
        if (key === "worst") text(key, "No misses");
        continue;
      }
      el(key).querySelector("small").textContent = day.format(Date.parse(issue));
      el(key).disabled = false;
      el(key).onclick = () => seek(slots.get(issue), key);
    }
    el("reset").disabled = false;
    el("reset").onclick = () => seek(active, scene);
    if (scrub) {
      for (const id of ["day", "time", "hour"]) el(id).disabled = false;
      el("day").onchange = () => {
        const hours = dates.get(el("day").value);
        const hour = Math.max(hours[0].hour, Math.min(active.hour, hours.at(-1).hour));
        seek(hours.find(h => h.hour === hour));
      };
      for (const id of ["time", "hour"]) el(id).oninput = () => {
        seek(dates.get(active.date).find(h => h.hour === Number(el(id).value)));
      };
    }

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

    let busy = false;
    async function advance() {
      if (busy || el("action").disabled) return;
      const version = revision;
      busy = true;
      el("action").setAttribute("aria-busy", "true");
      try {
        if (!replay.receipt) {
          const ticket = await replay.commit();
          if (!ticket || version !== revision) return;
          const { probability, reason } = ticket.decision;
          const alert = ticket.decision.alert ?? (probability !== null && Math.round(1000 * probability) >= 349 ? 1 : 0);
          document.body.dataset.release = probability === null ? "withheld" : "allowed";
          text("verdict", probability === null ? "Withheld" : percent(probability) + "% risk");
          motion.flip(el("verdict"));
          if (probability !== null) motion.meter(el("meter-fill"), probability);
          text("reason", reason || (alert === 1
            ? "Low visibility alert at the fixed cutoff."
            : "No low visibility alert at the fixed cutoff."));
          text("stage", probability === null ? "Abstention committed" : "Forecast committed");
          record(ticket);
          ticketNow = ticket;
          showPolicy(ticket, scene, saved);
          why.show(ticket);
          text("action-label", "Reveal actual");
          text("hint", "Press to reveal " + time.format(Date.parse(ticket.issue) + 2 * H) + " IST");
          setState("committed");
          issued = probability === null ? null : alert;
          announce((probability === null ? "Forecast withheld by Cedar" : percent(probability) + "% risk, " +
            (alert === 1 ? "alert." : "no alert.")));
        } else if (!actual) {
          const point = await replay.reveal(replay.receipt);
          if (!point || version !== revision) return;
          actual = point;
          const missing = actual.metres === null;
          const low = !missing && actual.metres < 500;
          if (scene === "worst" && low) {
            text("context", saved ? "Worst issued miss in the saved winter. This low reading was unflagged." :
              "Worst miss from the tuning winter. The model did not flag this low visibility reading.");
          }
          document.body.dataset.low = String(low);
          text("stage", missing ? "Actual unavailable" : "Actual revealed");
          text("actual", missing ? "No exact pair available" : metres(point) + (low ? " · Below 500 m" : " · At or above 500 m"));
          motion.flip(el("actual"));
          text("model", missing ? "Unscored" : issued === null ? "Withheld, no forecast" :
            issued === 1 ? (low ? "Alert held" : "False alert") : (low ? "Missed: no alert" : "Right: no alert"));
          text("keyTarget", missing ? "No target" : "Actual at +2 h");
          el("keyTarget").toggleAttribute("data-revealed", !missing);
          text("action-label", "Replay this hour");
          text("hint", "Press to replay");
          plot(history, actual, true);
          board(Date.parse(ticketNow.issue) + 2 * H);
          setState("revealed");
          announce(el("actual").textContent + ". Model: " + el("model").textContent + ".");
          // On phones the dock is fixed; bring the scored outcome up above it.
          if (getComputedStyle(el("action").closest(".dock")).position === "fixed") {
            el("model").scrollIntoView({ block: "nearest", behavior: still.matches ? "auto" : "smooth" });
          }
        } else await seek(active, scene);
      } catch {
        if (version === revision) fail("The decision could not be verified. Reset this hour to try again.");
      } finally {
        busy = false;
        el("action").removeAttribute("aria-busy");
      }
    }

    el("action").addEventListener("click", () => advance());
    await seek(slots.get(hero), "hero");
    calibration();
    const m = engine();
    if (m && m.inView && el("comparison")) {
      m.inView("#comparison", node => {
        const bars = node.querySelectorAll(".bar");
        if (bars.length) m.animate(bars, { scaleX: [0, 1] }, { duration: .6, delay: m.stagger(.06), ease });
      });
    }
  }
  function fail(message) {
    text("error", message);
    el("error").hidden = false;
    text("stage", "Replay unavailable");
    el("action").disabled = true;
  }
  start().catch(() => fail("Archive unavailable. Open the local build over HTTP and check its files."));
})();
