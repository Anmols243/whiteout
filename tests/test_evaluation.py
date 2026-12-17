"""The locked run is never invoked by these tests."""
import json
from datetime import datetime, timezone
from importlib import import_module

import pytest

from whiteout.features import HOUR


def implementation(name):
    try:
        return import_module("whiteout." + name)
    except ModuleNotFoundError as exc:
        pytest.fail(str(exc), pytrace=False)


def test_once_only(tmp_path):
    final = implementation("final")
    final.claim(tmp_path, "abc")
    with pytest.raises(FileExistsError):
        final.claim(tmp_path, "replacement")
    assert json.loads((tmp_path / "run.lock").read_bytes())["protocol"] == "abc"


def cohort():
    at = datetime(2024, 12, 1, tzinfo=timezone.utc)
    for i, (p, alert, low, current) in enumerate([
        (.8, 1, True, 500), (.2, 0, True, 400), (None, -1, True, 300),
        (.6, 1, False, 800), (.35, -1, False, 800), (.4, 1, False, 800),
    ]):
        yield dict(issue=(at + i * HOUR).strftime("%Y-%m-%dT%H:%M:%SZ"),
                   current=current, label=low, onset=i in (0, 3), displayed=alert,
                   forecasts={"candidate": [p, alert], "calibrated_persistence": [.25, 0]})


def test_coverage_and_blocks():
    stats = implementation("scorecard")
    rows = list(cohort())
    result = stats.score(rows)
    m = result["displayed"]
    assert (m["tp"], m["fp"], m["fn"], m["tn"]) == (1, 2, 1, 0)
    assert (m["positive_abstentions"], m["negative_abstentions"]) == (1, 1)
    assert m["recall"] == pytest.approx(1/3)
    assert m["onset_recall"] == 1 and m["onset_precision"] == .5
    assert m["scored"] == 5 and result["released"] == 4
    assert result["hourly"][7] == dict(hour=7, eligible=1, scored=0, released=0)
    assert result["false_runs"] == 2
    assert result["paired"]["n"] == 5
    assert result["bins"][2]["n"] == 4
    assert result["intervals"]["recall"]["ci95"] == [1/3, 1/3]
    assert result["intervals"]["recall"]["defined_draws"] == 2000
    assert result["intervals"]["bin_0"] == {"ci95": None, "defined_draws": 0}
    rows[0]["displayed"] = -1
    assert stats.score(rows)["displayed"]["recall"] == 0


def test_calibration_ties_and_undefined():
    stats = implementation("scorecard")
    rows = list(cohort())[:1]
    rows[0].update(label=False, displayed=-1, onset=False)
    rows[0]["forecasts"] = {"candidate": [.2995, -1], "calibrated_persistence": [0, 0]}
    r = stats.score(rows)
    assert r["displayed"]["brier_skill"] is None
    assert r["displayed"]["precision"] is None
    assert r["intervals"]["onset_precision"]["ci95"] is None
    assert r["bins"][2]["n"] == 1
    with pytest.raises(ValueError):
        stats.score(rows + rows)


def test_frozen_inference_boundaries():
    final = implementation("final")
    model = dict(transform=dict(medians=[0]*9, mean=[0]*9, scale=[1]*9,
                                lower=[0]*5, upper=[1000]*5),
                 logistic=dict(coefficients=[0]*9, intercept=0), sigmoid=dict(a=-1, b=0),
                 policy=dict(cutoff_permille=490, tuning_bin_support=[30]*3))
    x = [800, 0, 0, 0, 0, None, None, 0, 1]
    assert final.predict(model, [x, None]) == [
        dict(probability=.5, permille=500, alert=-1),
        dict(probability=None, permille=None, alert=-1)]
    model["policy"]["cutoff_permille"] = 489
    assert final.predict(model, [x])[0]["alert"] == 1
    x[0] = 1001
    assert final.predict(model, [x])[0]["alert"] == -1


def test_snapshot_parse_and_mismatch(tmp_path):
    final = implementation("final")
    path = tmp_path / "private.csv"
    path.write_text("station,valid,metar\nVIDP,2024-12-01 00:00,VIDP 010000Z 01001KT 0500 TEMPO 0100\n")
    start = datetime(2024, 12, 1, tzinfo=timezone.utc)
    with pytest.raises(ValueError):
        final.parse(path, "wrong", start, start+HOUR)
    obs, counts = final.parse(path, final.sha256(path.read_bytes()), start, start+HOUR)
    assert obs[start].visibility == 500 and counts["raw"] == 1


def test_recount_detects_tampering():
    stats = implementation("scorecard")
    rows = list(cohort())
    result = stats.score(rows)
    stats.recount(rows, result)
    result["displayed"]["fp"] = 1
    with pytest.raises(ValueError):
        stats.recount(rows, result)


