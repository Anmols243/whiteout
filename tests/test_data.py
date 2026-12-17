import subprocess
import sys
from datetime import datetime, timedelta, timezone
from importlib import import_module

import pytest


def component(name):
    try:
        return import_module(f"whiteout.{name}")
    except ModuleNotFoundError as exc:
        if exc.name not in {"whiteout", f"whiteout.{name}"}:
            raise
        pytest.fail(f"Missing Task 2 component: whiteout.{name}", pytrace=False)


def csv_file(tmp_path, rows):
    file = tmp_path / "vidp.csv"
    file.write_text("station,valid,metar\n" + "\n".join(rows) + "\n", encoding="utf8")
    return file


def metar(at, body, station="VIDP"):
    stamp = datetime.fromisoformat(at).strftime("%d%H%M")
    return f"{station},{at},{station} {stamp}Z {body}"


def test_exact_pairs(tmp_path):
    rows = [
        metar("2020-12-31 23:00", "00000KT 1900"),
        metar("2021-01-01 00:00", "00000KT 0250"),
        metar("2021-01-01 01:00", "00000KT 0500"),
        metar("2021-01-01 03:00", "00000KT 0250"),
        metar("2021-01-01 06:00", "00000KT 0300"),
    ]
    archive, counts = component("archive").read_winter(csv_file(tmp_path, rows), 2020)
    pairs = list(component("features").pair_exact(archive))
    assert [(p["at"].hour, p["target_at"].hour, p["label"], p["onset_eligible"]) for p in pairs] == [
        (23, 1, False, False), (1, 3, True, False),
    ]
    assert pairs[0]["target_at"].day == 1
    assert counts["raw"] - len(pairs) == 3


def test_observed_only(tmp_path):
    sequence = [
        metar("2020-12-01 00:00", "COR VRB03KT 0000 R28/1500 12/10 NOSIG"),
        metar("2020-12-01 01:00", "09004G20KT 050V120 0250 R28/1000 13/09"),
        metar("2020-12-01 02:00", "00000KT 0350 R28/2000 13/11"),
        metar("2020-12-01 03:00", "00000KT 9999 R28/0300 16/09 TREND TEMPO 0100 01/00"),
        metar("2020-12-01 05:00", "00000KT 0350"),
    ]
    parse = component("archive").read_winter
    issue = datetime(2020, 12, 1, 3, tzinfo=timezone.utc)
    earlier, counts = parse(csv_file(tmp_path, sequence), 2020)
    sequence[3] = sequence[3].replace("TREND TEMPO 0100 01/00", "BECMG 9999 22/00")
    sequence[4] = sequence[4].replace("0350", "9999")
    mutated, _ = parse(csv_file(tmp_path, sequence), 2020)
    features = component("features").features_at
    assert counts["corrections_as_issued_unverified"] == 1
    assert [r.visibility for r in earlier.values()] == [0, 250, 350, 10000, 350]
    assert earlier[issue - timedelta(hours=3)].low_censored and earlier[issue].high_censored
    assert earlier[issue - timedelta(hours=2)].wind == 4
    assert features(earlier, issue)[:7] == (10000, 9650, 10000, 0, 1, 7, 0)
    assert features(earlier, issue) == features(mutated, issue)


def test_quarantines_conflicts_and_counts_rejections(tmp_path):
    kept = metar("2020-12-01 01:00", "00000KT 0500")
    rows = [
        kept, kept, metar("2020-12-01 02:00", "00000KT 0300"),
        metar("2020-12-01 02:00", "COR 00000KT 0500"),
        metar("2020-12-01 03:12", "00000KT 0300"),
        metar("2020-12-01 04:00", "00000KT //// TEMPO 0300"),
        metar("2020-12-01 05:00", "00000KT 0300", station="VABB"),
        "VIDP,2020-12-01 06:00",
    ]
    archive, counts = component("archive").read_winter(csv_file(tmp_path, rows), 2020)
    assert [at.hour for at in archive] == [1]
    assert counts["identical_duplicates"] == 1
    assert counts["conflicting_hours"] == 1
    assert counts["conflicting_reports"] == 2
    assert counts["off_hour"] == 1
    assert counts["unsupported_report"] == 1
    assert counts["invalid_row"] == 2


def test_rejects_final_winter_before_opening_input(tmp_path):
    with pytest.raises(ValueError, match="sealed"):
        component("archive").read_winter(tmp_path / "missing.csv", 2025)


def test_rejects_non_csv_response(tmp_path):
    path = tmp_path / "error.csv"
    path.write_text("<html>Rate limited</html>", encoding="utf8")
    with pytest.raises(ValueError, match="CSV header"):
        component("archive").read_winter(path, 2020)


def test_reference_alignment():
    evaluate = component("evaluate")
    at = datetime(2024, 12, 1, tzinfo=timezone.utc)
    rows = [
        {"at": at, "target_at": at + timedelta(hours=2), "label": True,
         "onset_eligible": True, "persistence": False},
        {"at": at + timedelta(hours=1), "target_at": at + timedelta(hours=3), "label": False,
         "onset_eligible": True, "persistence": True},
    ]
    forecasts = [
        evaluate.Forecast(rows[1]["at"], 0.7, 1),
        evaluate.Forecast(rows[0]["at"], None, -1),
    ]
    aligned = evaluate.align_forecasts(rows, {"candidate": forecasts})
    assert [row["forecast"]["candidate"]["alert"] for row in aligned] == [-1, 1]
    assert [row["hard_persistence"] for row in aligned] == [False, True]
    for bad in (forecasts[:1], [forecasts[0], forecasts[0]],
                [forecasts[0], evaluate.Forecast(at + timedelta(hours=3), 0.5, 0)]):
        with pytest.raises(ValueError, match="timestamps"):
            evaluate.align_forecasts(rows, {"candidate": bad})


def test_embargo_covers_feature_and_label_windows():
    embargo = component("evaluate").embargo_hours
    at = datetime(2024, 12, 1, tzinfo=timezone.utc)
    earlier = [{"at": at, "target_at": at + timedelta(hours=2)}]
    assert embargo(earlier, [{"at": at + timedelta(hours=29)}]) == 24
    with pytest.raises(ValueError, match="24-hour embargo"):
        embargo(earlier, [{"at": at + timedelta(hours=28)}])


def test_cli_refuses_missing_evidence_without_writing_ledger(tmp_path):
    out = tmp_path / "audit"
    result = subprocess.run([sys.executable, "-m", "whiteout", "audit",
                             "--phase-one", str(tmp_path / "missing.json"), "--output", str(out)],
                            capture_output=True, text=True)
    assert result.returncode == 1
    assert "missing.json" in result.stderr
    assert not out.exists()
