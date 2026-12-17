"""Freeze one browser candidate using only the accepted development partitions."""

import json
import os
import platform
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import sklearn

from .audit import GATE_COMMIT, _load_snapshot
from .evaluate import FIT_SEED, actions, bins_for, choose_cutoff, embargo_hours, fit_logistic, permille, target
from .export import SCORER, json_bytes, model_bundle, sha256, verify_browser

GATE = Path(__file__).resolve().parents[1] / "docs/planning/EVALUATION_GATE.md"
PHASE_2_COMMIT = "08ab79ed979babe9bd24d58bf03030480d74b8ce"


def candidate_partitions(development):
    if set(development) != set(range(2020, 2025)):
        raise ValueError("Expected only the five primary development winters. Holdout sealed.")
    fit = [row for year in (2020, 2021, 2022) for row in development[year]]
    cal, tune = development[2023], development[2024]
    if not fit or not cal or not tune:
        raise ValueError("One or more registered partitions are empty")
    gaps = [embargo_hours(fit, cal), embargo_hours(cal, tune)]
    return fit, cal, tune, gaps


def build_candidate(fit, calibration, tuning):
    fitted = fit_logistic(fit, calibration)
    probabilities, available = fitted.predict(tuning)
    y = target(tuning)
    budget = sum(row["persistence"] and not row["label"] for row in tuning)
    cutoff, support = choose_cutoff(probabilities, y, available, budget)
    q = permille(probabilities)
    issued = actions(q, available, support, cutoff)
    false_alerts = int(((issued == 1) & ~y).sum())
    scored = np.isfinite(probabilities)
    if not np.any(scored) or false_alerts > budget or len(np.unique(y[scored])) != 2:
        raise ValueError("Insufficient tuning evidence or false-alert budget breached")
    bins = bins_for(q)
    ratios = []
    for i in range(3):
        selected = scored & (bins == i)
        ratios.append({
            "count": int(selected.sum()), "positive_count": int(y[selected].sum()),
            "mean_probability": float(probabilities[selected].mean()) if selected.any() else None,
            "observed_frequency": float(y[selected].mean()) if selected.any() else None,
        })
    evidence = {
        "role": "chronological tuning after sigmoid fit",
        "tuning_false_alert_hours": false_alerts, "persistence_false_alert_budget": budget,
        "eligible_rows": len(tuning), "scored_rows": int(scored.sum()),
        "brier": float(np.mean((probabilities[scored] - y[scored]) ** 2)),
        "reliability_bins": ratios,
    }
    return model_bundle(fitted, cutoff, support), evidence, fitted


def _partition_record(rows):
    ordered = sorted(rows, key=lambda row: row["at"])
    return {
        "issues": len(ordered), "with_required_history": sum(row["features"] is not None for row in ordered),
        "first_issue_utc": ordered[0]["at"].isoformat(),
        "last_target_utc": ordered[-1]["target_at"].isoformat(),
        "positive_targets": sum(row["label"] for row in ordered),
        "sha256": sha256(json_bytes([[row["at"].isoformat(), row["target_at"].isoformat(), row["label"],
                                       row["features"]] for row in ordered])),
    }


def freeze_candidate(archive_dir, phase_one_path, audit_path, output):
    output = Path(output)
    if os.path.lexists(output):
        raise ValueError(f"Freeze already exists at {output}")
    registered = subprocess.check_output(["git", "show", f"{GATE_COMMIT}:docs/planning/EVALUATION_GATE.md"])
    if registered.replace(b"\r\n", b"\n") != GATE.read_bytes().replace(b"\r\n", b"\n"):
        raise ValueError("Gate file differs from the approved commit")
    with Path(phase_one_path).open(encoding="utf-8-sig") as source:
        prior = json.load(source)
    with Path(audit_path).open(encoding="utf-8-sig") as source:
        audit = json.load(source)
    if (prior["gate_commit"] != GATE_COMMIT or prior["outcome"] != "AMBIGUOUS"
            or audit["gate_commit"] != GATE_COMMIT or audit["phase_1_outcome"] != "AMBIGUOUS"
            or audit["phase_1_reconciled"] is not True
            or set(audit["inputs"]) != {str(year) for year in range(2020, 2025)}):
        raise ValueError("Accepted primary-split evidence is required")
    development = {}
    for year in range(2020, 2025):
        expected = prior["development_archives"][str(year)]
        if audit["inputs"][str(year)]["sha256"] != expected["sha256"]:
            raise ValueError(f"Phase 1 and Phase 2 snapshot hashes disagree for {year}")
        development[year], _ = _load_snapshot(Path(archive_dir), year, expected)
    fit, cal, tune, gaps = candidate_partitions(development)
    bundle, calibration, fitted = build_candidate(fit, cal, tune)
    parity = verify_browser(bundle, fitted, tune)
    model = json_bytes(bundle)
    record = {
        "version": "whiteout-freeze-v1", "frozen_at_utc": datetime.now(timezone.utc).isoformat(),
        "gate_commit": GATE_COMMIT, "phase_2_commit": PHASE_2_COMMIT, "gate_outcome": "AMBIGUOUS",
        "holdout": {"winter": "2025–26", "status": "sealed"},
        "model_id": bundle["model_id"], "model_file_sha256": sha256(model),
        "component_sha256": {name: sha256(json_bytes(bundle[name])) for name in
                            ("features", "transform", "logistic", "sigmoid", "policy", "target", "disclaimer")},
        "source_sha256": {
            key: sha256(path.read_bytes().replace(b"\r\n", b"\n"))
            for key, path in {"web/model.js": SCORER, **{
                f"whiteout/{name}": Path(__file__).with_name(name)
                for name in ("archive.py", "features.py", "evaluate.py", "train.py", "export.py")
            }}.items()
        },
        "gate_sha256": sha256(registered.replace(b"\r\n", b"\n")),
        "snapshot_sha256": {year: item["sha256"] for year, item in audit["inputs"].items()},
        "partitions": {"fit": _partition_record(fit), "calibration": _partition_record(cal),
                       "tuning": _partition_record(tune), "embargo_hours": gaps},
        "estimator": {"algorithm": "L2 logistic regression", "C": 1, "seed": FIT_SEED,
                      "calibration": "frozen-estimator sigmoid"},
        "runtime": {"python": platform.python_version(), "numpy": np.__version__, "scikit_learn": sklearn.__version__},
        "policy": bundle["policy"], "calibration_evidence": calibration,
        "browser_parity": parity, "disclaimer": bundle["disclaimer"],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".whiteout-freeze-") as temporary:
        staging = Path(temporary) / "candidate"
        staging.mkdir()
        (staging / "model.json").write_bytes(model)
        (staging / "freeze.json").write_bytes(json_bytes(record))
        if os.path.lexists(output):
            raise ValueError(f"Freeze already exists at {output}")
        staging.rename(output)
    return record
