"""Registered Phase 1 development experiment. No final-winter data path."""

import argparse
import hashlib
import json
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.frozen import FrozenEstimator
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from archive import audit, pairs, read_winter

HERE = Path(__file__).resolve().parent
GATE = Path("docs/planning/EVALUATION_GATE.md")
GATE_COMMIT = "3e70ca59963430934ba46fb976044a99164ae429"
MIN_BOUNDS = [0, 1, 2, 5, 6]


def partitions():
    return (((2020,), 2021, 2022, 2023), ((2020, 2021), 2022, 2023, 2024))


def permille(p):
    return np.where(np.isfinite(p), np.floor(1000 * p + 0.5), -1).astype(int)


def bins_for(q):
    return np.digitize(q, [100, 300])


def actions(q, in_range, support, cutoff):
    valid = (q >= 0) & in_range & (support[bins_for(q)] >= 30)
    if cutoff is None:
        return np.where(valid, 0, -1)
    valid &= np.abs(q - cutoff) > 10
    return np.where(valid, (q >= cutoff).astype(int), -1)


def choose_cutoff(p, y, in_range, budget):
    q = permille(p)
    support = np.bincount(bins_for(q[q >= 0]), minlength=3)
    permitted = (q >= 0) & in_range & (support[bins_for(q)] >= 30)
    # For a positive alert outside the uncertainty band, q >= cutoff + 11.
    positive = np.bincount(q[permitted & y], minlength=1001)
    negative = np.bincount(q[permitted & ~y], minlength=1001)
    tp = np.r_[np.cumsum(positive[::-1])[::-1], np.zeros(11, dtype=int)][11:]
    fp = np.r_[np.cumsum(negative[::-1])[::-1], np.zeros(11, dtype=int)][11:]
    choices = np.flatnonzero(fp <= budget)
    cutoff = max(choices, key=lambda x: (int(tp[x]), -int(fp[x]), int(x)))
    return (int(cutoff) if tp[cutoff] else None), support


def divide(n, d):
    return n / d if d else None


def statistics(y, persistence, eligible_onset, p, reference, issued):
    yes, no, withheld = issued == 1, issued == 0, issued < 0
    scored = np.isfinite(p)
    loss = np.square(p[scored] - y[scored]).sum()
    ref_loss = np.square(reference[scored] - y[scored]).sum()
    brier = divide(loss, int(scored.sum()))
    ref_brier = divide(ref_loss, int(scored.sum()))
    return {
        "tp": int((yes & y).sum()), "fp": int((yes & ~y).sum()),
        "tn": int((no & ~y).sum()), "fn": int((no & y).sum()),
        "positives": int(y.sum()), "persistence_fp": int((persistence & ~y).sum()),
        "persistence_tp": int((persistence & y).sum()),
        "positive_abstentions": int((withheld & y).sum()),
        "negative_abstentions": int((withheld & ~y).sum()),
        "recall": divide(int((yes & y).sum()), int(y.sum())),
        "precision": divide(int((yes & y).sum()), int(yes.sum())),
        "onset_hits": int((yes & y & eligible_onset).sum()),
        "onset_events": int((y & eligible_onset).sum()),
        "onset_recall": divide(int((yes & y & eligible_onset).sum()), int((y & eligible_onset).sum())),
        "onset_precision": divide(int((yes & y & eligible_onset).sum()), int((yes & eligible_onset).sum())),
        "brier": brier, "reference_brier": ref_brier,
        "brier_skill": 1 - loss / ref_loss if ref_loss else None,
        "scored": int(scored.sum()), "pre_coverage": float(scored.mean()),
        "pre_veto_coverage": float((~withheld).mean()),
    }


