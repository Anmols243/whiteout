import numpy as np

from probe import choose_cutoff, decide, partitions, statistics


def test_probe_contract_keeps_final_winter_sealed():
    assert partitions() == (
        ((2020,), 2021, 2022, 2023),
        ((2020, 2021), 2022, 2023, 2024),
    )


def test_cutoff_tie_uses_highest_cutoff_inside_budget():
    # The first positive is caught until cutoff 789. The negative never needs to be alerted.
    cutoff, support = choose_cutoff(
        np.array([0.8] * 30 + [0.4] * 30), np.array([True] * 30 + [False] * 30),
        np.full(60, True), budget=0,
    )
    assert cutoff == 789
    assert support.tolist() == [0, 0, 60]


def test_no_alert_wins_when_no_supported_bin():
    assert choose_cutoff(np.array([0.9]), np.array([True]), np.array([True]), 0)[0] is None


def test_withheld_positive_stays_in_denominator():
    result = statistics(
        y=np.array([True, True, False]), persistence=np.array([False, True, False]),
        eligible_onset=np.array([True, True, True]), p=np.array([0.8, np.nan, 0.8]),
        reference=np.array([0.2, 0.7, 0.2]), issued=np.array([1, -1, 1]),
    )
    assert result["recall"] == 0.5
    assert result["onset_recall"] == 0.5
    assert result["onset_precision"] == 0.5
    assert result["positive_abstentions"] == 1
    assert result["fp"] == 1
    assert result["scored"] == 2


def test_gate_outcomes_preserve_false_alarm_overrun_and_missing_intervals():
    folds = [{"fp": 10, "persistence_fp": 10, "pre_coverage": 0.96}] * 2
    strong = {"recall_gain": [0.1, 0.3], "brier_skill": [0.1, 0.3]}
    weak = {"recall_gain": [-0.3, -0.1], "brier_skill": [-0.3, -0.1]}
    assert decide(folds, strong, ready=True) == "GO"
    assert decide(folds, weak, ready=True) == "NO-GO"
    assert decide(folds, strong, ready=False) == "NO-GO"
    assert decide(folds, {"recall_gain": None, "brier_skill": None}, ready=True) == "AMBIGUOUS"
    overrun = [folds[0], {**folds[1], "fp": 11}]
    assert decide(overrun, strong, ready=True) == "AMBIGUOUS"
