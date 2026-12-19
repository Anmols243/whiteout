"""Parity between the live Node path and the frozen Python pipeline and saved decisions."""

import json
import math
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from whiteout.archive import Observation, read_winter
from whiteout.features import features_at

ROOT = Path(__file__).resolve().parents[1]
DRIVER = ROOT / "live/test/parity-driver.cjs"
SNAPSHOTS = ROOT / "local/audit/remeasured"
CEDAR = ROOT / "live/node_modules/@cedar-policy/cedar-wasm"
HOUR = timedelta(hours=1)

pytestmark = pytest.mark.skipif(not CEDAR.is_dir(), reason="run npm ci in live/ first")


def node(request):
    out = subprocess.run(["node", str(DRIVER)], input=json.dumps(request).encode(), capture_output=True,
                         check=True, timeout=120)
    return json.loads(out.stdout)


def utc(at):
    return at.strftime("%Y-%m-%dT%H:%M:%SZ")


def same(a, b):
    if a is None or b is None:
        return a is b
    return math.isclose(a, b, rel_tol=0, abs_tol=1e-12)


def test_saved_scene_decisions_match_live_path():
    scenes = json.loads((ROOT / "release/scenes.json").read_bytes())
    for name in ("hero", "random", "worst"):
        scene = scenes[name]
        at = datetime.fromisoformat(scene["issue"])
        saved = scene["released"]
        history = {}
        observations = []
        for back, metres in zip(range(3, -1, -1), scene["history_metres"], strict=True):
            t = at - back * HOUR
            spread, wind = (saved["spread"], saved["wind"]) if back == 0 else (0, 0)
            history[t] = Observation(metres, metres == 0, metres == 10000, wind, spread, 0, False)
            observations.append({"at": utc(t), "visibility": metres, "low": metres == 0,
                                 "high": metres == 10000, "wind": wind, "spread": spread})
        expected = features_at(history, at)
        got = node({"mode": "decide", "issue": utc(at), "observations": observations})
        assert all(same(x, y) for x, y in zip(got["inputs"]["features"], expected, strict=True)), name
        decision = got["decision"]
        assert decision["released"] is True, name
        assert math.isclose(decision["probability"], saved["probability"], rel_tol=1e-12), name
        assert decision["alert"] == saved["alert"], name


def test_saved_abstention_scene_is_withheld_by_cedar():
    scene = json.loads((ROOT / "release/scenes.json").read_bytes())["abstention"]
    at = datetime.fromisoformat(scene["issue"])
    got = node({"mode": "decide", "issue": utc(at), "observations": [
        {"at": utc(at), "visibility": 2100, "low": False, "high": False, "wind": 3, "spread": 2}]})
    decision = got["decision"]
    assert decision["released"] is False and decision["probability"] is None
    show = next(t for t in decision["cedar"]["traces"] if t["action"] == "ShowForecast")
    assert show["determining_rules"] == ["MissingObservation"]


@pytest.mark.skipif(not SNAPSHOTS.is_dir(), reason="private development snapshots are not present")
@pytest.mark.parametrize("year", [2023, 2024])
def test_parser_and_features_match_python_on_development_winter(year):
    path = SNAPSHOTS / f"vidp-{year}.csv"
    observations, _ = read_winter(path, year)
    got = node({"mode": "csv", "path": str(path)})
    rows = {row[0].replace(".000Z", "Z"): row for row in got["rows"]}
    expected = {utc(at): item for at, item in observations.items()}
    assert rows.keys() == expected.keys()
    for key, item in expected.items():
        _, vis, low, high, wind, spread, feats = rows[key]
        assert (vis, low, high, wind, spread) == (item.visibility, item.low_censored, item.high_censored,
                                                  item.wind, item.spread), key
        python = features_at(observations, datetime.fromisoformat(key))
        if python is None:
            assert feats is None, key
        else:
            assert all(same(x, y) for x, y in zip(feats, python, strict=True)), key
