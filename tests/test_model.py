import json
import math
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from importlib import import_module

import numpy as np
import pytest

from whiteout.archive import Observation
from whiteout.features import features_at, pair_exact


def module(name):
    try:
        return import_module(f"whiteout.{name}")
    except ModuleNotFoundError as exc:
        if exc.name != f"whiteout.{name}":
            raise
        pytest.fail(f"Missing Phase 3 module whiteout.{name}", pytrace=False)


def synthetic_rows(year):
    start = datetime(year, 12, 1, tzinfo=timezone.utc)
    return [
        {
            "at": start + timedelta(hours=i), "target_at": start + timedelta(hours=i + 2),
            "label": i % 2 == 0, "persistence": i % 2 == 0, "hour": i % 24,
            "features": (300 + i * 5, -300 if i % 2 == 0 else 300, i * 5,
                         0, 0, 4 + i % 3, 3 if i % 4 else None,
                         math.sin(i * math.pi / 12), math.cos(i * math.pi / 12)),
        }
        for i in range(80)
    ]


def test_fold_boundaries():
    train = module("train")
    by_year = {year: synthetic_rows(year) for year in range(2020, 2025)}
    fit, calibration, tuning, gaps = train.candidate_partitions(by_year)
    assert len(fit) == 240
    assert {v["at"].year for v in fit} == {2020, 2021, 2022}
    assert {v["at"].year for v in calibration} == {2023}
    assert {v["at"].year for v in tuning} == {2024}
    assert min(gaps) >= 24
    with pytest.raises(ValueError, match="sealed"):
        train.candidate_partitions({**by_year, 2025: synthetic_rows(2025)})
    by_year[2023] = by_year[2022]
    with pytest.raises(ValueError, match="embargo"):
        train.candidate_partitions(by_year)


def test_future_mutation():
    model = module("evaluate")
    fitted = model.fit_logistic(synthetic_rows(2022), synthetic_rows(2023))
    issue = datetime(2024, 12, 30, 23, tzinfo=timezone.utc)
    readings = {
        issue - timedelta(hours=i): Observation(750 + 300 * i, False, False, 3, 13, 9, False)
        for i in range(4)
    }
    original = {**readings, issue + timedelta(hours=2): Observation(250, False, False, 3, 13, 9, False)}
    changed = {**readings, issue + timedelta(hours=2): Observation(950, False, False, 3, 13, 9, False)}
    before = next(r for r in pair_exact(original) if r["at"] == issue)
    after = next(r for r in pair_exact(dict(reversed(list(changed.items())))) if r["at"] == issue)
    assert before["label"] and not after["label"]
    assert before["features"] == after["features"] == features_at(readings, issue)
    p, _ = fitted.predict([before, after])
    assert np.isfinite(p).all() and p[0] == p[1]


def test_export_parity():
    export = module("export")
    evaluate = module("evaluate")
    fit, cal, tune = (synthetic_rows(year) for year in (2022, 2023, 2024))
    fitted = evaluate.fit_logistic(fit, cal)
    probabilities, in_range = fitted.predict(tune)
    cutoff, counts = evaluate.choose_cutoff(probabilities, evaluate.target(tune), in_range, budget=1)
    bundle = export.model_bundle(fitted, cutoff, counts)
    cases = tune[30:41] + [{"features": None}, {"features": (9000, 300, 0, 0, 0, 5, 3, 0, 1)}]
    receipt = export.verify_browser(bundle, fitted, cases)
    assert receipt["cases"] == 13
    assert receipt["max_error"] <= 1e-6
    assert receipt["permille_mismatches"] == receipt["decision_mismatches"] == 0
    assert receipt["invalid_input_withheld"]
    assert receipt["malformed_model_rejected"]


def test_tuning_is_independent_of_targets_after_the_allowed_window():
    train = module("train")
    fit, cal, tune, _ = train.candidate_partitions({year: synthetic_rows(year) for year in range(2020, 2025)})
    bundle, evidence, _ = train.build_candidate(fit, cal, tune)
    assert evidence["tuning_false_alert_hours"] <= evidence["persistence_false_alert_budget"]
    assert sum(bundle["policy"]["tuning_bin_support"]) == 80
    assert bundle["policy"]["band_permille"] == 10
    assert bundle["policy"]["minimum_bin_support"] == 30
    assert json.loads(json.dumps(bundle, allow_nan=False))["policy"]["gate_outcome"] == "AMBIGUOUS"


def test_existing_freeze_cannot_be_overwritten(tmp_path):
    freeze = tmp_path / "freeze"
    freeze.mkdir()
    record = freeze / "freeze.json"
    record.write_text('{"original":true}', encoding="utf-8")
    result = subprocess.run([sys.executable, "-m", "whiteout", "train",
                             "--output", str(freeze)], capture_output=True, text=True)
    assert result.returncode == 1
    assert "Freeze already exists" in result.stderr
    assert record.read_text(encoding="utf-8") == '{"original":true}'
