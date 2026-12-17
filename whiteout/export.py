"""Numeric model serialization and parity verification in a real browser."""

import hashlib
import html
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from .evaluate import actions, permille

SCORER = Path(__file__).resolve().parents[1] / "web" / "model.js"
FEATURE_ORDER = (
    "visibility_m", "visibility_change_1h_m", "visibility_change_3h_m",
    "visibility_below_50", "visibility_capped", "temperature_dewpoint_spread_c",
    "wind_kt", "ist_hour_sin", "ist_hour_cos",
)


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def model_bundle(fitted, cutoff, counts):
    learned = fitted.calibrator.calibrated_classifiers_
    if fitted.plain or len(learned) != 1 or len(learned[0].calibrators) != 1:
        raise ValueError("Expected one registered binary sigmoid calibrated model")
    sigmoid = learned[0].calibrators[0]
    bundle = {
        "schema": "whiteout-browser-model-v1", "features": list(FEATURE_ORDER),
        "transform": {"medians": fitted.medians.tolist(), "mean": fitted.scaler.mean_.tolist(),
                      "scale": fitted.scaler.scale_.tolist(),
                      "lower": fitted.lower.tolist(), "upper": fitted.upper.tolist()},
        "logistic": {"coefficients": fitted.estimator.coef_[0].tolist(),
                     "intercept": float(fitted.estimator.intercept_[0])},
        "sigmoid": {"a": float(sigmoid.a_), "b": float(sigmoid.b_)},
        "target": {"station": "VIDP", "horizon_hours": 2, "strictly_below_metres": 500},
        "policy": {
            "version": "whiteout-replay-policy-v1", "gate_outcome": "AMBIGUOUS",
            "cutoff_permille": cutoff, "bin_edges_permille": [100, 300],
            "tuning_bin_support": counts.tolist(), "minimum_bin_support": 30, "band_permille": 10,
            "required_observation_lags_hours": [0, 1, 2, 3],
            "required_forecast_authorizations": ["ReleaseModel", "ShowForecast"],
            "withhold_for_diagnostic_error": True,
        },
        "disclaimer": "Historical research replay only. Do not use it for operational, aviation safety or travel decisions.",
    }
    return {**bundle, "model_id": sha256(json_bytes(bundle))}


def _browser_path():
    override = os.environ.get("WHITEOUT_BROWSER")
    if override:
        if Path(override).is_file():
            return override
        raise ValueError("WHITEOUT_BROWSER must point to a Chromium-based browser executable")
    for name in ("msedge", "chromium", "google-chrome", "chrome"):
        located = shutil.which(name)
        if located:
            return located
    for variable in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
        root = os.environ.get(variable)
        if root:
            for suffix in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"):
                path = Path(root) / suffix
                if path.is_file():
                    return str(path)
    raise ValueError("A Chromium-based browser is required to verify the freeze")


def _browser_scores(bundle, rows):
    # Embed only inert JSON. Unicode escapes prevent a closing script tag from entering HTML.
    payload = json_bytes({"bundle": bundle, "rows": [row["features"] for row in rows]})
    payload = payload.decode().replace("<", r"\u003c")
    with TemporaryDirectory(prefix="whiteout-parity-") as directory:
        root = Path(directory)
        shutil.copyfile(SCORER, root / "model.js")
        page = root / "parity.html"
        page.write_text(
            '<!doctype html><meta charset="utf-8"><title>Whiteout parity</title>'
            '<script src="model.js"></script><script type="application/json" id="fixture">'
            + payload + '</script><pre id="result"></pre><script>'
            'const { bundle, rows } = JSON.parse(document.getElementById("fixture").textContent);'
            'const model = WhiteoutModel.parse(JSON.stringify(bundle));'
            'let malformedRejected = false;'
            'try { bundle.transform.scale[0] = 0; WhiteoutModel.parse(JSON.stringify(bundle)); }'
            'catch (error) { malformedRejected = error instanceof TypeError; }'
            'document.getElementById("result").textContent = JSON.stringify({'
            'scores: rows.map(r => model.score(r)), invalid: model.score(Array(9).fill("0")),'
            'malformedRejected, engine: navigator.userAgent });</script>',
            encoding="utf-8",
        )
        completed = subprocess.run(
            [_browser_path(), "--headless=new", "--dump-dom", "--disable-gpu",
             "--disable-background-networking", "--no-first-run", "--disable-extensions",
             f"--user-data-dir={root / 'profile'}", page.as_uri()],
            capture_output=True, encoding="utf-8", errors="replace", timeout=60, check=True,
        )
    result = re.search(r'<pre id="result">(.+?)</pre>', completed.stdout, re.DOTALL)
    if not result:
        raise ValueError("Browser produced no parity result")
    return json.loads(html.unescape(result.group(1)))


def verify_browser(bundle, fitted, rows):
    result = _browser_scores(bundle, rows)
    probabilities, valid = fitted.predict(rows)
    q = permille(probabilities)
    policy = bundle["policy"]
    issued = actions(q, valid, np.array(policy["tuning_bin_support"]), policy["cutoff_permille"])
    errors, quantization_mismatches, decision_mismatches = [], 0, 0
    for p, expected_q, expected_alert, actual in zip(probabilities, q, issued, result["scores"], strict=True):
        if np.isfinite(p):
            if actual["probability"] is None:
                raise ValueError("Browser withheld a finite model score before policy")
            errors.append(abs(float(p) - actual["probability"]))
        elif actual["probability"] is not None:
            raise ValueError("Browser scored a row missing required observations")
        quantization_mismatches += actual["permille"] != (None if expected_q < 0 else int(expected_q))
        decision_mismatches += actual["alert"] != int(expected_alert)
    max_error = max(errors, default=0.0)
    invalid = result["invalid"] == {"probability": None, "permille": None, "alert": -1}
    if not errors or max_error > 1e-6 or quantization_mismatches or decision_mismatches:
        raise ValueError("Browser probability, permille or decision differs from Python")
    if not invalid or not result["malformedRejected"]:
        raise ValueError("Browser failed to withhold invalid input or reject a malformed model")
    return {
        "engine": result["engine"], "cases": len(rows), "finite_scores": len(errors),
        "max_error": max_error, "permille_mismatches": quantization_mismatches,
        "decision_mismatches": decision_mismatches, "invalid_input_withheld": invalid,
        "malformed_model_rejected": result["malformedRejected"],
    }
