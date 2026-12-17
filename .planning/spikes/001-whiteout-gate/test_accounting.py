from datetime import datetime, timedelta, timezone

import numpy as np

from probe import audit_alerts


def test_audit_pairs_coverage_and_breaks_false_alert_runs_at_gaps():
    start = datetime(2024, 12, 1, tzinfo=timezone.utc)
    times = [start + timedelta(hours=i) for i in (0, 1, 3, 4, 24)]
    result = audit_alerts(
        times, np.array([False, False, False, True, True]),
        np.array([True, False, False, True, True]),
        np.array([0.9, 0.8, 0.6, 0.4, np.nan]), np.array([1, 1, 1, 0, -1]),
    )
    assert result["false_alert_runs"] == 2
    assert result["false_alert_hours_per_observed_utc_day"] == 1.5
    assert result["paired_scored"] == {
        "n": 4, "positives": 1, "candidate_tp": 0, "candidate_fp": 3,
        "persistence_tp": 1, "persistence_fp": 1,
    }
    assert result["issue_visibility"]["already_low"]["positive_abstentions"] == 1
