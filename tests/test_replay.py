import json
import subprocess
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path

import pytest

from whiteout.archive import Observation
from whiteout.features import HOUR


def run_js(case):
    script = Path(__file__).with_name("replay.test.js")
    result = subprocess.run(["node", str(script), case], capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stderr


def test_seal_and_seek():
    run_js("seal")


def test_saved_data_never_rescored_as_development():
    run_js("mixed")


def test_no_render_without_permit():
    run_js("deny")


def test_stale_requests():
    run_js("race")


def test_authorization_includes_weak_evidence_without_overriding_veto():
    run_js("weak")


def test_invalid_target_is_unavailable():
    run_js("invalid")


def test_day_selection():
    from whiteout.replay import selections

    start = datetime(2024, 12, 1, 18, tzinfo=timezone.utc)
    # First two issues straddle IST midnight. Lowest two probabilities on Dec 2
    # tie, with Dec 3 tied too. Abstentions and negatives must not enter misses.
    examples = [
        (0, True, 0, .13), (1, True, 0, .05), (2, True, 0, .05),
        (24, False, 0, .01), (48, True, 0, .05), (72, True, -1, .001),
        (96, True, 0, .15), (97, True, 1, .8),
    ]
    rows = [{"at": start + h * HOUR, "label": label} for h, label, _, _ in examples]
    scores = [{"alert": alert, "probability": p} for _, _, alert, p in examples]
    picks = selections(rows[::-1], scores[::-1], start)
    assert picks["random"] == "2024-12-04T18:00:00Z"
    assert picks["misses"] == [
        "2024-12-01T19:00:00Z", "2024-12-03T18:00:00Z", "2024-12-01T18:00:00Z",
    ]
    assert picks["abstention"] == "2024-12-04T18:00:00Z"
    assert selections(rows, scores, start + 72 * HOUR)["random"] == "2024-12-01T18:00:00Z"
    assert selections(rows[3:4], scores[3:4], start)["misses"] == []


def test_history_assets_separate_truth_and_keep_gaps(tmp_path):
    from whiteout.replay import write_issue

    at = datetime(2024, 12, 28, 18, tzinfo=timezone.utc)
    observed = {
        at - 2 * HOUR: Observation(10000, False, True, 1, 10, 4, False),
        at: Observation(0, True, False, 1, 10, 4, False),
        at + 2 * HOUR: Observation(500, False, False, 1, 11, 5, False),
    }
    for name in ("issues", "truth"):
        (tmp_path / name).mkdir()
    slot = write_issue(tmp_path, observed, at)
    assert slot["hour"] == 23 and slot["date"] == "2024-12-28" and not slot["missing"]
    path = tmp_path / "issues/2024122818.json"
    raw = path.read_bytes()
    data = json.loads(raw)
    assert [point["metres"] for point in data["history"]] == [None] * 6 + [10000, None, 0]
    assert data["history"][6]["high"] and data["history"][8]["low"]
    assert data["features"] is None
    truth = tmp_path / "truth/2024122818.json"
    assert json.loads(truth.read_bytes()) == {
        "issue": "2024-12-28T20:00:00Z", "metres": 500, "low": False, "high": False,
    }
    del observed[at + 2 * HOUR]
    write_issue(tmp_path, observed, at)
    assert path.read_bytes() == raw
    assert json.loads(truth.read_bytes())["metres"] is None
    assert write_issue(tmp_path, observed, at + HOUR)["missing"]


def test_tampered_file_rejected(tmp_path):
    from whiteout.replay import verified

    path = tmp_path / "model.json"
    approved = sha256(b"frozen").hexdigest()
    path.write_bytes(b"frozen")
    assert verified(path, approved) == b"frozen"
    path.write_bytes(b"changed")
    with pytest.raises(ValueError):
        verified(path, approved)
