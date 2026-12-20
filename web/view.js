(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const text = (id, value) => { el(id).textContent = value; };
  const clock = hour => String(hour).padStart(2, "0") + ":30";
  const format = fields => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...fields });
  const day = format({ day: "numeric", month: "short", year: "numeric" });
  const time = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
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
    // A tally counter: the old figure rolls out as the new one rolls in.
    roll(node, value) {
      const next = String(value), now = node.lastElementChild;
      if (now && now.textContent === next) return;
      const digit = Object.assign(document.createElement("span"), { textContent: next });
      const m = engine();
      if (!m || !now) return node.replaceChildren(digit);
      const up = Number(next) > Number(now.textContent);
      now.setAttribute("aria-hidden", "true");
      node.append(digit);
      m.animate(now, { y: ["0%", up ? "-100%" : "100%"] }, { duration: .3, ease }).then(() => now.remove());
      m.animate(digit, { y: [up ? "100%" : "-100%", "0%"] }, { duration: .3, ease });
    },
    rows(nodes) { const m = engine(); if (m && nodes.length) m.animate(nodes, { rotateX: [90, 0], opacity: [0, 1] }, { duration: .34, delay: m.stagger(.14), ease }); },
    meter(fill, value) {
      fill.style.transform = "scaleX(" + value + ")";
      const m = engine();
      if (m) m.animate(fill, { scaleX: [0, value] }, { type: "spring", bounce: 0, duration: .8 });
    },
  };
  function updateClock() {
    const now = Date.now();
    motion.flap(el("clock"), time.format(now));
    setTimeout(updateClock, 60000 - now % 60000);
  }
  updateClock();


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
    // The runway follows the selected archive case only.
    function fill() {
      if (!data || !vis) return;
      const { history, actual, ticket, outcome } = data;
      const last = history?.[history.length - 1];
      const end = last ? time.format(Date.parse(last.issue) + 2 * H) : "";
      const p = ticket?.decision.probability;
      const shown = actual ? metres(actual) : "Loading";
      const low = !!actual && actual.metres !== null && actual.metres < 500;
      const facts = [
        history ? history.map(h => [time.format(Date.parse(h.issue)), metres(h)]) : [["Reports", "Loading"]],
        [["Model", !ticket ? "Checking" : p === null ? "Withheld" : percent(p) + "% risk"]],
        ticket?.policy ? ticket.policy.traces.map(t => [t.action, t.decision]) : [["Cedar", ticket ? "No trace" : "Checking"]],
        [["Result", outcome || "Checking"]],
      ];
      plates.forEach((plate, i) => plate.replaceChildren(...facts[i].flatMap(([k, v]) => {
        const dd = Object.assign(document.createElement("dd"), { textContent: v });
        return [Object.assign(document.createElement("dt"), { textContent: k }), dd];
      })));
      steps.forEach((step, i) => {
        if (i === 3) facts[3] = [["Actual " + end, shown], ...(outcome ? facts[3] : [])];
        const live = step.querySelector(".taxi-live") || step.appendChild(Object.assign(document.createElement("span"), { className: "taxi-live" }));
        live.replaceChildren(...facts[i].flatMap(([k, v], n) => {
          const value = Object.assign(document.createElement("b"), { textContent: v, className: i === 3 && n === 0 && low ? "is-low" : "" });
          return [(n ? " · " : "") + k + " ", value];
        }));
      });
      vis.firstChild.textContent = end ? "Actual " + end + " IST" : "Actual";
      vis.lastChild.textContent = shown;
      vis.classList.toggle("is-low", low);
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
    const stops = [[".mast", "top", "Top"], ["#film", "film", "Descent"], ["#today", "today", "Latest"], ["#what-if", "what-if", "Archived hours"],
      ["#evidence", "evidence", "Evidence"], [".why", "why", "Forecast drivers"], [".gates", "gates", "Cedar gates"], ["#taxi", "taxi", "Runway"], ["#how", "how", "How it is built"],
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

  // Mountain ridges for the opening film and the splash: a few seeded peaks, then midpoint
  // displacement, so every load draws the same range. The path runs far below its ridge line
  // so a layer can rise through the frame without showing its lower edge.
  const seeded = seed => () => (seed = seed * 16807 % 2147483647, (seed - 1) / 2147483646);
  function ridge(seed, base, amp, rough = .52) {
    const r = seeded(seed);
    let points = Array.from({ length: 7 }, (_, i) => [-200 + i * 2000 / 6, base - r() * amp]);
    let spread = amp * .45;
    for (let pass = 0; pass < 6; pass++) {
      const next = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [ax, ay] = points[i], [bx, by] = points[i + 1];
        next.push(points[i], [(ax + bx) / 2, (ay + by) / 2 + (r() * 2 - 1) * spread]);
      }
      next.push(points.at(-1));
      points = next;
      spread *= rough;
    }
    return "M-200,2600 L" + points.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" L") + " L1800,2600 Z";
  }
  const svgNode = (parent, type, attrs = {}) => {
    const item = document.createElementNS("http://www.w3.org/2000/svg", type);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    return parent.appendChild(item);
  };

  // Opening splash: the wordmark condenses out of the fog letter by letter, holds, then flies
  // into the masthead and becomes the logo there. Any key or click skips it. It plays once a
  // session, and never under reduced motion; a CSS timeout clears it if this script never runs.
  function splash() {
    const node = el("splash"), root = document.documentElement;
    if (!node) return;
    const finish = () => {
      node.remove();
      root.removeAttribute("data-splash");
      try { sessionStorage.setItem("whiteout-splash", "1"); } catch { /* storage can be blocked */ }
    };
    const m = engine();
    if (!m || root.dataset.splash === "skip") return finish();
    root.dataset.splash = "on";
    const ridges = node.querySelector(".splash-ridges");
    [[5, 760, 140, "r2"], [9, 830, 120, "r3"], [13, 900, 90, "r4"]].forEach(([seed, base, amp, cls]) =>
      svgNode(ridges, "path", { d: ridge(seed, base, amp), class: cls }));
    const word = el("splash-word"), target = document.querySelector(".brand-word");
    const letters = [...word.textContent.trim()];
    word.replaceChildren(...letters.map(c => Object.assign(document.createElement("span"), { className: "ch", textContent: c })));
    word.classList.add("is-on");
    const chars = [...word.querySelectorAll(".ch")], mid = (chars.length - 1) / 2;
    let over = false;
    const timers = [];
    const later = (s, run) => timers.push(setTimeout(run, s * 1000));
    const skip = () => {
      if (over) return;
      over = true;
      timers.forEach(clearTimeout);
      m.animate(node, { opacity: [1, 0] }, { duration: .3 }).then(finish);
    };
    addEventListener("keydown", skip, { once: true });
    node.addEventListener("pointerdown", skip);
    const settle = .25 + chars.length * .1 + .55;
    chars.forEach((ch, i) => m.animate(ch, { opacity: [0, 1], x: [(i - mid) * 14 + "px", "0px"], y: ["0.3em", "0em"] },
      { duration: .6, delay: .25 + i * .1, ease }));
    m.animate(node.querySelector(".splash-rule"), { scaleX: [0, 1] }, { duration: .7, delay: settle - .45, ease });
    m.animate(node.querySelector(".splash-sub"), { opacity: [0, 1] }, { duration: .4, delay: settle - .2 });
    later(settle + .45, () => {
      if (over) return;
      over = true;
      removeEventListener("keydown", skip);
      if (!target) return m.animate(node, { opacity: [1, 0] }, { duration: .5 }).then(finish);
      const from = word.getBoundingClientRect(), to = target.getBoundingClientRect();
      const flight = { duration: .9, ease: [.7, 0, .2, 1] };
      m.animate(node.querySelectorAll(".splash-sub, .splash-rule"), { opacity: 0 }, { duration: .3 });
      m.animate(node.querySelector(".splash-back"), { opacity: [1, 0] }, { duration: .7, delay: .2 });
      m.animate(word, { x: [0, to.left - from.left], y: [0, to.top - from.top], scale: [1, to.height / from.height] }, flight)
        .then(finish);
    });
  }

  // The opening film. Scroll is its playhead: the camera starts above a sea of cloud, drops
  // into it until the frame is all fog, and comes out under the ceiling over the runway. It
  // does not run at one pace: where a line is read a screen of scrolling buys little film, and
  // where the camera travels it buys a lot. The knots are joined by a monotone cubic, so the
  // camera slows into a stop instead of hitting it. Lines rise out of their masks on the way
  // in and only fade on the way out. Reduced motion shows one still frame with every line.
  function film() {
    const section = el("film"), svg = el("film-scene");
    if (!section || !svg) return;
    section.querySelector(".film-live").hidden = !el("today");
    const TRAVEL = [[0, 0], [.25, .25], [.5, .5], [.75, .75], [1, 1]];
    const xs = TRAVEL.map(k => k[0]), ys = TRAVEL.map(k => k[1]), n = xs.length;
    const slope = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
    const tangent = xs.map((_, i) => i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 :
      3 * (xs[i + 1] - xs[i - 1]) / ((2 * xs[i + 1] - xs[i] - xs[i - 1]) / slope[i - 1] + (xs[i + 1] + xs[i] - 2 * xs[i - 1]) / slope[i]));
    const travel = p => {
      const i = Math.min(n - 2, Math.max(0, xs.findIndex((x, k) => p >= x && p <= xs[k + 1])));
      const h = xs[i + 1] - xs[i], s = (p - xs[i]) / h, s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * tangent[i] + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * h * tangent[i + 1];
    };
    const clamp = v => Math.min(1, Math.max(0, v)), smooth = v => (v = clamp(v), v * v * (3 - 2 * v));

    const defs = svgNode(svg, "defs");
    const gradient = (id, stops, attrs = { x1: 0, y1: 0, x2: 0, y2: 1 }) => {
      const g = svgNode(defs, "linearGradient", { id, ...attrs });
      stops.forEach(([offset, colour, opacity = 1]) => svgNode(g, "stop", { offset, style: "stop-color:" + colour + ";stop-opacity:" + opacity }));
    };
    gradient("film-sky", [[0, "var(--sky-top)"], [1, "var(--sky-low)"]]);
    gradient("film-cloud", [[0, "var(--cloud)", 0], [.18, "var(--cloud)", .85], [1, "var(--cloud)"]]);
    gradient("film-plain", [[0, "var(--plain-far)"], [1, "var(--plain-near)"]]);
    const above = svgNode(svg, "g", { class: "film-above" });
    svgNode(above, "rect", { x: -200, y: -200, width: 2000, height: 1400, fill: "url(#film-sky)" });
    const layer = (speed, build) => { const g = svgNode(above, "g"); build(g); return { g, speed }; };
    // Each ridge is solid at its crest and dissolves into the cloud below, the way a range
    // reads through haze; nearer ridges hold their colour further down.
    const misty = (id, colour, top, bottom) => gradient(id, [[0, colour], [.55, colour], [1, "var(--cloud)"]],
      { x1: 0, y1: top, x2: 0, y2: bottom, gradientUnits: "userSpaceOnUse" });
    misty("film-r1", "var(--ridge-1)", 180, 560);
    misty("film-r2", "var(--ridge-2)", 310, 660);
    misty("film-r3", "var(--ridge-3)", 490, 860);
    misty("film-r4", "var(--ridge-4)", 680, 1100);
    const layers = [
      layer(90, g => svgNode(g, "path", { d: ridge(3, 430, 250), fill: "url(#film-r1)" })),
      layer(180, g => svgNode(g, "path", { d: ridge(7, 520, 210), fill: "url(#film-r2)" })),
      layer(330, g => svgNode(g, "rect", { x: -200, y: 600, width: 2000, height: 2200, fill: "url(#film-cloud)" })),
      layer(500, g => svgNode(g, "path", { d: ridge(11, 660, 170), fill: "url(#film-r3)" })),
      layer(720, g => svgNode(g, "rect", { x: -200, y: 760, width: 2000, height: 2200, fill: "url(#film-cloud)", opacity: .8 })),
      layer(980, g => svgNode(g, "path", { d: ridge(19, 820, 110), fill: "url(#film-r4)" })),
    ];
    // A wing in the foreground, the way a window seat sees it; it falls away as the descent starts.
    const wing = svgNode(above, "g", { class: "film-wing" });
    svgNode(wing, "path", { d: "M-260,700 L880,598 L930,600 L912,612 L520,676 L-260,790 Z" });
    svgNode(wing, "path", { d: "M880,598 L902,548 L916,549 L930,600 Z" });
    svgNode(wing, "path", { d: "M180,690 L520,676 L506,700 L170,716 Z", class: "film-pod" });

    // Under the ceiling: the cloud base recedes overhead, haze softens the horizon, and the
    // runway, its approach lights and the lights of the plain are projected in perspective,
    // so each step of the scroll carries the view closer to the threshold.
    gradient("film-under", [[0, "var(--ceiling)"], [1, "var(--sky-low)"]]);
    gradient("film-haze", [[0, "var(--cloud)", 0], [.47, "var(--cloud)", .7], [1, "var(--cloud)", 0]]);
    const puff = svgNode(defs, "radialGradient", { id: "film-puff" });
    [[0, .95], [.55, .6], [1, 0]].forEach(([offset, alpha]) => svgNode(puff, "stop", { offset, style: "stop-color:var(--cloud);stop-opacity:" + alpha }));
    const rand = seeded(29);
    const below = svgNode(svg, "g", { class: "film-below" });
    svgNode(below, "rect", { x: -200, y: -200, width: 2000, height: 640, fill: "url(#film-under)" });
    const base = svgNode(below, "g");
    for (let i = 0; i < 14; i++) svgNode(base, "ellipse", { cx: -100 + rand() * 1800, cy: -60 + rand() * 170, rx: 220 + rand() * 300, ry: 50 + rand() * 60, fill: "url(#film-puff)" });
    svgNode(below, "rect", { x: -200, y: 440, width: 2000, height: 700, fill: "url(#film-plain)" });
    svgNode(below, "rect", { x: -200, y: 360, width: 2000, height: 170, fill: "url(#film-haze)" });
    const HORIZON = 440, FOCAL = 800, EYE = .55, NEAR = .5, FROM = 6, RUN = 5.1;
    const at = (x, z) => [800 + x * FOCAL / z, HORIZON + EYE * FOCAL / z];
    const dot = (parent, cls, x, k, size) => ({ x, k, size, node: svgNode(parent, "circle", { class: cls, r: 0 }) });
    const towns = Array.from({ length: 90 }, () => dot(below, "film-town", (rand() < .5 ? -1 : 1) * (1.2 + rand() * 14), 1.5 + rand() * 18, 4));
    const strip = svgNode(below, "path", { class: "film-strip" });
    const dashes = svgNode(below, "path", { class: "film-centre-line" });
    const lamps = [
      ...Array.from({ length: 84 }, (_, i) => dot(below, "film-light", (i % 2 ? 1 : -1) * .56, Math.floor(i / 2) * .6, 6)),
      ...Array.from({ length: 35 }, (_, i) => dot(below, "film-light", (i % 7 - 3) * .1, -(Math.floor(i / 7) + 1) * .45, 6)),
    ];
    const quad = (xa, za, xb, zb) => { const [x1, y1] = at(xa, za), [x2] = at(xb, za), [x3, y3] = at(xb, zb), [x4] = at(xa, zb);
      return "M" + x1.toFixed(1) + "," + y1.toFixed(1) + "L" + x2.toFixed(1) + "," + y1.toFixed(1) + "L" + x3.toFixed(1) + "," + y3.toFixed(1) + "L" + x4.toFixed(1) + "," + y3.toFixed(1) + "Z"; };
    function approach(move) {
      const z0 = FROM - RUN * move;
      strip.setAttribute("d", quad(-.5, Math.max(z0, NEAR), .5, z0 + 40));
      let d = "";
      for (let j = 0; j < 22; j++) {
        const z1 = z0 + .6 + j * 1.6, z2 = z1 + .8;
        if (z2 > NEAR) d += quad(-.02, Math.max(z1, NEAR), .02, z2);
      }
      dashes.setAttribute("d", d);
      const place = (item, z) => {
        if (z < NEAR) return item.node.setAttribute("r", 0);
        const [x, y] = at(item.x, z);
        item.node.setAttribute("cx", x.toFixed(1));
        item.node.setAttribute("cy", y.toFixed(1));
        item.node.setAttribute("r", Math.min(2 * item.size, Math.max(1, item.size / z)).toFixed(2));
      };
      lamps.forEach(item => place(item, z0 + item.k));
      // Distant lights fade into the haze instead of piling up on the horizon.
      towns.forEach(item => { place(item, item.k - RUN * move); item.node.setAttribute("fill-opacity", Math.min(1, 3.5 / Math.max(item.k - RUN * move, NEAR)).toFixed(2)); });
      base.setAttribute("transform", "translate(0," + (-260 * move).toFixed(1) + ")");
    }
    approach(0);

    const fog = svgNode(svg, "rect", { x: -200, y: -200, width: 2000, height: 1400, class: "film-fog", opacity: 0 });
    // Through the cloud: darker banks stream up past the view over the white, nearer banks faster.
    const wisp = svgNode(defs, "radialGradient", { id: "film-wisp" });
    [[0, .55], [.6, .25], [1, 0]].forEach(([offset, alpha]) => svgNode(wisp, "stop", { offset, style: "stop-color:var(--sky-top);stop-opacity:" + alpha }));
    const passage = [1, 1.25, 1.55].map((rate, i) => {
      const g = svgNode(svg, "g", { opacity: [.7, .85, 1][i] });
      for (let k = 0; k < 9; k++) svgNode(g, "ellipse", { cx: -200 + rand() * 2000, cy: rand() * 1700, rx: 300 + rand() * 340, ry: 50 + rand() * 80, fill: "url(#film-wisp)" });
      return { g, rate };
    });

    const lines = [...section.querySelectorAll(".film-line")].map(node =>
      ({ node, spans: node.querySelectorAll(":scope > p > span, .film-end-title > span"), from: Number(node.dataset.in), to: Number(node.dataset.out) }));
    const cue = section.querySelector(".film-cue"), end = section.querySelector(".film-end");

    function draw(t) {
      const fall = smooth(t / .44);
      layers.forEach(({ g, speed }) => g.setAttribute("transform", "translate(0," + (-speed * fall).toFixed(1) + ")"));
      const w = smooth((t - .06) / .26);
      wing.setAttribute("transform", "translate(" + (-380 * w).toFixed(1) + "," + (520 * w).toFixed(1) + ") rotate(" + (6 * w).toFixed(2) + " 400 600)");
      const through = clamp((t - .22) / .42);
      passage.forEach(({ g, rate }) => g.setAttribute("transform", "translate(0," + (950 - 2900 * through * rate).toFixed(1) + ")"));
      // The white-out is held only for the moment the scene below swaps in.
      const thick = t < .28 ? 0 : t < .42 ? smooth((t - .28) / .14) : t < .46 ? 1 : 1 - smooth((t - .46) / .14);
      fog.setAttribute("opacity", thick.toFixed(3));
      above.style.display = t < .45 ? "" : "none";
      below.style.display = t < .43 ? "none" : "";
      // The approach settles as the last frame arrives, so the runway holds still under it.
      const v = clamp((t - .43) / .41);
      if (t >= .43) approach(v * (2 - v));
      for (const line of lines) {
        const enter = smooth((t - line.from) / .045), leave = clamp((t - (line.to - .035)) / .035);
        line.node.style.opacity = String(enter > 0 ? 1 - leave : 0);
        line.spans.forEach(span => { span.style.transform = "translateY(" + ((1 - enter) * 105).toFixed(1) + "%)"; });
      }
      if (cue) cue.style.opacity = String(1 - clamp(t / .03));
      if (end) end.inert = t < end.dataset.in - .01;
    }

    if (still.matches) {
      section.classList.add("is-still");
      draw(0);
      for (const line of lines) {
        line.node.style.opacity = "1";
        line.spans.forEach(span => { span.style.transform = "none"; });
      }
      if (end) end.inert = false;
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = section.getBoundingClientRect(), run = box.height - innerHeight;
      if (box.bottom < -innerHeight || box.top > innerHeight) return;
      draw(travel(clamp(-box.top / Math.max(1, run))));
    };
    addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
    addEventListener("resize", update);
    update();
  }

  // The film's last frame offers the saved cases as departure cards; each opens its case below.
  function filmCards(cases) {
    const list = el("film-cards");
    if (!list) return;
    list.replaceChildren(...cases.map(({ key, name, date, issue }) => {
      const item = document.createElement("li");
      const button = Object.assign(document.createElement("button"), { type: "button", className: "film-card" });
      button.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V8.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5z"/></svg>';
      button.append(Object.assign(document.createElement("b"), { textContent: name }),
        Object.assign(document.createElement("span"), { textContent: "VIDP " + date }),
        Object.assign(document.createElement("small"), { textContent: "Issued " + issue + " IST, read at +2 h" }));
      button.addEventListener("click", () => {
        el(key).click();
        document.getElementById("evidence").scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
      });
      item.append(button);
      return item;
    }));
  }

  // A still landscape behind the whole page: the film's ridges dissolving into a sea of cloud.
  // It never moves; its tones come from the --bd-* tokens, so the theme switch repaints it.
  function backdrop() {
    const svg = el("backdrop-scene");
    if (!svg) return;
    const defs = svgNode(svg, "defs");
    const gradient = (id, stops, attrs = {}) => {
      const g = svgNode(defs, "linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1, ...attrs });
      stops.forEach(([offset, colour, opacity = 1]) => svgNode(g, "stop", { offset, style: "stop-color:var(" + colour + ");stop-opacity:" + opacity }));
    };
    gradient("bd-sky", [[0, "--bd-sky-top"], [.62, "--bd-sky-low"], [1, "--bd-cloud"]]);
    gradient("bd-cloud", [[0, "--bd-cloud", 0], [.25, "--bd-cloud", .9], [1, "--bd-cloud"]]);
    [["bd-r1", "--bd-r1", 290, 700], ["bd-r2", "--bd-r2", 380, 800]].forEach(([id, colour, top, bottom]) =>
      gradient(id, [[0, colour], [.55, colour], [1, "--bd-cloud"]], { x1: 0, y1: top, x2: 0, y2: bottom, gradientUnits: "userSpaceOnUse" }));
    svgNode(svg, "rect", { width: 1600, height: 1000, fill: "url(#bd-sky)" });
    svgNode(svg, "path", { d: ridge(3, 520, 230), fill: "url(#bd-r1)" });
    svgNode(svg, "path", { d: ridge(7, 610, 190), fill: "url(#bd-r2)" });
    svgNode(svg, "rect", { x: -200, y: 640, width: 2000, height: 400, fill: "url(#bd-cloud)" });
    svgNode(svg, "path", { d: ridge(11, 900, 150), style: "fill:var(--bd-r3)" });
  }

  backdrop();
  splash();
  film();

  // Keep native navigation for keyboard activation, reduced motion and modified clicks.
  document.querySelectorAll("a.film-live, a.results-back").forEach(link => link.addEventListener("click", event => {
    if (still.matches || event.detail === 0 || event.button !== 0 || event.defaultPrevented ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const node = document.querySelector(link.hash);
    if (!node) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "start", behavior: "smooth" });
  }));

  // Case picker: one ink pill slides under the chosen case, like a segmented control.
  function picker() {
    const nav = document.querySelector(".scenes");
    if (!nav) return () => {};
    const pill = Object.assign(document.createElement("span"), { className: "scenes-pill" });
    pill.setAttribute("aria-hidden", "true");
    nav.prepend(pill);
    nav.classList.add("has-pill");
    let shown = false;
    function sync(instant) {
      const on = nav.querySelector('button[aria-pressed="true"]');
      if (!on) { pill.style.opacity = "0"; shown = false; return; }
      const box = { left: on.offsetLeft + "px", top: on.offsetTop + "px", width: on.offsetWidth + "px", height: on.offsetHeight + "px" };
      const m = engine();
      if (m && shown && !instant) return m.animate(pill, box, { duration: .45, ease });
      Object.assign(pill.style, box, { opacity: "1" });
      shown = true;
    }
    new ResizeObserver(() => sync(true)).observe(nav);
    return sync;
  }
  const pickPill = picker();

  // The chart board: a lamp follows a fine pointer, and a band of light crosses once per new case.
  function board() {
    const node = el("board"), sweep = el("board-sweep");
    if (!node) return () => {};
    const fine = matchMedia("(hover: hover) and (pointer: fine)");
    let frame = 0, at = [0, 0];
    node.addEventListener("pointermove", event => {
      if (!fine.matches || still.matches) return;
      const r = node.getBoundingClientRect();
      at = [100 * (event.clientX - r.left) / r.width, 100 * (event.clientY - r.top) / r.height];
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        node.style.setProperty("--lx", at[0].toFixed(1) + "%");
        node.style.setProperty("--ly", at[1].toFixed(1) + "%");
      });
    });
    node.addEventListener("pointerleave", () => {
      cancelAnimationFrame(frame);
      frame = 0;
      node.style.removeProperty("--lx");
      node.style.removeProperty("--ly");
    });
    return () => {
      const m = engine();
      // Park the band back off the left edge so it never widens the board's scroll area.
      if (m && sweep) m.animate(sweep, { x: ["-100%", "230%"], opacity: [.9, 0] }, { duration: 1.1, ease })
        .then(() => m.animate(sweep, { x: "-100%" }, { duration: 0 }));
    };
  }
  const sweepBoard = board();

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
      reset() { version++; status("Loading the breakdown for this hour."); },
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
  // Arrow keys and the pointer step through the observed readings.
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
    const left = compact ? 40 : 54, right = width - 20, top = 16, bottom = height - 28;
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
    node("line", { x1: left, x2: right, y1: y(500), y2: y(500), class: "threshold" });
    label(left + 6, y(500) - 7, "500 m", "tick-thr", "start");
    node("line", { x1: issueX, x2: issueX, y1: top, y2: bottom, class: "now" });
    node("line", { x1: endX, x2: endX, y1: top, y2: bottom, class: "target" });
    let segment = [];
    function finishLine() {
      if (segment.length > 1) node("path", { d: "M" + segment.map(p => p.join(",")).join(" L"), class: "observed" });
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
    if (actual && actual.metres !== null) {
      const low = actual.metres < 500;
      const mark = node("g", { class: low ? "actual is-low" : "actual" });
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
    // Start on the target reading and preserve the selected point on resize.
    if (fresh || before !== cursor.points.length || cursor.at < 0) cursor.at = Math.max(0, known.indexOf(history[last]));
    if (fresh && actual) cursor.at = cursor.points.length - 1;
    scrubTo(cursor.at);
    const points = actual ? [...history, actual] : history;
    text("description", points.map(p => stamp(Date.parse(p.issue)) + " " + metres(p)).join(". "));
    drawGhost();
  }

  // Calibration as a directed connected scatter: one point per forecast bin, joined from the
  // lowest bin to the highest, with arrows for direction. Values come only from data-bins.
  let calSeen = false, calWatch = false;
  function calibration() {
    const svg = el("calplot");
    if (!svg || !svg.clientWidth) return;
    svg.replaceChildren();
    const board = svg.parentElement, width = svg.clientWidth, height = svg.clientHeight;
    const left = 52, right = width - 16, top = 14, bottom = height - 40;
    const x = v => left + (right - left) * v, y = v => bottom - (bottom - top) * v;
    const pct = v => (100 * v).toFixed(2) + "%";
    const node = (type, attrs, parent = svg) => {
      const item = document.createElementNS("http://www.w3.org/2000/svg", type);
      for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
      parent.append(item);
      return item;
    };
    for (const v of [0, .25, .5, .75, 1]) {
      if (v) node("line", { x1: left, x2: right, y1: y(v), y2: y(v), class: "grid" });
      if (v) node("line", { x1: x(v), x2: x(v), y1: top, y2: bottom, class: "grid" });
      node("text", { x: left - 8, y: y(v) + 4, class: "tick", "text-anchor": "end" }).textContent = v * 100 + "%";
      node("text", { x: x(v), y: bottom + 18, class: "tick", "text-anchor": "middle" }).textContent = v * 100 + "%";
    }
    node("path", { d: "M" + left + "," + top + "V" + bottom + "H" + right, class: "axis" });
    node("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), class: "diagonal" });
    node("text", { x: (left + right) / 2, y: height - 4, class: "axis-title", "text-anchor": "middle" }).textContent = "Mean forecast";
    node("text", { x: -(top + bottom) / 2, y: 13, class: "axis-title", "text-anchor": "middle", transform: "rotate(-90)" }).textContent = "Observed";

    const names = [...(el("calib-list")?.children || [])].map(item => item.textContent.split(" · ")[0]);
    const bins = JSON.parse(svg.dataset.bins).map(([mean, observed, low, high, count], i) =>
      ({ mean, observed, low, high, count, name: names[i] || "Bin " + (i + 1), px: x(mean), py: y(observed) })).sort((a, b) => a.mean - b.mean);
    for (const bin of bins) node("line", { x1: bin.px, x2: bin.px, y1: y(bin.low), y2: y(bin.high), class: "interval" });
    // Monotone cubic through the points (no overshoot), one path per step so each can carry an arrow.
    const slope = bins.slice(1).map((b, i) => (b.py - bins[i].py) / (b.px - bins[i].px));
    const tangent = bins.map((_, i) => i === 0 ? slope[0] : i === bins.length - 1 ? slope.at(-1) :
      slope[i - 1] * slope[i] <= 0 ? 0 : 2 / (1 / slope[i - 1] + 1 / slope[i]));
    const steps = bins.slice(1).map((b, i) => {
      const a = bins[i], h = (b.px - a.px) / 3;
      const path = node("path", { class: "link", pathLength: 1, d: "M" + a.px + "," + a.py + "C" + (a.px + h) + "," + (a.py + h * tangent[i]) + " " +
        (b.px - h) + "," + (b.py - h * tangent[i + 1]) + " " + b.px + "," + b.py });
      const length = path.getTotalLength(), mid = path.getPointAtLength(length / 2), ahead = path.getPointAtLength(length / 2 + 1);
      const angle = Math.atan2(ahead.y - mid.y, ahead.x - mid.x) * 180 / Math.PI;
      const arrow = node("path", { class: "arrow", d: "M-6,-5.5 L2,0 L-6,5.5", transform: "translate(" + mid.x.toFixed(1) + " " + mid.y.toFixed(1) + ") rotate(" + angle.toFixed(1) + ")" });
      return { path, arrow };
    });
    const ring = node("circle", { r: 9, class: "ring", opacity: 0 });
    const dots = bins.map(bin => {
      const dot = node("circle", { cx: bin.px, cy: bin.py, r: 5, class: "bin" });
      node("text", { x: bin.px + 11, y: bin.py + 4, class: "tick bin-label" }).textContent = bin.count;
      return dot;
    });

    // Hover card: the bin, its observed rate with interval, the mean forecast and the count.
    let tip = board.querySelector(".calib-tip");
    if (!tip) {
      tip = Object.assign(document.createElement("div"), { className: "calib-tip" });
      tip.setAttribute("aria-hidden", "true");
      board.append(tip);
    }
    const hide = () => { tip.classList.remove("is-on"); ring.setAttribute("opacity", 0); };
    bins.forEach(bin => {
      const hit = node("circle", { cx: bin.px, cy: bin.py, r: 16, class: "hit" });
      hit.addEventListener("pointerenter", () => {
        tip.innerHTML = '<p class="calib-tip-head"></p><dl><div><dt><i class="sw sw-obs"></i>Observed</dt><dd></dd></div>' +
          '<div><dt><i class="sw sw-mean"></i>Mean forecast</dt><dd></dd></div><div><dt>Below 500 m</dt><dd></dd></div></dl>';
        const cells = tip.querySelectorAll("dd");
        tip.querySelector(".calib-tip-head").textContent = bin.name;
        cells[0].textContent = pct(bin.observed) + " (" + pct(bin.low) + " to " + pct(bin.high) + ")";
        cells[1].textContent = pct(bin.mean);
        cells[2].textContent = bin.count;
        const box = svg.getBoundingClientRect(), frame = board.getBoundingClientRect();
        const ox = box.left - frame.left, oy = box.top - frame.top;
        tip.style.left = (bin.px + ox + (bin.px > width * .6 ? -14 : 14)) + "px";
        tip.style.top = (bin.py + oy) + "px";
        tip.classList.toggle("is-left", bin.px > width * .6);
        ring.setAttribute("cx", bin.px);
        ring.setAttribute("cy", bin.py);
        ring.setAttribute("opacity", 1);
        tip.classList.add("is-on");
      });
      hit.addEventListener("pointerleave", hide);
    });

    // The path draws in once, the first time the card comes into view.
    const m = engine();
    if (calSeen || !m || !m.inView) return;
    for (const { path, arrow } of steps) { path.style.strokeDasharray = "1"; path.style.strokeDashoffset = "1"; arrow.style.opacity = "0"; }
    for (const dot of dots) dot.style.opacity = "0";
    if (calWatch) return;
    calWatch = true;
    m.inView(svg, () => {
      calSeen = true;
      const live = el("calplot");
      const links = [...live.querySelectorAll(".link")], arrows = [...live.querySelectorAll(".arrow")], marks = [...live.querySelectorAll(".bin")];
      m.animate(marks[0], { opacity: [0, 1], scale: [.4, 1] }, { duration: .3, ease });
      links.forEach((path, i) => {
        const delay = .15 + i * .55;
        m.animate(0, 1, { duration: .55, delay, ease, onUpdate: v => { path.style.strokeDashoffset = String(1 - v); } });
        m.animate(arrows[i], { opacity: [0, 1] }, { duration: .25, delay: delay + .3, ease });
        m.animate(marks[i + 1], { opacity: [0, 1], scale: [.4, 1] }, { duration: .3, delay: delay + .5, ease });
      });
    }, { amount: .5 });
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
    if (!policy) {
      text("gates-wait", "Cedar authorization unavailable. Forecast withheld.");
      return;
    }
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

  function setupWhatIf(issues) {
    const picker = el("what-if-hour");
    if (!picker) return;
    const rules = el("what-if-rules"), answer = el("what-if-result");
    let session, revision = 0;
    const timestamps = issues.map(slot => slot.issue).sort();
    picker.append(...timestamps.map(issue => new Option(stamp(Date.parse(issue)), issue)));
    picker.disabled = false;
    picker.onchange = async () => {
      const version = ++revision;
      const issue = picker.value;
      rules.replaceChildren();
      rules.hidden = true;
      answer.removeAttribute("data-released");
      text("what-if-reason", "");
      text("what-if-target", issue ? stamp(Date.parse(issue) + 2 * H) : "");
      answer.textContent = issue ? "Checking Cedar…" : "Choose an issue hour";
      if (!issue) return;
      try {
        // Use an isolated replay session so inspecting a forecast cannot switch the evidence panel.
        session ??= WhiteoutReplay.open().catch(error => { session = null; throw error; });
        const replay = await session;
        if (version !== revision) return;
        if (!await replay.seek(issue) || version !== revision) return;
        const ticket = await replay.commit();
        if (!ticket || version !== revision) return;
        const { decision, policy } = ticket;
        const released = decision.probability !== null;
        answer.textContent = released ? percent(decision.probability) + "%" : "Forecast withheld";
        answer.dataset.released = String(released);
        if (!policy || policy.diagnostics.length) {
          text("what-if-reason", "Cedar authorization was unavailable. Choose another hour or try again.");
          return;
        }
        text("what-if-reason", released ? "Saved forecast from the frozen model" : decision.reason);
        for (const trace of policy.traces) {
          const item = document.createElement("li");
          const summary = row([trace.action, trace.decision, trace.determining_rules.join(", ")].filter(Boolean), "what-if-rule");
          summary.dataset.decision = trace.decision.toLowerCase();
          item.append(summary);
          rules.append(item);
        }
        rules.hidden = false;
      } catch {
        if (version !== revision) return;
        answer.textContent = "Forecast unavailable";
        text("what-if-reason", "This saved issue could not be verified. Choose another hour or try again.");
      }
    };
  }

  async function start() {
    const replay = await WhiteoutReplay.open();
    const { issues, hero, random, misses = [], abstention, saved, example, report } = replay.manifest;
    const scenes = { hero, random, worst: misses[0], abstention, example };
    const notes = saved ? {
      hero: "Featured winter night. Cedar checks the saved forecast before release.",
      random: "Seeded random day from the saved winter, selected by date hash.",
      worst: "Worst issued miss in the saved winter.",
      abstention: "Four consecutive hourly readings are required. A gap can lead Cedar to withhold the forecast.",
    } : {
      hero: "A night from the tuning winter. Only observations through the issue time enter the model.",
      random: "A reproducible random day from the tuning winter, selected by date hash.",
      worst: "Worst miss from the tuning winter.",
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
    let history, actual, active, revision = 0;
    const why = explainer(replay.manifest, () => syncProbe());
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
      const inputs = [0, 2, 3].filter(i => i in ghost.base);
      motion.roll(el("probe-n"), inputs.filter(i => ghost.v[i] !== ghost.base[i]).length);
      text("probe-of", String(inputs.length));
      text("probe-state", moved ? "Hypothetical" : "Recorded");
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
      el("key-hint").hidden = el("probe").hidden;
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

    function announce(message) {
      text("announce", "");
      requestAnimationFrame(() => text("announce", message));
    }

    async function seek(slot, selection = "") {
      const version = ++revision;
      active = slot;
      history = actual = null;
      why.reset();
      runway?.feed({});
      document.body.dataset.state = "loading";
      el("policy").hidden = el("sandbox").hidden = true;
      el("gates-wait").hidden = false;
      el("sandbox").open = false;
      el("policy").replaceChildren();
      text("sandbox-result", "");
      text("extra", "");
      el("minimum").value = "";
      cursor.points = [];
      cursor.at = -1;
      el("plot").replaceChildren();
      for (const attr of ["aria-valuenow", "aria-valuetext", "aria-valuemax"]) el("plot").removeAttribute(attr);
      el("receipt").hidden = true;
      el("receipt").open = false;
      el("receipt").querySelector("dl").replaceChildren();
      el("error").hidden = true;
      el("instrument").removeAttribute("data-issue");
      document.body.removeAttribute("data-release");
      document.body.removeAttribute("data-low");
      el("meter-fill").style.transform = "scaleX(0)";
      text("reading", "—");
      text("description", "");
      text("stage", "Loading archive…");
      text("verdict", "—");
      text("reason", "");
      text("actual", "");
      text("model", "");
      text("gates-wait", "Checking Cedar permissions…");
      text("keyTarget", "Actual at +2 h");
      const at = Date.parse(slot.issue);
      text("issued", stamp(at));
      text("target", stamp(at + 2 * H));
      for (const id of Object.keys(scenes)) el(id)?.setAttribute("aria-pressed", String(id === selection));
      pickPill();
      text("context", notes[selection] || "Development archive. Gaps mark missing readings. Times are local to Delhi.");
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
        text("reading", metres(history.at(-1)));
        const reading = history.at(-1);
        motion.flap(el("metar"), "VIDP " + day.format(at).toUpperCase() + " " + time.format(at) + " IST VIS " +
          (reading.metres === null ? "////" : String(reading.metres).padStart(4, "0")) + " M");
        el("instrument").dataset.issue = slot.issue;
        const ticket = await replay.commit();
        if (!ticket || version !== revision) return;
        const point = await replay.reveal(ticket);
        if (!point || version !== revision) return;
        actual = point;
        const { probability, reason } = ticket.decision;
        const alert = ticket.decision.alert ?? (probability !== null && Math.round(1000 * probability) >= 349 ? 1 : 0);
        const missing = actual.metres === null;
        const low = !missing && actual.metres < 500;
        document.body.dataset.state = "compared";
        document.body.dataset.release = probability === null ? "withheld" : "allowed";
        document.body.dataset.low = String(low);
        text("verdict", probability === null ? "Withheld" : percent(probability) + "% risk");
        if (probability !== null) motion.meter(el("meter-fill"), probability);
        text("reason", reason || (alert === 1
          ? "Low visibility alert at the fixed cutoff."
          : "No low visibility alert at the fixed cutoff."));
        record(ticket);
        why.show(ticket);
        showPolicy(ticket, selection, saved);
        text("stage", missing ? "Actual unavailable" : "Historical observation");
        text("actual", missing ? "No exact pair available" : metres(point) + (low ? " · Below 500 m" : " · At or above 500 m"));
        text("model", missing ? "Unscored" : probability === null ? "Forecast withheld" :
          alert === 1 ? (low ? "Alert confirmed" : "False alert") : (low ? "Missed low visibility" : "No alert, visibility stayed at or above 500 m"));
        text("keyTarget", missing ? "No target" : "Actual at +2 h");
        plot(history, actual, true);
        sweepBoard();
        runway?.feed({ history, actual, ticket, outcome: el("model").textContent });
        announce([el("verdict"), el("actual"), el("model")].map(node => node.textContent).join(". "));
      } catch {
        if (version === revision) fail("This scene could not be verified. Select the case again to retry.");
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
    filmCards(["hero", "random", "worst"].filter(key => slots.has(scenes[key])).map(key => ({ key,
      name: el(key).querySelector("b").textContent, date: el(key).querySelector("small").textContent,
      issue: time.format(Date.parse(scenes[key])) })));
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

    await seek(slots.get(hero), "hero");
    if (saved) setupWhatIf(issues);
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
    text("gates-wait", "No verified decision available.");
  }
  start().catch(() => fail("The archive could not be verified. Reload the page to try again."));
})();
