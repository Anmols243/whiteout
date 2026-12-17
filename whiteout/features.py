"""Issue-time features and separate exact-horizon truth."""

import math
from datetime import timedelta

HOUR = timedelta(hours=1)
LOOKBACK = 3 * HOUR
HORIZON = 2 * HOUR
THRESHOLD_M = 500
IST_OFFSET = timedelta(hours=5, minutes=30)


def features_at(history, issue_utc):
    now, one, two, three = [history.get(issue_utc - hours * HOUR) for hours in range(4)]
    if None in (now, one, two, three):
        return None
    angle = 2 * math.pi * (issue_utc + IST_OFFSET).hour / 24
    return (
        now.visibility, now.visibility - one.visibility, now.visibility - three.visibility,
        int(now.low_censored), int(now.high_censored), now.spread, now.wind,
        math.sin(angle), math.cos(angle),
    )


def pair_exact(observations):
    for at, current in sorted(observations.items()):
        target_at = at + HORIZON
        target = observations.get(target_at)
        if target is None:
            continue
        middle = observations.get(at + HOUR)
        yield {
            "at": at, "target_at": target_at, "label": target.visibility < THRESHOLD_M,
            "onset_eligible": middle is not None and middle.visibility >= THRESHOLD_M,
            "persistence": current.visibility < THRESHOLD_M,
            "hour": (at + IST_OFFSET).hour, "current": current.visibility,
            "features": features_at(observations, at),
        }
