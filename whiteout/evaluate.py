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


FIT_SEED = 20261218


@dataclass(frozen=True)
class FittedLogistic:
    plain: bool
    medians: np.ndarray
    scaler: StandardScaler
    estimator: LogisticRegression
    calibrator: CalibratedClassifierCV
    range_indices: tuple[int, ...]
    lower: np.ndarray
    upper: np.ndarray

    def predict(self, rows):
        raw = tabular(rows, self.plain)
        present = np.isfinite(raw[:, 0])
        probabilities = np.full(len(raw), np.nan)
        in_range = present.copy()
        if np.any(present):
            filled = np.where(np.isnan(raw[present]), self.medians, raw[present])
            predicted = self.calibrator.predict_proba(self.scaler.transform(filled))[:, 1]
            if not np.all(np.isfinite(predicted) & (predicted >= 0) & (predicted <= 1)):
                raise ValueError("Invalid candidate scores")
            probabilities[present] = predicted
            selected = filled[:, self.range_indices]
            in_range[present] = ((selected >= self.lower) & (selected <= self.upper)).all(axis=1)
        return probabilities, in_range


def fit_logistic(fit, cal, plain=False):
    x = tabular(fit, plain)
    have = np.isfinite(x[:, 0])
    require_classes(target(fit)[have])
    observed = x[have]
    # The two optional meteorological predictors use only fit-period medians.
    medians = np.nanmedian(observed, axis=0)
    if not np.all(np.isfinite(medians)):
        raise ValueError("Undefined training medians")
    fit_x = np.where(np.isnan(observed), medians, observed)
    scaler = StandardScaler().fit(fit_x)
    model = LogisticRegression(C=1, max_iter=1000, random_state=FIT_SEED)
    model.fit(scaler.transform(fit_x), target(fit)[have])
    calibration_x = tabular(cal, plain)
    usable = np.isfinite(calibration_x[:, 0])
    require_classes(target(cal)[usable])
    prepared = np.where(np.isnan(calibration_x[usable]), medians, calibration_x[usable])
    scaled = scaler.transform(prepared)
    calibrator = CalibratedClassifierCV(FrozenEstimator(model), method="sigmoid")
    calibrator.fit(scaled, target(cal)[usable])
    p = calibrator.predict_proba(scaled)[:, 1]
    if not np.all(np.isfinite(p)) or np.ptp(p) <= 1e-12:
        raise ValueError("Calibration is non-finite or constant")
    indices = (0,) if plain else tuple(RANGE_FEATURES)
    selected = observed[:, indices]
    return FittedLogistic(plain, medians, scaler, model, calibrator, indices,
                          np.nanmin(selected, axis=0), np.nanmax(selected, axis=0))


def candidate(fit, cal, plain=False):
    return fit_logistic(fit, cal, plain).predict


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