def audit_alerts(times, y, baseline, p, issued):
    scored, yes = np.isfinite(p), issued == 1
    false_times = [at for at, fp in zip(times, yes & ~y) if fp]
    return {
        "false_alert_runs": sum(i == 0 or at - false_times[i - 1] != timedelta(hours=1)
                                for i, at in enumerate(false_times)),
        "false_alert_hours_per_observed_utc_day": divide(len(false_times), len({at.date() for at in times})),
        "paired_scored": {
            "n": int(scored.sum()), "positives": int((scored & y).sum()),
            "candidate_tp": int((scored & yes & y).sum()), "candidate_fp": int((scored & yes & ~y).sum()),
            "persistence_tp": int((scored & baseline & y).sum()),
            "persistence_fp": int((scored & baseline & ~y).sum()),
        },
        "issue_visibility": {
            name: {"positives": int((subset & y).sum()), "hits": int((subset & yes & y).sum()),
                   "positive_abstentions": int((subset & (issued < 0) & y).sum())}
            for name, subset in (("already_low", baseline), ("at_least_500m", ~baseline))
        },
    }


def decide(folds, intervals, ready):
    recall, skill = intervals["recall_gain"], intervals["brier_skill"]
    if not ready or (recall and skill and recall[1] < 0 and skill[1] < 0):
        return "NO-GO"
    if (all(fold["fp"] <= fold["persistence_fp"] and fold["pre_coverage"] >= 0.95 for fold in folds)
            and recall and skill and recall[0] > 0 and skill[0] > 0):
        return "GO"
    return "AMBIGUOUS"


def tabular(rows, plain):
    if plain:
        return np.array([[row["current"]] for row in rows], dtype=float)
    return np.array([row["features"] if row["features"] is not None else [np.nan] * 9
                     for row in rows], dtype=float)


def target(rows):
    return np.array([r["label"] for r in rows], dtype=bool)


def require_classes(y):
    if min(int(y.sum()), int((~y).sum())) < 20:
        raise ValueError("Partition has fewer than 20 usable examples in a class")


def candidate(fit, cal, plain=False):
    x = tabular(fit, plain)
    have = np.ones(len(x), dtype=bool) if plain else np.isfinite(x[:, 0])
    require_classes(target(fit)[have])
    fit_x = x[have].copy()
    # Train-derived medians for the two optional meteorological inputs only.
    medians = np.nanmedian(fit_x, axis=0)
    if not np.all(np.isfinite(medians)):
        raise ValueError("Undefined training medians")
    fit_x = np.where(np.isnan(fit_x), medians, fit_x)
    scale = StandardScaler().fit(fit_x)
    model = LogisticRegression(C=1, max_iter=1000).fit(scale.transform(fit_x), target(fit)[have])
    calibration_x = tabular(cal, plain)
    usable = np.isfinite(calibration_x[:, 0])
    require_classes(target(cal)[usable])
    valid = np.where(np.isnan(calibration_x[usable]), medians, calibration_x[usable])
    calibration = CalibratedClassifierCV(FrozenEstimator(model), method="sigmoid")
    calibration.fit(scale.transform(valid), target(cal)[usable])
    p = calibration.predict_proba(scale.transform(valid))[:, 1]
    if not np.all(np.isfinite(p)) or np.ptp(p) <= 1e-12:
        raise ValueError("Calibration is non-finite or constant")

    def predict(rows):
        raw = tabular(rows, plain)
        present = np.isfinite(raw[:, 0])
        probabilities = np.full(len(raw), np.nan)
        in_range = present.copy()
        if not np.any(present):
            return probabilities, in_range
        filled = np.where(np.isnan(raw[present]), medians, raw[present])
        probabilities[present] = calibration.predict_proba(scale.transform(filled))[:, 1]
        if not np.all(np.isfinite(probabilities[present]) & (probabilities[present] >= 0)
                      & (probabilities[present] <= 1)):
            raise ValueError("Invalid candidate scores")
        indices = [0] if plain else MIN_BOUNDS
        fit_raw = x[have][:, indices]
        low, high = np.nanmin(fit_raw, axis=0), np.nanmax(fit_raw, axis=0)
        in_range[present] = ((filled[:, indices] >= low) & (filled[:, indices] <= high)).all(axis=1)
        return probabilities, in_range

    return predict


