"""FR-4 24-hour calendar-time calculator with interval union for overlapping parallel stages."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable

from app.core.time_utils import ensure_utc, format_riyadh, utc_now_minute
from app.db.models import SchemeStage


@dataclass(frozen=True)
class TimeInterval:
    """Closed-open UTC time interval [start, end)."""

    start: datetime
    end: datetime

    @property
    def duration(self) -> timedelta:
        return self.end - self.start


@dataclass(frozen=True)
class AssignmentMetrics:
    """FR-4 metrics summary for a scheme assignment."""

    active_duration: timedelta
    idle_duration: timedelta
    lifecycle_duration: timedelta
    effort_duration: timedelta
    standard_days_total: int
    variance_hours: float
    active_formatted: str
    idle_formatted: str
    lifecycle_formatted: str
    effort_formatted: str
    first_started_at_riyadh: str | None
    last_ended_at_riyadh: str | None


def merge_intervals(intervals: Iterable[TimeInterval]) -> list[TimeInterval]:
    """Merge overlapping or adjacent intervals so parallel time is counted once."""
    sorted_intervals = sorted(
        (
            TimeInterval(ensure_utc(iv.start), ensure_utc(iv.end))
            for iv in intervals
            if iv.end > iv.start
        ),
        key=lambda iv: (iv.start, iv.end),
    )
    if not sorted_intervals:
        return []

    merged: list[TimeInterval] = [sorted_intervals[0]]
    for current in sorted_intervals[1:]:
        last = merged[-1]
        if current.start <= last.end:
            merged[-1] = TimeInterval(last.start, max(last.end, current.end))
        else:
            merged.append(current)
    return merged


def format_duration_dh(duration: timedelta) -> str:
    """Format a timedelta as '<days> d <hours> h' (e.g., '11 d 0 h')."""
    total_seconds = max(0, int(duration.total_seconds()))
    total_hours = total_seconds // 3600
    days, hours = divmod(total_hours, 24)
    return f"{days} d {hours} h"


def compute_interval_metrics(
    intervals: Iterable[TimeInterval],
    *,
    standard_days_total: int = 0,
) -> AssignmentMetrics:
    """Compute Active (interval union), Idle, Lifecycle (= Active + Idle), Effort, and Variance."""
    raw = [
        TimeInterval(ensure_utc(iv.start), ensure_utc(iv.end))
        for iv in intervals
        if iv.end > iv.start
    ]
    if not raw:
        zero = timedelta(0)
        return AssignmentMetrics(
            active_duration=zero,
            idle_duration=zero,
            lifecycle_duration=zero,
            effort_duration=zero,
            standard_days_total=standard_days_total,
            variance_hours=float(-standard_days_total * 24),
            active_formatted="0 d 0 h",
            idle_formatted="0 d 0 h",
            lifecycle_formatted="0 d 0 h",
            effort_formatted="0 d 0 h",
            first_started_at_riyadh=None,
            last_ended_at_riyadh=None,
        )

    effort_duration = sum((iv.duration for iv in raw), timedelta(0))
    merged = merge_intervals(raw)

    active_duration = sum((iv.duration for iv in merged), timedelta(0))
    idle_duration = timedelta(0)
    for idx in range(1, len(merged)):
        gap = merged[idx].start - merged[idx - 1].end
        if gap > timedelta(0):
            idle_duration += gap

    lifecycle_duration = active_duration + idle_duration
    first_start = merged[0].start
    last_end = merged[-1].end

    standard_hours = standard_days_total * 24.0
    active_hours = active_duration.total_seconds() / 3600.0
    variance_hours = round(active_hours - standard_hours, 2)

    return AssignmentMetrics(
        active_duration=active_duration,
        idle_duration=idle_duration,
        lifecycle_duration=lifecycle_duration,
        effort_duration=effort_duration,
        standard_days_total=standard_days_total,
        variance_hours=variance_hours,
        active_formatted=format_duration_dh(active_duration),
        idle_formatted=format_duration_dh(idle_duration),
        lifecycle_formatted=format_duration_dh(lifecycle_duration),
        effort_formatted=format_duration_dh(effort_duration),
        first_started_at_riyadh=format_riyadh(first_start),
        last_ended_at_riyadh=format_riyadh(last_end),
    )


def compute_assignment_metrics(
    stages: Iterable[SchemeStage],
    *,
    as_of: datetime | None = None,
) -> AssignmentMetrics:
    """Compute FR-4 metrics from SchemeStage ORM rows (active stages use as_of or server UTC now)."""
    now = ensure_utc(as_of) if as_of else utc_now_minute()
    intervals: list[TimeInterval] = []
    standard_days_total = 0

    for st in stages:
        if st.is_removed:
            continue
        standard_days_total += st.standard_days
        if st.started_at is not None:
            start = ensure_utc(st.started_at)
            end = ensure_utc(st.ended_at) if st.ended_at is not None else now
            if end > start:
                intervals.append(TimeInterval(start=start, end=end))

    return compute_interval_metrics(intervals, standard_days_total=standard_days_total)
