from datetime import datetime, timedelta, timezone

import pytest

from archive import audit, pairs, read_winter


def report(hour, visibility, suffix=""):
    return f"VIDP,2020-12-01 {hour:02d}:00,VIDP 01{hour:02d}00Z 00000KT {visibility} 12/10 Q1017 {suffix}\n"


def write_csv(path, *rows):
    path.write_text("station,valid,metar\n" + "".join(rows), encoding="utf8")
    return path


def test_exact_pairs_use_observed_visibility(tmp_path):
    archive = write_csv(tmp_path / "input.csv", report(0, "9999"), report(1, "0000"),
                        report(2, "0500", "TEMPO 0100"), report(4, "0300"))
    rows, diagnostics = read_winter(archive, 2020)
    by_issue = {row["at"].hour: row for row in pairs(rows)}
    assert rows[datetime(2020, 12, 1, tzinfo=timezone.utc)].visibility == 10000
    assert by_issue[0]["label"] is False
    assert by_issue[2]["label"] is True
    assert by_issue[2]["onset_eligible"] is False
    assert by_issue[2]["features"] is None
    assert audit(rows, diagnostics)["missing_target"] == 2


def test_conflicting_duplicates_are_quarantined(tmp_path):
    archive = write_csv(tmp_path / "input.csv", report(0, "0500"), report(0, "0600"),
                        report(2, "0300"), report(2, "0300"))
    rows, diagnostics = read_winter(archive, 2020)
    assert len(rows) == 1
    assert diagnostics["conflicting_hours"] == 1
    assert diagnostics["identical_duplicates"] == 1


def test_history_does_not_use_future_reports(tmp_path):
    prefix = [report(i, str(600 - i * 50).zfill(4)) for i in range(4)]
    def score_row(future):
        path = write_csv(tmp_path / "input.csv", *prefix, report(4, "0500"), report(5, future))
        rows, _ = read_winter(path, 2020)
        return next(row for row in pairs(rows) if row["at"].hour == 3)

    low, clear = score_row("0200"), score_row("9999")
    assert low["features"] == clear["features"]
    assert low["features"][:5] == (450, -50, -150, 0, 0)
    assert low["label"] and low["onset_eligible"] and not clear["label"]


def test_final_winter_refused_before_reading(tmp_path):
    with pytest.raises(ValueError, match="sealed"):
        read_winter(tmp_path / "does-not-exist.csv", 2025)