def empirical(cal, key):
    labels = {}
    for row in cal:
        pair = labels.setdefault(key(row), [1, 2])
        pair[0] += int(row["label"])
        pair[1] += 1

    def predict(rows):
        scores = [labels.get(key(row), (1, 2)) for row in rows]
        return np.array([a / b for a, b in scores]), np.ones(len(rows), dtype=bool)

    return predict


def fold_evidence(fit, cal, tune, test):
    for window in (fit, cal, tune, test):
        require_classes(target(window))
    for earlier, later in zip((fit, cal, tune), (cal, tune, test)):
        # Conservative feature/label support including a three-hour lookback.
        if (later[0]["at"] - timedelta(hours=3)) - (earlier[-1]["at"] + timedelta(hours=2)) < timedelta(hours=24):
            raise ValueError("Split violates the 24-hour embargo")

    y = target(test)
    tune_y = target(tune)
    baseline = np.array([r["persistence"] for r in test], dtype=bool)
    budget = sum(row["persistence"] and not row["label"] for row in tune)
    onset = np.array([r["onset_eligible"] for r in test], dtype=bool)
    if int((y & onset).sum()) < 5:
        raise ValueError("Scoring partition has fewer than five onsets")
    calibrated_persistence = empirical(cal, lambda row: row["persistence"])
    reference, _ = calibrated_persistence(test)
    models = {
        "candidate": candidate(fit, cal),
        "calibrated_persistence": calibrated_persistence,
        "hour_climatology": empirical(cal, lambda row: row["hour"]),
        "persistence_plus_hour": empirical(cal, lambda row: (row["persistence"], row["hour"])),
        "plain_logistic": candidate(fit, cal, plain=True),
    }
    reports = {"hard_persistence": statistics(y, baseline, onset, baseline.astype(float),
                                                reference, baseline.astype(int))}
    blocks = None
    for name, predict in models.items():
        p_tune, valid_tune = predict(tune)
        cutoff, support = choose_cutoff(p_tune, tune_y, valid_tune, budget)
        p, valid = predict(test)
        issued = actions(permille(p), valid, support, cutoff)
        report = statistics(y, baseline, onset, p, reference, issued)
        reports[name] = {**report, **audit_alerts([row["at"] for row in test], y, baseline, p, issued), "cutoff_permille": cutoff, "tuning_budget": budget,
                         "tuning_fp": int(((actions(permille(p_tune), valid_tune, support, cutoff) == 1)
                                           & ~tune_y).sum()), "tuning_bin_support": support.tolist(),
                         "fp_budget_difference": report["fp"] - report["persistence_fp"]}
        if name == "candidate":
            yes, scored = issued == 1, np.isfinite(p)
            data = [
                (yes & y).astype(int) - (baseline & y).astype(int), y,
                np.where(scored, np.square(p - y), 0), np.where(scored, np.square(reference - y), 0),
                yes & y & onset, y & onset, yes & onset,
            ]
            report = reports[name]
            bin_numbers = bins_for(permille(p))
            report["reliability"] = []
            for number in range(3):
                member = scored & (bin_numbers == number)
                n = int(member.sum())
                events = member & y
                data.extend([events, member])
                report["reliability"].append({"n": n, "mean_p": divide(float(p[member].sum()), n),
                                               "observed_frequency": divide(int(events.sum()), n)})
            hours = np.array([row["hour"] for row in test])
            report["coverage_by_ist_hour"] = [
                {"hour": hour, "eligible": int((hours == hour).sum()),
                 "scored": int(((hours == hour) & scored).sum()),
                 "pre_veto_covered": int(((hours == hour) & (issued >= 0)).sum())}
                for hour in range(24)
            ]
            days = np.array([row["at"].date().isoformat() for row in test])
            matrix = np.stack(data, axis=1)
            blocks = np.stack([matrix[days == day].sum(axis=0) for day in np.unique(days)])
    return reports, blocks


