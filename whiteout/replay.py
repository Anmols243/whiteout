"""Build private static replay assets from the frozen development inputs."""

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from .archive import DEVELOPMENT_YEARS, read_winter, winter_range
from .export import SCORER, _browser_scores, json_bytes, sha256
from .features import HORIZON, HOUR, IST_OFFSET, features_at, pair_exact

ROOT = SCORER.parents[1]
HERO = datetime(2024, 12, 28, 18, tzinfo=timezone.utc)


def verified(path, expected, *, source=False):
    data = path.read_bytes()
    if sha256(data.replace(b"\r\n", b"\n") if source else data) != expected:
        raise ValueError(f"{path} differs from the Phase 3 freeze")
    return data


def utc(at):
    return at.strftime("%Y-%m-%dT%H:%M:%SZ")


def local_date(at):
    return (at + IST_OFFSET).date().isoformat()


def selections(rows, scores, hero):
    """Rank eligible tuning examples offline. Never publish scores or labels."""
    days = {}
    misses, abstentions = [], []
    for row, score in zip(rows, scores, strict=True):
        at = row["at"]
        day = local_date(at)
        if day != local_date(hero):
            # Prefer the latest issue (23:30 IST on a complete day).
            days[day] = max(at, days.get(day, at))
        if score["alert"] == -1:
            abstentions.append(at)
        elif score["alert"] == 0 and row["label"]:
            misses.append((score["probability"], at))
    by_date = {}
    for _, at in sorted(misses):
        by_date.setdefault(local_date(at), utc(at))
    random_day = min(days, key=lambda day: sha256(f"20261218/{day}".encode()), default=None)
    return {
        "hero": utc(hero), "random": utc(days[random_day]) if random_day else None,
        "misses": list(by_date.values())[:3],
        "abstention": utc(min(abstentions)) if abstentions else None,
    }


def reading(at, item):
    return {
        "issue": utc(at), "metres": item.visibility if item else None,
        "low": item.low_censored if item else False, "high": item.high_censored if item else False,
    }


def write_issue(output, observations, at):
    history = {at - h * HOUR: observations.get(at - h * HOUR) for h in range(8, -1, -1)}
    present = {time: item for time, item in history.items() if item is not None}
    payload = json_bytes({
        "issue": utc(at), "features": features_at(present, at),
        "history": [reading(time, item) for time, item in history.items()],
    })
    name = at.strftime("%Y%m%d%H.json")
    (output / "issues" / name).write_bytes(payload)

    target = at + HORIZON
    actual = observations.get(target) if at in present else None
    (output / "truth" / name).write_bytes(json_bytes(reading(target, actual)))
    return {
        "issue": utc(at), "date": local_date(at), "hour": (at + IST_OFFSET).hour,
        "missing": at not in present, "digest": sha256(payload),
    }


def build():
    local = ROOT / "local"
    frozen = local / "models/whiteout-v1"
    record = json.loads((frozen / "freeze.json").read_bytes())
    model = verified(frozen / "model.json", record["model_file_sha256"])
    bundle = json.loads(model)
    if bundle["model_id"] != record["model_id"]:
        raise ValueError("Model ID differs from freeze")
    for name in ("web/model.js", "whiteout/archive.py", "whiteout/features.py", "whiteout/export.py"):
        verified(ROOT / name, record["source_sha256"][name], source=True)

    winters = {}
    for year in DEVELOPMENT_YEARS:
        path = local / "audit/remeasured" / f"vidp-{year}.csv"
        expected = record["snapshot_sha256"][str(year)]
        verified(path, expected)
        winters[year], _ = read_winter(path, year)
        verified(path, expected)

    tuning = list(pair_exact(winters[2024]))
    scores = _browser_scores(bundle, tuning)["scores"]
    manifest = selections(tuning, scores, HERO)
    output = local / "replay"
    shutil.copytree(ROOT / "web", output, dirs_exist_ok=True)
    (output / "model.json").write_bytes(model)
    for name in ("issues", "truth"):
        (output / name).mkdir(exist_ok=True)
    issues = []
    for year, observations in winters.items():
        at, end = winter_range(year)
        while at < end:
            issues.append(write_issue(output, observations, at))
            at += HOUR
    manifest.update(issues=issues, modelId=record["model_id"], modelHash=sha256(model))
    (output / "manifest.json").write_bytes(json_bytes(manifest))
    print(f"Built {len(issues)} hourly slots in {output}")


if __name__ == "__main__":
    build()
