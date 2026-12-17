"""Reproduce development data and scoring evidence against the Phase 1 receipt."""

import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

import numpy as np

from .archive import DEVELOPMENT_YEARS, read_winter, winter_range
from .evaluate import (
    DEVELOPMENT_FOLDS, Forecast, actions, align_forecasts, candidate, choose_cutoff,
    embargo_hours, empirical, permille, require_classes, statistics, target,
)
from .features import pair_exact

GATE_COMMIT = "3e70ca59963430934ba46fb976044a99164ae429"
COUNTS_TO_RECONCILE = (
    "valid_hours", "eligible", "positive", "negative", "missing_target", "evaluable_onsets", "with_history"
)
REJECTIONS = (
    "invalid_row", "invalid_time", "out_of_range", "off_hour", "unsupported_report",
    "identical_duplicates", "conflicting_reports",
)


def source_url(year):
    winter_range(year)
    return "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + urlencode({
        "station": "VIDP", "data": "metar", "year1": year, "month1": 12, "day1": 1,
        "year2": year + 1, "month2": 2, "day2": 1, "tz": "Etc/UTC", "format": "onlycomma",
        "latlon": "no", "elev": "no", "missing": "M", "trace": "T", "direct": "no", "report_type": 3,
    })


def _load_snapshot(archive_dir, year, receipt):
    path = archive_dir / f"vidp-{year}.csv"
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != receipt["sha256"]:
        raise ValueError(f"{year} snapshot SHA-256 differs from Phase 1")
    observations, counts = read_winter(path, year)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"{year} snapshot changed while being read")
    rows = list(pair_exact(observations))
    positives = sum(row["label"] for row in rows)
    if counts["raw"] != len(observations) + sum(counts[reason] for reason in REJECTIONS):
        raise ValueError(f"{year} archive exclusion counts do not reconcile")
    manifest = {
        **counts, "sha256": digest, "source_url": source_url(year),
        "phase_1_snapshot_timestamp_utc": receipt["snapshot_mtime_utc"],
        "audit_snapshot_timestamp_utc": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat(),
        "valid_hours": len(observations), "eligible": len(rows),
        "positive": positives, "negative": len(rows) - positives,
        "missing_target": len(observations) - len(rows),
        "evaluable_onsets": sum(row["label"] and row["onset_eligible"] for row in rows),
        "with_history": sum(row["features"] is not None for row in rows),
        "positives_missing_history": sum(row["label"] and row["features"] is None for row in rows),
        "issues_already_low_missing_target": sum(item.visibility < 500 for item in observations.values()) -
            sum(row["persistence"] for row in rows),
        "rejections": {reason: counts[reason] for reason in REJECTIONS},
    }
    start, end = winter_range(year)
    manifest.update(range_start_utc=start.isoformat(), range_end_exclusive_utc=end.isoformat())
    for field in COUNTS_TO_RECONCILE:
        if manifest[field] != receipt[field]:
            raise ValueError(f"{year} {field} differs from Phase 1 ({receipt[field]} vs {manifest[field]})")
    return rows, manifest


def _score_fold(fit, calibration, tune, score):
    windows = (fit, calibration, tune, score)
    for window in windows:
        require_classes(target(window))
    gaps = [embargo_hours(earlier, later) for earlier, later in zip(windows, windows[1:])]
    y, tune_y = target(score), target(tune)
    hard = np.array([row["persistence"] for row in score], dtype=bool)
    onset = np.array([row["onset_eligible"] for row in score], dtype=bool)
    if (y & onset).sum() < 5:
        raise ValueError("Scoring partition has fewer than five onsets")
    budget = sum(row["persistence"] and not row["label"] for row in tune)
    calibrated = empirical(calibration, lambda row: row["persistence"])
    reference, _ = calibrated(score)
    methods = {
        "candidate": candidate(fit, calibration),
        "calibrated_persistence": calibrated,
        "hour_climatology": empirical(calibration, lambda row: row["hour"]),
        "persistence_plus_hour": empirical(calibration, lambda row: (row["persistence"], row["hour"])),
        "plain_logistic": candidate(fit, calibration, plain=True),
    }
    summaries = {"hard_persistence": statistics(y, hard, onset, hard.astype(float), reference, hard.astype(int))}
    predictions = {}
    for name, predict in methods.items():
        tune_p, tune_valid = predict(tune)
        cutoff, support = choose_cutoff(tune_p, tune_y, tune_valid, budget)
        p, valid = predict(score)
        issued = actions(permille(p), valid, support, cutoff)
        summaries[name] = {
            **statistics(y, hard, onset, p, reference, issued),
            "cutoff_permille": cutoff, "tuning_budget": budget, "tuning_bin_support": support.tolist(),
            "tuning_fp": int(((actions(permille(tune_p), tune_valid, support, cutoff) == 1) & ~tune_y).sum()),
        }
        predictions[name] = [
            Forecast(row["at"], float(probability) if math.isfinite(probability) else None, int(alert))
            for row, probability, alert in zip(score, p, issued, strict=True)
        ]
    return summaries, align_forecasts(score, predictions), gaps


def _reconcile_metrics(expected, actual, winter):
    if expected.keys() != actual.keys():
        raise ValueError(f"{winter} comparison method set differs from Phase 1")
    for method, metrics in actual.items():
        for key, value in metrics.items():
            old = expected[method][key]
            agrees = math.isclose(old, value, abs_tol=1e-12) if isinstance(value, float) and old is not None else old == value
            if not agrees:
                raise ValueError(f"{winter} {method} {key} differs from Phase 1 ({old} vs {value})")


def development_audit(archive_dir, phase_one_path):
    with Path(phase_one_path).open(encoding="utf-8-sig") as source:
        receipt = json.load(source)
    if receipt["gate_commit"] != GATE_COMMIT or receipt["outcome"] != "AMBIGUOUS":
        raise ValueError("Expected the approved AMBIGUOUS Phase 1 receipt")
    if len(receipt["folds"]) != len(DEVELOPMENT_FOLDS):
        raise ValueError("Phase 1 fold count differs from preregistration")

    inputs, manifest = {}, {}
    for year in DEVELOPMENT_YEARS:
        inputs[year], manifest[year] = _load_snapshot(
            Path(archive_dir), year, receipt["development_archives"][str(year)]
        )
    folds = []
    for (fit, cal, tune, score), prior in zip(DEVELOPMENT_FOLDS, receipt["folds"], strict=True):
        if (tuple(prior["fit"]), prior["calibration"], prior["tune"], prior["test"]) != (fit, cal, tune, score):
            raise ValueError(f"{score} split differs from Phase 1")
        metrics, ledger, gaps = _score_fold(
            [row for year in fit for row in inputs[year]], inputs[cal], inputs[tune], inputs[score]
        )
        _reconcile_metrics(prior["metrics"], metrics, score)
        folds.append({"fit": fit, "calibration": cal, "tune": tune, "score": score,
                      "embargo_hours": gaps, "metrics": metrics, "ledger": ledger})
    return {"gate_commit": GATE_COMMIT, "phase_1_outcome": receipt["outcome"],
            "phase_1_reconciled": True, "inputs": manifest, "folds": folds}
