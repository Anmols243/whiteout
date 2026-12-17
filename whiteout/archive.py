"""Read observed fields from the registered IEM VIDP development snapshots."""

import csv
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

DEVELOPMENT_YEARS = range(2020, 2025)
HEADER = re.compile(
    r"(?:METAR |SPECI )?VIDP (?P<daytime>\d{6})Z (?:(?:AUTO|COR) )*"
    r"(?:\d{3}|VRB|///)(?P<wind>\d{2,3}|//)(?:G\d{2,3})?KT "
    r"(?:\d{3}V\d{3} )?(?P<vis>\d{4}|CAVOK)(?= |$)"
)
TEMPERATURE = re.compile(r"\b(M?\d{2})/(M?\d{2})(?= |$)")
FORECAST = re.compile(r"\b(?:TREND|TEMPO|BECMG|NOSIG|RMK)\b")


@dataclass(frozen=True)
class Observation:
    visibility: int
    low_censored: bool
    high_censored: bool
    wind: int | None
    temperature: int | None
    dew_point: int | None
    corrected: bool

    @property
    def spread(self):
        if self.temperature is None or self.dew_point is None:
            return None
        return self.temperature - self.dew_point


def winter_range(start_year):
    if start_year not in DEVELOPMENT_YEARS:
        raise ValueError("Outside the registered development range. Final winter sealed.")
    return (
        datetime(start_year, 12, 1, tzinfo=timezone.utc),
        datetime(start_year + 1, 2, 1, tzinfo=timezone.utc),
    )


def _observed_fields(raw, at):
    observed = FORECAST.split(raw, maxsplit=1)[0].strip()
    match = HEADER.match(observed)
    if not match or match["daytime"] != at.strftime("%d%H%M"):
        return None
    code = match["vis"]
    high = code in {"9999", "CAVOK"}
    temp = TEMPERATURE.search(observed)
    air, dew = (int(part.replace("M", "-")) for part in temp.groups()) if temp else (None, None)
    return Observation(
        visibility=10000 if high else int(code),
        low_censored=code == "0000",
        high_censored=high,
        wind=None if match["wind"] == "//" else int(match["wind"]),
        temperature=air,
        dew_point=dew,
        corrected="COR" in observed.split(),
    )


def read_winter(path, start_year):
    start, end = winter_range(start_year)
    counts = Counter()
    by_hour = defaultdict(dict)
    with Path(path).open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source, strict=True)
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
            item = _observed_fields(raw, at)
            if item is None:
                counts["unsupported_report"] += 1
                continue
            if item.corrected:
                counts["corrections_as_issued_unverified"] += 1
            if raw in by_hour[at]:
                counts["identical_duplicates"] += 1
            by_hour[at][raw] = item
    counts["conflicting_hours"] = sum(len(items) > 1 for items in by_hour.values())
    counts["conflicting_reports"] = sum(len(items) for items in by_hour.values() if len(items) > 1)
    return {at: next(iter(items.values())) for at, items in sorted(by_hour.items()) if len(items) == 1}, counts