def bootstrap(blocks):
    generator = np.random.Generator(np.random.PCG64(20261218))
    samples = [fold[generator.integers(len(fold), size=(2000, len(fold)))].sum(axis=1)
               for fold in blocks]

    def interval(v, numerator, denominator, invert=False):
        usable = v[:, denominator] != 0
        values = v[usable, numerator] / v[usable, denominator]
        if invert:
            values = 1 - values
        return {"defined_draws": int(len(values)),
                "ci95": np.percentile(values, [2.5, 97.5]).tolist() if len(values) >= 1900 else None}

    estimands = {"recall_gain": (0, 1), "brier_skill": (2, 3, True),
                 "onset_recall": (4, 5), "onset_precision": (4, 6),
                 **{f"bin_{i}": (7 + 2 * i, 8 + 2 * i) for i in range(3)}}
    return {
        name: {metric: interval(values, *columns) for metric, columns in estimands.items()}
        for name, values in [("pooled", sum(samples)), ("fold_1", samples[0]), ("fold_2", samples[1])]
    }


def probe(focused_hours):
    published = subprocess.check_output(["git", "show", f"{GATE_COMMIT}:{GATE.as_posix()}"])
    if published.replace(b"\r\n", b"\n") != GATE.read_bytes().replace(b"\r\n", b"\n"):
        raise ValueError("Working gate differs from the approved commit")
    archives, audits = {}, {}
    for year in range(2020, 2025):
        path = Path(f"local/raw/vidp-{year}.csv")
        rows, diagnostics = read_winter(path, year)
        archives[year] = list(pairs(rows))
        audits[year] = {**audit(rows, diagnostics), "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "snapshot_mtime_utc": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat()}
    cedar = json.loads(subprocess.check_output(["node", str(HERE / "cedar.cjs")]))
    cedar_passed = (
        cedar["integer"] == {"0": "allow", "1000": "allow", "-1": "deny", "1001": "deny"}
        and cedar["decimal"] == {"boundary": "allow", "below": "deny", "raw": "rejected"}
        and cedar["diagnostics"]["engineDecision"] == "allow"
        and cedar["diagnostics"]["errorCount"] > 0 and cedar["diagnostics"]["release"] == "withhold"
    )
    folds, blocks = [], []
    for training, calibration, tune, test in partitions():
        metrics, resampling = fold_evidence(
            [row for year in training for row in archives[year]], archives[calibration],
            archives[tune], archives[test],
        )
        folds.append({"fit": training, "calibration": calibration, "tune": tune, "test": test,
                      "metrics": metrics})
        blocks.append(resampling)
    intervals = bootstrap(blocks)
    primary = {key: value["ci95"] for key, value in intervals["pooled"].items()}
    return {
        "gate_commit": GATE_COMMIT, "development_archives": audits, "folds": folds, "intervals": intervals,
        "source_hashes": {name: hashlib.sha256((HERE / name).read_bytes()).hexdigest()
                          for name in ("archive.py", "probe.py", "cedar.cjs")},
        "cedar": cedar, "cedar_passed": cedar_passed, "focused_hours_estimate": focused_hours, "actual_release_coverage": None,
        # Approved 26-hour cut plan, less Phase 1's two hours.
        "outcome": decide([fold["metrics"]["candidate"] for fold in folds], primary,
                          ready=cedar_passed and focused_hours >= 24),
    }


if __name__ == "__main__":
    entry = argparse.ArgumentParser()
    entry.add_argument("--focused-hours", type=float, required=True)
    args = entry.parse_args()
    print(json.dumps(probe(args.focused_hours), indent=2, allow_nan=False))
