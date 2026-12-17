// Portable Phase 3 scorer. Replay display requires the Phase 5 Cedar authorizer.
const WhiteoutModel = (() => {
  const features = [
    "visibility_m", "visibility_change_1h_m", "visibility_change_3h_m",
    "visibility_below_50", "visibility_capped", "temperature_dewpoint_spread_c",
    "wind_kt", "ist_hour_sin", "ist_hour_cos",
  ];
  const rangeIndices = [0, 1, 2, 5, 6];
  const vector = (values, length) => Array.isArray(values) &&
    values.length === length && values.every(Number.isFinite);

  function parse(serialized) {
    const data = JSON.parse(serialized);
    const { transform, logistic, sigmoid, policy } = data;
    if (data.schema !== "whiteout-browser-model-v1" ||
        !/^[0-9a-f]{64}$/.test(data.model_id) ||
        !Array.isArray(data.features) || data.features.length !== features.length ||
        !features.every((name, i) => data.features[i] === name) ||
        !vector(transform?.medians, features.length) ||
        !vector(transform?.mean, features.length) ||
        !vector(transform?.scale, features.length) || transform.scale.some(x => x <= 0) ||
        !vector(transform?.lower, rangeIndices.length) ||
        !vector(transform?.upper, rangeIndices.length) ||
        transform.lower.some((lo, i) => lo > transform.upper[i]) ||
        !vector(logistic?.coefficients, features.length) || !Number.isFinite(logistic?.intercept) ||
        !Number.isFinite(sigmoid?.a) || !Number.isFinite(sigmoid?.b) || sigmoid.a === 0 ||
        policy?.version !== "whiteout-replay-policy-v1" || policy.gate_outcome !== "AMBIGUOUS" ||
        policy.band_permille !== 10 || policy.minimum_bin_support !== 30 ||
        !vector(policy.bin_edges_permille, 2) ||
        policy.bin_edges_permille[0] !== 100 || policy.bin_edges_permille[1] !== 300 ||
        !vector(policy.tuning_bin_support, 3) ||
        policy.tuning_bin_support.some(n => !Number.isSafeInteger(n) || n < 0) ||
        (policy.cutoff_permille !== null && (!Number.isInteger(policy.cutoff_permille) ||
          policy.cutoff_permille < 0 || policy.cutoff_permille > 1000))) {
      throw new TypeError("Invalid Whiteout model bundle");
    }

    return Object.freeze({
      score(input) {
        if (!Array.isArray(input) || input.length !== features.length) {
          return { probability: null, permille: null, alert: -1 };
        }
        const values = Array.from(input, (value, i) =>
          value === null && (i === 5 || i === 6) ? transform.medians[i] : value);
        if (!values.every(Number.isFinite)) {
          return { probability: null, permille: null, alert: -1 };
        }
        const signal = values.reduce((sum, value, i) =>
          sum + ((value - transform.mean[i]) / transform.scale[i]) * logistic.coefficients[i], 0);
        const logit = -(sigmoid.a * (signal + logistic.intercept) + sigmoid.b);
        if (!Number.isFinite(logit)) return { probability: null, permille: null, alert: -1 };
        const exp = Math.exp(-Math.abs(logit));
        const probability = logit >= 0 ? 1 / (1 + exp) : exp / (1 + exp);
        const q = Math.floor(probability * 1000 + 0.5);
        const bin = q < policy.bin_edges_permille[0] ? 0 : q < policy.bin_edges_permille[1] ? 1 : 2;
        const inRange = rangeIndices.every((index, i) =>
          values[index] >= transform.lower[i] && values[index] <= transform.upper[i]);
        const cutoff = policy.cutoff_permille;
        const withheld = !inRange || policy.tuning_bin_support[bin] < policy.minimum_bin_support ||
          (cutoff !== null && Math.abs(q - cutoff) <= policy.band_permille);
        return { probability, permille: q, alert: withheld ? -1 : Number(cutoff !== null && q >= cutoff) };
      },
    });
  }

  return Object.freeze({ parse });
})();