def test_ledger_fails_closed_on_disagreement():
    final = implementation("final")
    rows = [dict(at=datetime(2024, 12, 1, tzinfo=timezone.utc), current=600,
                 label=True, onset_eligible=True)]
    scores = [dict(probability=.55, permille=550, alert=1)]
    trace = dict(EvaluateModel=True, ReleaseModel=True, ShowForecast=True, permitted=True,
                 diagnostics=[], traces=[])
    result = final.combine(rows, scores, [trace], {})
    assert result[0]["displayed"] == 1
    for change in [dict(diagnostics=["fault"]), dict(ShowForecast=False), dict(EvaluateModel=False)]:
        with pytest.raises(ValueError):
            final.combine(rows, scores, [{**trace, **change}], {})


def test_unverified_protocol_cannot_acquire(tmp_path, monkeypatch):
    final = implementation("final")
    monkeypatch.setattr(final, "FINAL", tmp_path)
    with pytest.raises(FileNotFoundError):
        final.evaluate()
    assert not list(tmp_path.iterdir())
    (tmp_path / "run.lock").touch()
    with pytest.raises(FileExistsError):
        final.evaluate()


def test_freeze_rejects_changed_code(tmp_path):
    protocol = implementation("protocol")
    a = tmp_path / "abc"
    a.write_bytes(b"approved")
    digest = protocol.sha256(a.read_bytes())
    protocol.verify_files({str(a): digest})
    a.write_bytes(b"edited")
    with pytest.raises(ValueError):
        protocol.verify_files({str(a): digest})


def test_locked_baselines_no_tuning_when_scoring():
    protocol = implementation("protocol")
    from whiteout.features import pair_exact
    from whiteout.archive import read_winter
    from pathlib import Path
    if not Path("local/models/whiteout-v1/freeze.json").exists():
        pytest.skip("Local freeze required")
    model, winters = protocol.development()
    assert model["policy"]["cutoff_permille"] == 349
    refs = protocol.freeze_references(winters)
    rows = list(pair_exact(read_winter("local/audit/remeasured/vidp-2024.csv", 2024)[0]))
    before = protocol.comparisons(rows, refs)
    assert set(before) == {"calibrated_persistence", "hour_climatology", "persistence_plus_hour", "plain_logistic"}
    for row in rows:
        row["label"] = not row["label"]
    assert protocol.comparisons(rows, refs) == before



def test_reconcile_exact_hour_and_saved_decision():
    final = implementation("final")
    from whiteout.archive import Observation
    from whiteout.features import pair_exact
    start = datetime(2024, 12, 1, tzinfo=timezone.utc)
    observations = {start + h*HOUR: Observation(m, False, False, 2, 9, 6, False)
                    for h, m in enumerate([600, 500, 250])}
    rows = list(pair_exact(observations))
    decision = dict(EvaluateModel=True, ReleaseModel=True, ShowForecast=False, permitted=False,
                    diagnostics=[], traces=[])
    ledger = final.combine(rows, [dict(probability=None, permille=None, alert=-1)], [decision], {})
    final.reconcile(observations, ledger)
    for change in [dict(label=False), dict(displayed=1), dict(onset=False), dict(current=601)]:
        with pytest.raises(ValueError):
            final.reconcile(observations, [{**ledger[0], **change}])


def test_recount_requires_ledger_digest(tmp_path, monkeypatch):
    final = implementation("final")
    monkeypatch.setattr(final, "FINAL", tmp_path)
    (tmp_path / "ledger.json").write_bytes(b"{}")
    (tmp_path / "ledger.sha256").write_text("wrong")
    with pytest.raises(ValueError, match="ledger.json"):
        final.report()


def test_saved_preview_handles_full_veto_and_hides_hero(tmp_path, monkeypatch):
    protocol = implementation("protocol")
    gate = implementation("gate")
    from whiteout.archive import Observation
    from whiteout.scorecard import score
    monkeypatch.setattr(protocol, "FROZEN", tmp_path)
    (tmp_path / "model.json").write_text("{}")
    monkeypatch.setattr(gate, "package", lambda *a, **k: {"policyHash": "fixture"})
    at = datetime(2024, 12, 1, tzinfo=timezone.utc)
    output = tmp_path / "private"
    rows = list(cohort())[:1]
    rows[0].update(displayed=-1, score=dict(probability=.8, permille=800, alert=1))
    obs = {at: Observation(500, False, False, 2, 4, 2, False)}
    protocol.preview(output, obs, rows, at, at+HOUR, at, saved=True,
                     report=dict(score(rows), hero_metres=[500, 500, 100]))
    manifest = json.loads((output / "manifest.json").read_bytes())
    assert manifest["example"] is None
    assert manifest["report"]["released"] == 0
    assert "hero_metres" not in manifest["report"]
