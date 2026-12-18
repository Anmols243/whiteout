// Shared Cedar context and decision handling for Node and the replay worker.
const WhiteoutCedar = (() => {
  const version = "whiteout-replay-policy-v1";
  const permits = {
    EvaluateModel: "RetrospectiveOnly", ReleaseModel: "ValidatedRelease", ShowForecast: "EligibleIssue",
  };
  const actions = Object.keys(permits);
  const forbids = [
    "StaleObservation", "MissingObservation", "LowBinSupport",
    "OutOfRange", "WrongModelVersion", "ProbabilityBand",
  ];
  const rules = [...Object.values(permits), ...forbids];
  const invalid = "Invalid evidence or Cedar response";
  const safeErrors = new Set(["Evaluation error", ...rules.map(id => "Evaluation error in " + id)]);
  const validQ = q => Number.isInteger(q) && q >= 0 && q <= 1000;
  const check = ok => { if (!ok) throw new Error("Invalid authorization evidence"); };

  function closed(error) {
    return {
      EvaluateModel: false, ReleaseModel: false, ShowForecast: false, permitted: false,
      support: null, version, diagnostics: [error],
      traces: actions.map(action => ({ action, decision: "Deny", determining_rules: [], errors: [error] })),
    };
  }

  function evidence({ issue, history, features, score, modelId }, { policy, transform, model_id }, verified) {
    const t = Date.parse(issue);
    check(typeof issue === "string" && Number.isFinite(t) && t % 3600000 === 0 &&
      new Date(t).toISOString().replace(".000Z", "Z") === issue &&
      Array.isArray(history) && typeof modelId === "string" && modelId.length > 0);
    const readings = history.slice(-4).reverse();
    const missing = readings.length < 4 || readings.some(r => r?.metres == null);
    const stale = readings.some((r, i) => r?.metres != null && Date.parse(r.issue) !== t - i * 3600000);
    check(readings.every(r => r?.metres == null || (Number.isInteger(r.metres) &&
      r.metres >= 0 && r.metres <= 10000 && r.metres !== 9999)));

    const { probability, permille: q, alert } = score;
    const scored = probability !== null;
    let support = 0, inRange = true;
    if (scored) {
      check(Number.isFinite(probability) && probability >= 0 && probability <= 1 &&
        q === Math.floor(probability * 1000 + 0.5) && [-1, 0, 1].includes(alert));
      check(Array.isArray(features) && features.length === 9);
      const values = Array.from(features, (x, i) =>
        x === null && (i === 5 || i === 6) ? transform.medians[i] : x);
      check(values.every(Number.isFinite));
      inRange = [0, 1, 2, 5, 6].every((index, i) =>
        values[index] >= transform.lower[i] && values[index] <= transform.upper[i]);
      support = policy.tuning_bin_support[q < 100 ? 0 : q < 300 ? 1 : 2];
    } else {
      check(missing && features === null && q === null && alert === -1);
    }
    return {
      verified, outcome: policy.gate_outcome, correctVersion: modelId === model_id,
      missing, stale, inRange, support, scored, q: q ?? 0,
      hasCutoff: policy.cutoff_permille !== null, cutoff: policy.cutoff_permille ?? 0,
    };
  }

  function trace(cedar, action, context, preparsedPolicySetId) {
    const answer = cedar.statefulIsAuthorized({
      principal: { type: "Viewer", id: "replay" }, action: { type: "Action", id: action },
      resource: { type: "Model", id: "whiteout" }, entities: [], context, preparsedPolicySetId,
    });
    check(answer.type === "success" && Array.isArray(answer.warnings) && !answer.warnings.length);
    const { decision, diagnostics: { reason, errors } } = answer.response;
    check(["allow", "deny"].includes(decision) && Array.isArray(reason) && Array.isArray(errors));
    check(decision === "allow" ? reason.length === 1 && reason[0] === permits[action] :
      reason.every(id => forbids.includes(id) || id === "SandboxSupport"));
    // Raw Cedar messages can contain inputs. Only authenticated policy IDs leave the worker.
    return {
      action, decision: decision === "allow" ? "Allow" : "Deny", determining_rules: reason.sort(),
      errors: errors.map(e => rules.includes(e?.policyId) ?
        "Evaluation error in " + e.policyId : "Evaluation error").sort(),
    };
  }

  function compile(cedar, manifest, config, model) {
    const { policy, transform } = model;
    check(cedar.getCedarVersion() === "4.16.0" && manifest.version === version && config.modelId === model.model_id &&
      manifest.modelId === config.modelId && manifest.modelHash === config.modelHash &&
      config.version === version && policy.version === version && typeof config.verified === "boolean" &&
      rules.length === Object.keys(config.policies).length && rules.every(id => Object.hasOwn(config.policies, id)));
    check(policy.minimum_bin_support === 30 && policy.band_permille === 10 &&
      JSON.stringify(policy.bin_edges_permille) === "[100,300]" &&
      (policy.cutoff_permille === null || validQ(policy.cutoff_permille)) &&
      policy.tuning_bin_support.length === 3 &&
      policy.tuning_bin_support.every(n => Number.isSafeInteger(n) && n >= 0) &&
      [transform.lower, transform.upper].every(a => a.length === 5 && a.every(Number.isFinite)) &&
      transform.lower.every((lo, i) => lo <= transform.upper[i]));
    return (contexts, minimum = null) => {
      const staticPolicies = { ...config.policies };
      if (minimum !== null) {
        check(Number.isSafeInteger(minimum) && minimum > 30);
        staticPolicies.SandboxSupport =
          'forbid(principal, action == Action::"ShowForecast", resource) when { context.scored && context.support < ' +
          minimum + " };";
      }
      const id = minimum === null ? "production" : "sandbox";
      check(cedar.preparsePolicySet(id, { staticPolicies }).type === "success");
      return contexts.map(row => {
        try {
          const context = evidence(row, model, config.verified);
          const traces = actions.map(action => trace(cedar, action, context, id));
          const diagnostics = traces.flatMap(t => t.errors);
          const allowed = Object.fromEntries(traces.map(t => [t.action, t.decision === "Allow" && !t.errors.length]));
          return {
            ...allowed, traces, diagnostics, version, support: context.scored ? context.support : null,
            permitted: allowed.ReleaseModel && allowed.ShowForecast && !diagnostics.length,
          };
        } catch {
          return closed(invalid);
        }
      });
    };
  }

  function valid(result, minimum) {
    if (Object.keys(result).length !== 8 || result.version !== version ||
        !Array.isArray(result.traces) || result.traces.length !== actions.length ||
        !Array.isArray(result.diagnostics)) return false;
    if (result.diagnostics[0] === invalid) return JSON.stringify(result) === JSON.stringify(closed(invalid));
    if (result.support === null ? result.ShowForecast :
        !Number.isSafeInteger(result.support) || result.support < 0) return false;
    const errors = result.traces.flatMap(t => t.errors);
    return actions.every((action, i) => {
      const t = result.traces[i];
      const ids = t.determining_rules;
      return Object.keys(t).length === 4 && t.action === action && ["Allow", "Deny"].includes(t.decision) &&
        Array.isArray(ids) && new Set(ids).size === ids.length &&
        Array.isArray(t.errors) && t.errors.every(e => safeErrors.has(e)) &&
        result[action] === (t.decision === "Allow" && !t.errors.length) &&
        (t.decision === "Allow" ? ids.length === 1 && ids[0] === permits[action] :
          ids.every(id => forbids.includes(id) || (minimum !== null && id === "SandboxSupport")));
    }) && JSON.stringify(errors) === JSON.stringify(result.diagnostics) &&
      result.permitted === (result.ReleaseModel && result.ShowForecast && !errors.length);
  }

  async function open({ modelId, modelHash, policyHash, version } = {}, timeout = 10000) {
    // A worker lets the deadline stop even a blocking WASM call. Each channel
    // belongs to one batch, so late replies cannot authorize another issue.
    let worker;
    const authorize = async (context, minimum = null) => (await authorize.batch([context], minimum))[0];
    authorize.batch = (contexts, minimum = null) => new Promise(resolve => {
      const channel = new MessageChannel();
      const port = channel.port1;
      const timer = setTimeout(() => {
        worker?.terminate();
        worker = null;
        finish(null, "Authorization timeout");
      }, timeout);
      function finish(results, error = "Authorization unavailable") {
        clearTimeout(timer);
        port.close();
        try {
          if (Array.isArray(results) && results.length === contexts.length &&
              Array.from(results).every(r => valid(r, minimum))) {
            resolve(results);
            return;
          }
        } catch { /* malformed reply */ }
        resolve(contexts.map(() => closed(error)));
      }
      port.onmessage = event => finish(event.data);
      port.onmessageerror = () => finish(null);
      try {
        worker ??= new Worker("cedar-worker.js", { type: "module" });
        worker.postMessage({ manifest: { modelId, modelHash, policyHash, version }, contexts, minimum }, [channel.port2]);
      } catch {
        finish(null);
      }
    });
    return authorize;
  }

  return Object.freeze({ compile, open });
})();

if (typeof module !== "undefined") module.exports = WhiteoutCedar;
else globalThis.WhiteoutCedar = WhiteoutCedar;
