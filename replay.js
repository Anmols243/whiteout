// Local replay sequencing only. Static files and scripts remain inspectable.
const WhiteoutReplay = (() => {
  const withheld = reason => ({ probability: null, reason });

  const isDigest = hash => typeof hash === "string" && hash.length === 64 && !/[^0-9a-f]/.test(hash);
  const decode = bytes => new TextDecoder().decode(bytes);

  async function fetchBytes(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error("Replay asset unavailable");
    return response.arrayBuffer();
  }

  async function read(path, expected) {
    if (!isDigest(expected)) throw new Error("Missing or invalid replay asset digest");
    const bytes = await fetchBytes(path);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
    if (hex !== expected) throw new Error("Replay asset digest mismatch");
    return decode(bytes);
  }

  function filename(issue) {
    return issue.slice(0, 13).replace(/[-T]/g, "") + ".json";
  }

  async function open() {
    const manifest = JSON.parse(decode(await fetchBytes("manifest.json")));
    const { modelHash, modelId, policyHash, issues, saved } = manifest;
    if (!modelId || !isDigest(modelHash) || !isDigest(policyHash) || saved !== true || !Array.isArray(issues)) {
      throw new Error("Invalid saved replay manifest");
    }
    const targetHashes = new Map(), digests = new Map();
    for (const slot of issues) {
      const { issue, digest, truthHash } = slot;
      const at = Date.parse(issue);
      if (typeof issue !== "string" || !Number.isFinite(at) || at % 3600000 !== 0 ||
          new Date(at).toISOString().replace(".000Z", "Z") !== issue ||
          digests.has(issue) || !isDigest(digest) || !isDigest(truthHash)) {
        throw new Error("Invalid or duplicate replay issue");
      }
      digests.set(issue, digest);
      targetHashes.set(issue, truthHash);
    }
    const serialized = await read("model.json", modelHash);
    if (JSON.parse(serialized).model_id !== modelId) throw new Error("Wrong model");
    const authorize = await WhiteoutCedar.open(manifest);
    let run, current, receipt, pending;

    function reset() {
      run = crypto.randomUUID();
      current = receipt = pending = null;
    }

    async function seek(issue) {
      reset();
      const token = run;
      const digest = digests.get(issue);
      if (!digest) throw new Error("Unknown replay issue");
      const raw = await read("issues/" + filename(issue), digest);
      if (run !== token) return null;
      const data = JSON.parse(raw);
      if (data.issue !== issue || Object.hasOwn(data, "recorded") !== (manifest.saved === true)) {
        throw new Error("Wrong replay issue or scoring mode");
      }
      const { history, recorded, policyInputs } = data;
      let features = null;
      if (policyInputs) {
        // Reconstruct issue-time inputs for Cedar. The probability comes from the saved decision.
        const [three, , one, now] = history;
        const hourIST = new Date(Date.parse(issue) + 19800000).getUTCHours();
        const angle = 2 * Math.PI * hourIST / 24;
        features = [
          now.metres, now.metres - one.metres, now.metres - three.metres,
          Number(now.low), Number(now.high), policyInputs.spread, policyInputs.wind,
          Math.sin(angle), Math.cos(angle),
        ];
      }
      current = { issue, digest, features, history, recorded };
      return { issue, digest, history };
    }

    async function decide(point) {
      const { issue, digest, features, history, recorded } = point;
      if (manifest.saved && !recorded) return withheld("No eligible decision in the saved run.");
      const score = Object.freeze(recorded.score ?? { probability: null, permille: null, alert: -1 });
      point.context = { issue, digest, run, modelId, features, history, score };
      let permitted = false;
      try {
        const result = await authorize?.(point.context);
        if (manifest.policyHash) point.policy = result;
        permitted = result?.ReleaseModel === true && result?.ShowForecast === true &&
          (!manifest.policyHash || result.permitted === true) &&
          (!manifest.saved || recorded.allowed === true) &&
          Array.isArray(result.diagnostics) && result.diagnostics.length === 0;
      } catch {
        // Never render adapter diagnostics. They may contain a denied score.
      }
      const { probability, alert } = score;
      if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
        return withheld("Four consecutive hourly readings are required.");
      }
      if (alert !== 0 && alert !== 1) return withheld("This hour falls outside the model’s evidence rules.");
      if (!authorize) return withheld("Cedar authorization is unavailable.");
      if (permitted) return { probability, alert, reason: "" };
      return withheld("Forecast authorization was denied or incomplete.");
    }

    function seal(issue, digest, decision) {
      return Object.freeze({ issue, digest, modelId, run, policy: current.policy,
        decision: Object.freeze(decision) });
    }

    async function sandbox(minimum) {
      const ticket = receipt;
      if (!ticket?.policy?.permitted || ticket.decision.probability === null ||
          !Number.isSafeInteger(minimum) || minimum <= 30) return null;
      const result = await authorize(current.context, minimum);
      return ticket === receipt ? result : null;
    }

    async function commit() {
      if (!current) return null;
      if (receipt) return receipt;
      const point = current;
      pending ??= decide(point);
      const decision = await pending;
      if (point !== current) return null;
      receipt ??= seal(point.issue, point.digest, decision);
      return receipt;
    }

    async function reveal(ticket) {
      if (!ticket || ticket !== receipt) return null;
      const target = new Date(Date.parse(ticket.issue) + 7200000).toISOString().replace(".000Z", "Z");
      try {
        const raw = await read("truth/" + filename(ticket.issue), targetHashes.get(ticket.issue));
        if (ticket !== receipt) return null;
        const { issue, metres, low, high } = JSON.parse(raw);
        if (issue === target && Number.isInteger(metres) && metres >= 0 && metres <= 10000 &&
            metres !== 9999 && low === (metres === 0) && high === (metres === 10000)) {
          return { issue, metres, low, high };
        }
      } catch {
        // A missing target must not be replaced by a nearby reading.
      }
      if (ticket !== receipt) return null;
      return { issue: target, metres: null, low: false, high: false };
    }

    return Object.freeze({ manifest, seek, reset, commit, reveal, sandbox, get receipt() { return receipt; } });
  }

  return Object.freeze({ open });
})();
