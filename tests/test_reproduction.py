import subprocess
import sys
from pathlib import Path

import pytest

from whiteout.export import sha256


ROOT = Path(__file__).resolve().parents[1]


def test_cli_refuses_a_snapshot_with_the_wrong_digest(tmp_path):
    snapshot = tmp_path / "changed.csv"
    snapshot.write_bytes(b"station,valid,metar\n")
    result = subprocess.run(
        [sys.executable, str(ROOT / "tools/reproduce.py"), "--snapshot", str(snapshot)],
        cwd=tmp_path, capture_output=True, text=True, timeout=30,
    )
    assert result.returncode == 1
    assert "IEM snapshot SHA-256 differs" in result.stderr
    assert result.stdout == ""
    assert sorted(p.name for p in tmp_path.iterdir()) == ["changed.csv"]


def test_rebuilds_exact_pairs_with_frozen_scoring_and_cedar(tmp_path):
    if not (ROOT / "live/node_modules/@cedar-policy/cedar-wasm").is_dir():
        pytest.skip("Install pinned Cedar WASM with npm ci --prefix live")
    from tools.reproduce import evaluate_snapshot

    snapshot = tmp_path / "vidp.csv"
    reports = ((0, "1200"), (1, "0800"), (2, "0650"), (3, "0600"), (4, "0600"), (5, "0250"))
    csv = "station,valid,metar\n" + "".join(
        f"VIDP,2025-12-01 {hour:02}:00,VIDP 01{hour:02}00Z 27003KT {visibility} BR NSC 10/09 Q1020 NOSIG\n"
        for hour, visibility in reports
    )
    raw = csv.encode("ascii")
    snapshot.write_bytes(raw)

    result = evaluate_snapshot(snapshot, sha256(raw))

    assert result["eligible"] == 4
    assert result["paired"]["n"] == 1
    assert result["displayed"]["positives"] == 1
    assert result["displayed"]["onset_events"] == 1
    assert result["displayed"]["scored"] == 1
    assert result["displayed"]["brier_skill"] is not None
    assert result["observation_counts"]["raw"] == 6
