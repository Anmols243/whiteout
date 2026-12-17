"""Align the registered development references on one UTC scoring population."""

from dataclasses import dataclass
from datetime import datetime

import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.frozen import FrozenEstimator
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from .features import HORIZON, HOUR, LOOKBACK

DEVELOPMENT_FOLDS = (((2020,), 2021, 2022, 2023), ((2020, 2021), 2022, 2023, 2024))
RANGE_FEATURES = [0, 1, 2, 5, 6]


@dataclass(frozen=True)
class Forecast:
    at: datetime
    probability: float | None
    alert: int  # -1 = abstain, 0 = cleared non-alert, 1 = cleared alert


def embargo_hours(earlier, later):
    last_label = max(row["target_at"] for row in earlier)
    first_input = min(row["at"] for row in later) - LOOKBACK
    gap = (first_input - last_label) / HOUR
    if gap < 24:
        raise ValueError("Split violates the 24-hour embargo")
    return gap


def align_forecasts(rows, forecast_sets):
    issues = {row["at"] for row in rows}
    if len(issues) != len(rows) or any(row["target_at"] != row["at"] + HORIZON for row in rows):
        raise ValueError("Duplicate issues or invalid target timestamps")
    indexed = {}
    for name, forecasts in forecast_sets.items():
        by_time = {forecast.at: forecast for forecast in forecasts}
        if len(by_time) != len(forecasts) or by_time.keys() != issues:
            raise ValueError(f"Forecast timestamps do not match scoring population for {name}")
        indexed[name] = by_time
    return [
        {
            "issue_utc": row["at"].isoformat(), "target_utc": row["target_at"].isoformat(),
            "positive": row["label"], "onset_eligible": row["onset_eligible"],
            "hard_persistence": row["persistence"],
            "forecast": {
                name: {"probability": index[row["at"]].probability, "alert": index[row["at"]].alert}
                for name, index in indexed.items()
            },
        }
        for row in sorted(rows, key=lambda row: row["at"])
    ]


# The registered Phase 1 scoring and calibration recipes.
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
        indices = [0] if plain else RANGE_FEATURES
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
