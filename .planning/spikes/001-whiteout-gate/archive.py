"""Strict observed-field IEM parser and exact two-hour pairing for the spike."""

import csv
import hashlib
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOUR = timedelta(hours=1)
HEADER = re.compile(r"(?:METAR |SPECI )?VIDP (?P<daytime>\d{6})Z (?:(?:AUTO|COR) )*"
                    r"(?:\d{3}|VRB|///)(?P<wind>\d{2,3}|//)(?:G\d{2,3})?KT "
                    r"(?:\d{3}V\d{3} )?(?P<vis>\d{4}(?= |$)|CAVOK(?= |$))")
TEMP = re.compile(r"\b(M?\d{2})/(M?\d{2})(?= |$)")
FORECAST = re.compile(r"\b(?:TREND|TEMPO|BECMG|NOSIG|RMK)\b")


@dataclass(frozen=True)
class Observation:
    visibility: int
    low_censored: bool
    high_censored: bool
    spread: int | None
    wind: int | None


def read_winter(path, year):
    if year not in range(2020, 2025):
        raise ValueError("Outside registered development years. Final winter sealed.")
    start = datetime(year, 12, 1, tzinfo=timezone.utc)
    end = datetime(year + 1, 2, 1, tzinfo=timezone.utc)
    counts = Counter()
    grouped = defaultdict(set)
    with Path(path).open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != ["station", "valid", "metar"]:
            raise ValueError("Unexpected IEM CSV header")
        for row in reader:
            counts["raw"] += 1
            if None in row or row["station"] != "VIDP" or not row["valid"] or not row["metar"]:
                counts["invalid_row"] += 1
                continue
            try:
                at = datetime.strptime(row["valid"], "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)
            except ValueError:
                counts["invalid_time"] += 1
                continue
            if not start <= at < end:
                counts["out_of_range"] += 1
                continue
            if at.minute:
                counts["off_hour"] += 1
                continue
            raw = row["metar"].strip(" =")
            observed = FORECAST.split(raw, maxsplit=1)[0].strip()
            match = HEADER.match(observed)
            if not match or match["daytime"] != at.strftime("%d%H%M"):
                counts["unsupported_report"] += 1
                continue
            code = match["vis"]
            high = code in {"9999", "CAVOK"}
            temp = TEMP.search(observed)
            spread = None
            if temp:
                air, dew = [int(s.replace("M", "-")) for s in temp.groups()]
                spread = air - dew
            wind = None if match["wind"] == "//" else int(match["wind"])
            if "COR" in observed.split():
                counts["corrections_as_issued_unverified"] += 1
            item = Observation(10000 if high else int(code), code == "0000", high, spread, wind)
            if (raw, item) in grouped[at]:
                counts["identical_duplicates"] += 1
            grouped[at].add((raw, item))
    counts["conflicting_hours"] = sum(len(items) != 1 for items in grouped.values())
    return {at: next(iter(items))[1] for at, items in grouped.items() if len(items) == 1}, counts


def pairs(rows):
    for at, now in sorted(rows.items()):
        target = rows.get(at + 2 * HOUR)
        if target is None:
            continue
        middle = rows.get(at + HOUR)
        hist = [rows.get(at - i * HOUR) for i in (1, 2, 3)]
        ist_hour = (at + timedelta(hours=5, minutes=30)).hour
        angle = 2 * math.pi * ist_hour / 24
        yield {
            "at": at, "label": target.visibility < 500,
            "onset_eligible": middle is not None and middle.visibility >= 500,
            "persistence": now.visibility < 500, "hour": ist_hour,
            "current": now.visibility,
            "features": None if None in hist else (
                now.visibility, now.visibility - hist[0].visibility,
                now.visibility - hist[2].visibility, int(now.low_censored), int(now.high_censored),
                now.spread, now.wind, math.sin(angle), math.cos(angle),
            ),
        }


def audit(rows, diagnostics):
    observations = list(pairs(rows))
    positive = sum(row["label"] for row in observations)
    return {
        **diagnostics, "valid_hours": len(rows), "eligible": len(observations),
        "missing_target": len(rows) - len(observations),
        "positive": positive, "negative": len(observations) - positive,
        "evaluable_onsets": sum(row["label"] and row["onset_eligible"] for row in observations),
        "with_history": sum(row["features"] is not None for row in observations),
    }


if __name__ == "__main__":
    import json
    import sys

    for year in map(int, sys.argv[1:]):
        source = Path(f"local/raw/vidp-{year}.csv")
        rows, diagnostics = read_winter(source, year)
        print(json.dumps({"year": year, "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                          **audit(rows, diagnostics)}))
