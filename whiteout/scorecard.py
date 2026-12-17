"""Retrospective accounting from saved decisions only. No inference or fitting."""
from datetime import datetime

import numpy as np

from .evaluate import bins_for, permille, statistics
from .features import HOUR, IST_OFFSET


def intervals(times, y, base, onset, p, ref, shown):
    # Resample whole UTC issue days jointly across all methods and event labels.
    days = sorted({t.date() for t in times})
    index = np.array([days.index(t.date()) for t in times])
    draws = np.random.Generator(np.random.PCG64(20261218)).integers(len(days), size=(2000, len(days)))
    result = {}

    def total(values):
        sums = np.bincount(index, weights=values, minlength=len(days))
        return sums[draws].sum(axis=1)

    def interval(name, numerator, denominator=None):
        values = total(numerator)
        if denominator is not None:
            den = total(denominator)
            valid = den > 0
            values = values[valid] / den[valid]
        result[name] = {
            "defined_draws": len(values),
            "ci95": np.percentile(values, [2.5, 97.5]).tolist() if len(values) >= 1900 else None,
        }

    yes = shown == 1
    scored = np.isfinite(p)
    all_rows = np.ones(len(times))
    interval("recall", yes & y, y)
    interval("precision", yes & y, yes)
    interval("baseline_recall", base & y, y)
    interval("recall_difference", (yes.astype(int) - base.astype(int)) * y, y)
    interval("onset_recall", yes & onset & y, onset & y)
    interval("onset_precision", yes & onset & y, onset & yes)
    interval("score_coverage", scored, all_rows)
    interval("display_coverage", shown >= 0, all_rows)
    interval("false_hours", yes & ~y)
    interval("baseline_false_hours", base & ~y)
    loss = np.where(scored, (p - y)**2, 0)
    reference_loss = np.where(scored, (ref - y)**2, 0)
    interval("brier_skill", reference_loss - loss, reference_loss)
    interval("brier", loss, scored)
    interval("reference_brier", reference_loss, scored)
    bins = bins_for(permille(p))
    for i in range(3):
        selected = scored & (bins == i)
        interval(f"bin_{i}", selected & y, selected)
        interval(f"mean_{i}", np.where(selected, p, 0), selected)
    return result


def score(rows):
    times = [datetime.fromisoformat(r["issue"]) for r in rows]
    if not times or sorted(set(times)) != times:
        raise ValueError("Expected unique ordered issue times")
    y = np.array([r["label"] for r in rows], bool)
    base = np.array([r["current"] < 500 for r in rows], bool)
    onset = np.array([r["onset"] for r in rows], bool)
    shown = np.array([r["displayed"] for r in rows])
    ref = np.array([r["forecasts"]["calibrated_persistence"][0] for r in rows], float)

    def probabilities(name):
        return np.array([r["forecasts"][name][0] for r in rows], float)

    p = probabilities("candidate")
    valid = np.isfinite(p)
    releases = shown >= 0
    yes = shown == 1
    bins = bins_for(permille(p))
    hour = np.array([(t + IST_OFFSET).hour for t in times])
    details = []
    for i in range(3):
        mask = valid & (bins == i)
        details.append(dict(n=int(mask.sum()), events=int(y[mask].sum()),
                            mean=float(p[mask].mean()) if mask.any() else None,
                            observed=float(y[mask].mean()) if mask.any() else None))
    methods = {"hard_persistence": statistics(y, base, onset, base.astype(float), ref, base.astype(int))}
    for name in rows[0]["forecasts"]:
        issued = np.array([r["forecasts"][name][1] for r in rows])
        methods[name] = statistics(y, base, onset, probabilities(name), ref, issued)
    false_hours = {at for at, fp in zip(times, yes & ~y) if fp}
    days = len({t.date() for t in times})
    return {
        "eligible": len(rows), "released": int(releases.sum()), "days": days,
        "methods": methods, "displayed": statistics(y, base, onset, p, ref, shown),
        "onset_alerts": int((yes & onset).sum()),
        "false_runs": sum(t - HOUR not in false_hours for t in false_hours),
        "false_hours_per_day": len(false_hours) / days,
        "budget_difference": len(false_hours) - methods["hard_persistence"]["fp"],
        "hourly": [dict(hour=h, eligible=int((hour == h).sum()), scored=int((valid & (hour == h)).sum()),
                        released=int((releases & (hour == h)).sum())) for h in range(24)],
        "paired": dict(n=int(valid.sum()), positives=int((y & valid).sum()),
                       candidate_tp=int((yes & y & valid).sum()), candidate_fp=int((yes & ~y & valid).sum()),
                       persistence_tp=int((base & y & valid).sum()), persistence_fp=int((base & ~y & valid).sum())),
        "by_issue": {key: dict(positives=int((mask & y).sum()), hits=int((yes & mask & y).sum()),
                               withheld_positive=int((~releases & mask & y).sum()))
                     for key, mask in [("already_low", base), ("at_least_500", ~base)]},
        "bins": details, "intervals": intervals(times, y, base, onset, p, ref, shown),
    }


def recount(rows, report):
    """Independent scalar recount against the ledger, including withheld positives."""
    if len(rows) != report["eligible"]:
        raise ValueError("Wrong population")
    for name, method in [*report["methods"].items(), ("displayed", report["displayed"])]:
        counts = dict.fromkeys(("tp", "fp", "tn", "fn", "positive_abstentions", "negative_abstentions",
                                "onset_hits", "onset_events", "positives"), 0)
        for row in rows:
            low = row["label"]
            if name == "displayed":
                alert = row["displayed"]
            elif name == "hard_persistence":
                alert = int(row["current"] < 500)
            else:
                alert = row["forecasts"][name][1]
            if alert not in (-1, 0, 1):
                raise ValueError("Unknown action")
            counts[("fn", "tp", "positive_abstentions")[alert] if low else
                   ("tn", "fp", "negative_abstentions")[alert]] += 1
            counts["positives"] += int(low)
            counts["onset_events"] += int(row["onset"] and low)
            counts["onset_hits"] += int(row["onset"] and low and alert == 1)
        if any(method[k] != count for k, count in counts.items()):
            raise ValueError(f"Recount failed for {name}")
    if sum(r["displayed"] != -1 for r in rows) != report["released"]:
        raise ValueError("Release count differs")
