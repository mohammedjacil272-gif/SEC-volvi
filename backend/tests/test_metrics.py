"""Unit tests for FR-4 interval-union metrics calculator and Asia/Riyadh formatting."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.core.time_utils import format_riyadh
from app.metrics.calculator import TimeInterval, compute_interval_metrics


def test_section7_worked_example() -> None:
    """
    Section 7 worked example:
    - 11 d 0 h active
    - 12 d 0 h idle
    - 23 d 0 h lifecycle
    """
    t0 = datetime(2026, 1, 1, 0, 0, tzinfo=timezone.utc)
    intervals = [
        TimeInterval(t0, t0 + timedelta(days=5)),                    # 5 d active
        TimeInterval(t0 + timedelta(days=12), t0 + timedelta(days=18)),  # 7 d idle gap, 6 d active
        TimeInterval(t0 + timedelta(days=23), t0 + timedelta(days=23)),  # 0-length ignored
    ]
    # Add 5 d idle gap before a 0-day? No: 5 d active + 7 d idle + 6 d active + 5 d idle?
    # Let's model 3 active blocks totaling 11 d with 2 idle gaps totaling 12 d:
    intervals = [
        TimeInterval(t0, t0 + timedelta(days=4)),                         # 4 d active
        TimeInterval(t0 + timedelta(days=10), t0 + timedelta(days=14)),   # 6 d idle, 4 d active
        TimeInterval(t0 + timedelta(days=20), t0 + timedelta(days=23)),   # 6 d idle, 3 d active
    ]
    metrics = compute_interval_metrics(intervals, standard_days_total=10)

    assert metrics.active_formatted == "11 d 0 h"
    assert metrics.idle_formatted == "12 d 0 h"
    assert metrics.lifecycle_formatted == "23 d 0 h"
    assert metrics.lifecycle_duration == metrics.active_duration + metrics.idle_duration
    assert metrics.variance_hours == 24.0


def test_parallel_example_interval_union() -> None:
    """
    Parallel example:
    - Stage A: days 0..8 (8 d)
    - Stage B (parallel): days 3..10 (7 d) -> union is 10 d active, 15 d effort
    - Idle gap: days 10..12 (2 d)
    - Stage C: days 12..12? Wait: if total active is 10 d and idle gap is 2 d:
      Stage A: days 0..5 (5 d)
      Stage B (parallel): days 2..7 (5 d) -> union [0, 7] = 7 d active, effort = 10 d
      Idle gap: days 7..9 (2 d)
      Stage C: days 9..12 (3 d) + Stage D parallel days 10..12 (2 d) -> union [9, 12] = 3 d active, effort = 5 d
      Total: 10 d active, 15 d effort, 2 d idle gap, 12 d lifecycle!
    """
    t0 = datetime(2026, 2, 1, 0, 0, tzinfo=timezone.utc)
    intervals = [
        TimeInterval(t0, t0 + timedelta(days=5)),
        TimeInterval(t0 + timedelta(days=2), t0 + timedelta(days=7)),
        TimeInterval(t0 + timedelta(days=9), t0 + timedelta(days=12)),
        TimeInterval(t0 + timedelta(days=10), t0 + timedelta(days=12)),
    ]
    metrics = compute_interval_metrics(intervals, standard_days_total=10)

    assert metrics.active_formatted == "10 d 0 h"
    assert metrics.effort_formatted == "15 d 0 h"
    assert metrics.idle_formatted == "2 d 0 h"
    assert metrics.lifecycle_formatted == "12 d 0 h"


def test_asia_riyadh_formatting() -> None:
    utc_dt = datetime(2026, 3, 10, 9, 30, tzinfo=timezone.utc)
    assert format_riyadh(utc_dt) == "2026-03-10 12:30 (AST)"
    assert format_riyadh(None) is None
