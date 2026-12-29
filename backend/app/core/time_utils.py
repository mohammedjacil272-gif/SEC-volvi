"""UTC storage and Asia/Riyadh display time utilities."""

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

UTC_TZ = timezone.utc
RIYADH_TZ = ZoneInfo("Asia/Riyadh")


def utc_now_minute() -> datetime:
    """Return current UTC timestamp truncated to minute precision."""
    now = datetime.now(UTC_TZ)
    return now.replace(second=0, microsecond=0)


def ensure_utc(dt: datetime) -> datetime:
    """Normalize a datetime to UTC; naive datetimes are treated as UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC_TZ)
    return dt.astimezone(UTC_TZ)


def to_riyadh(dt: datetime) -> datetime:
    """Convert a datetime (naive treated as UTC) to Asia/Riyadh."""
    return ensure_utc(dt).astimezone(RIYADH_TZ)


def format_riyadh(dt: datetime | None, fmt: str = "%Y-%m-%d %H:%M") -> str | None:
    """Format a UTC datetime for display in Asia/Riyadh."""
    if dt is None:
        return None
    return f"{to_riyadh(dt).strftime(fmt)} (AST)"
