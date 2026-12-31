"""FR-4/5 dashboard analytics and .xlsx export endpoints."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from io import BytesIO
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from sqlalchemy import false, func, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.api.deps import get_current_user
from app.api.serializers import compute_stage_breakdown_and_gaps, get_current_stage_codes
from app.core.security import CONTRACTOR_ROLES
from app.core.time_utils import ensure_utc, format_riyadh, to_riyadh, utc_now_minute
from app.db.models import CorrectionRequest, Scheme, SchemeAssignment, SystemSetting, User
from app.db.session import get_db
from app.metrics.calculator import compute_assignment_metrics

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _get_idle_threshold_hours(db: Session, override: float | None) -> float:
    if override is not None:
        return override
    setting = db.scalar(
        select(SystemSetting).where(SystemSetting.key == "idle_exception_threshold_hours")
    )
    if setting and isinstance(setting.value, dict):
        raw = setting.value.get("hours")
        if isinstance(raw, (int, float)) and raw >= 0:
            return float(raw)
    return 48.0


def _load_scoped_schemes(db: Session, actor: User) -> list[Scheme]:
    stmt = select(Scheme).options(
        selectinload(Scheme.assignments).selectinload(SchemeAssignment.stages)
    )
    if actor.role in CONTRACTOR_ROLES:
        if actor.contractor_id is None:
            return []
        max_seq_subq = (
            select(
                SchemeAssignment.scheme_id,
                func.max(SchemeAssignment.assignment_seq).label("max_seq"),
            )
            .group_by(SchemeAssignment.scheme_id)
            .subquery()
        )
        latest_asgn = aliased(SchemeAssignment)
        stmt = (
            stmt.join(max_seq_subq, max_seq_subq.c.scheme_id == Scheme.id)
            .join(
                latest_asgn,
                (latest_asgn.scheme_id == Scheme.id)
                & (latest_asgn.assignment_seq == max_seq_subq.c.max_seq),
            )
            .where(latest_asgn.contractor_id == actor.contractor_id)
        )
    return list(db.scalars(stmt).all())


@dataclass
class DashboardFilters:
    scheme_type: str | None = None
    contractor_code: str | None = None
    district: str | None = None
    current_stage: str | None = None
    scheme_status: str | None = None
    created_from: str | None = None
    created_to: str | None = None
    stage_start_from: str | None = None
    stage_start_to: str | None = None


def _parse_iso_date(raw: str | None) -> date | None:
    if not raw or not raw.strip():
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError:
        return None


def _matches_filters(scheme: Scheme, filters: DashboardFilters | None) -> bool:
    if filters is None:
        return True
    if filters.scheme_type and scheme.scheme_type.strip().upper() != filters.scheme_type.strip().upper():
        return False
    if filters.scheme_status and scheme.lifecycle_status.strip().upper() != filters.scheme_status.strip().upper():
        return False
    if filters.district:
        loc = (scheme.location or "").lower()
        if filters.district.strip().lower() not in loc:
            return False

    c_from = _parse_iso_date(filters.created_from)
    c_to = _parse_iso_date(filters.created_to)
    if c_from or c_to:
        created_day = to_riyadh(scheme.created_at).date()
        if c_from and created_day < c_from:
            return False
        if c_to and created_day > c_to:
            return False

    latest = (
        max(scheme.assignments, key=lambda a: a.assignment_seq)
        if scheme.assignments
        else None
    )
    if filters.contractor_code:
        if latest is None or latest.contractor_code.strip().upper() != filters.contractor_code.strip().upper():
            return False
    if filters.current_stage:
        target = filters.current_stage.strip().upper()
        if latest is None or target not in [c.upper() for c in get_current_stage_codes(latest)]:
            return False

    s_from = _parse_iso_date(filters.stage_start_from)
    s_to = _parse_iso_date(filters.stage_start_to)
    if s_from or s_to:
        if latest is None:
            return False
        matched = False
        for st in latest.stages:
            if st.is_removed or st.started_at is None:
                continue
            st_day = to_riyadh(st.started_at).date()
            if (s_from is None or st_day >= s_from) and (s_to is None or st_day <= s_to):
                matched = True
                break
        if not matched:
            return False

    return True


def _dashboard_filters_dep(
    scheme_type: str | None = Query(default=None),
    contractor_code: str | None = Query(default=None),
    district: str | None = Query(default=None),
    current_stage: str | None = Query(default=None),
    scheme_status: str | None = Query(default=None),
    created_from: str | None = Query(default=None),
    created_to: str | None = Query(default=None),
    stage_start_from: str | None = Query(default=None),
    stage_start_to: str | None = Query(default=None),
) -> DashboardFilters:
    return DashboardFilters(
        scheme_type=scheme_type,
        contractor_code=contractor_code,
        district=district,
        current_stage=current_stage,
        scheme_status=scheme_status,
        created_from=created_from,
        created_to=created_to,
        stage_start_from=stage_start_from,
        stage_start_to=stage_start_to,
    )


def _compute_analytics(
    db: Session,
    actor: User,
    *,
    threshold_hours: float,
    filters: DashboardFilters | None = None,
    as_of: datetime | None = None,
) -> dict[str, Any]:
    now = ensure_utc(as_of) if as_of else utc_now_minute()
    schemes = [s for s in _load_scoped_schemes(db, actor) if _matches_filters(s, filters)]

    total_schemes = len(schemes)
    open_count = 0
    closed_count = 0
    cancelled_count = 0
    reassigned_count = 0
    in_progress_stages = 0

    active_hours_list: list[float] = []
    idle_hours_list: list[float] = []
    lifecycle_hours_list: list[float] = []

    by_stage: dict[str, dict[str, Any]] = {}
    stage_duration_acc: dict[str, dict[str, Any]] = {}
    idle_gap_acc: dict[str, list[float]] = defaultdict(list)
    idle_exceptions: list[dict[str, Any]] = []
    exception_scheme_ids: set[str] = set()
    contractor_acc: dict[str, dict[str, Any]] = {}
    daily_intake_acc: dict[str, int] = defaultdict(int)
    aging_bands = {
        "0-7d": 0,
        "8-14d": 0,
        "15-30d": 0,
        "31-60d": 0,
        "61+d": 0,
    }

    for scheme in schemes:
        if scheme.lifecycle_status == "OPEN":
            open_count += 1
        elif scheme.lifecycle_status == "CLOSED":
            closed_count += 1
        elif scheme.lifecycle_status == "CANCELLED":
            cancelled_count += 1

        if len(scheme.assignments) > 1:
            reassigned_count += 1

        intake_day = to_riyadh(scheme.created_at).strftime("%Y-%m-%d")
        daily_intake_acc[intake_day] += 1

        latest = (
            max(scheme.assignments, key=lambda a: a.assignment_seq)
            if scheme.assignments
            else None
        )
        if latest is None:
            continue

        metrics = compute_assignment_metrics(latest.stages, as_of=now)
        act_h = metrics.active_duration.total_seconds() / 3600.0
        idl_h = metrics.idle_duration.total_seconds() / 3600.0
        lif_h = metrics.lifecycle_duration.total_seconds() / 3600.0
        active_hours_list.append(act_h)
        idle_hours_list.append(idl_h)
        lifecycle_hours_list.append(lif_h)

        # Contractor comparison accumulator
        c_key = latest.contractor_code
        c_entry = contractor_acc.setdefault(
            c_key,
            {
                "contractor_code": latest.contractor_code,
                "contractor_name": latest.contractor_name,
                "total_schemes": 0,
                "open_schemes": 0,
                "closed_schemes": 0,
                "cancelled_schemes": 0,
                "reassigned_schemes": 0,
                "active_hours_sum": 0.0,
                "idle_hours_sum": 0.0,
                "lifecycle_hours_sum": 0.0,
                "variance_hours_sum": 0.0,
                "overdue_stage_count": 0,
            },
        )
        c_entry["total_schemes"] += 1
        if scheme.lifecycle_status == "OPEN":
            c_entry["open_schemes"] += 1
        elif scheme.lifecycle_status == "CLOSED":
            c_entry["closed_schemes"] += 1
        elif scheme.lifecycle_status == "CANCELLED":
            c_entry["cancelled_schemes"] += 1
        if len(scheme.assignments) > 1:
            c_entry["reassigned_schemes"] += 1
        c_entry["active_hours_sum"] += act_h
        c_entry["idle_hours_sum"] += idl_h
        c_entry["lifecycle_hours_sum"] += lif_h
        c_entry["variance_hours_sum"] += metrics.variance_hours

        # Open scheme stage distribution & aging bands
        if scheme.lifecycle_status == "OPEN":
            ref_start = ensure_utc(latest.assigned_at)
            age_days = max(0.0, (now - ref_start).total_seconds() / 86400.0)
            if age_days <= 7:
                aging_bands["0-7d"] += 1
            elif age_days <= 14:
                aging_bands["8-14d"] += 1
            elif age_days <= 30:
                aging_bands["15-30d"] += 1
            elif age_days <= 60:
                aging_bands["31-60d"] += 1
            else:
                aging_bands["61+d"] += 1

            stage_name_map = {s.stage_code: s.stage_name for s in latest.stages}
            for code in get_current_stage_codes(latest):
                entry = by_stage.setdefault(
                    code,
                    {"stage_code": code, "stage_name": stage_name_map.get(code, code), "scheme_count": 0},
                )
                entry["scheme_count"] += 1

        # Per-stage durations and overdue counts
        breakdown, gaps = compute_stage_breakdown_and_gaps(latest.stages, as_of=now)
        for st in latest.stages:
            if not st.is_removed and st.status == "IN_PROGRESS":
                in_progress_stages += 1

        for sb in breakdown:
            if sb.status in ("COMPLETED", "IN_PROGRESS") and sb.started_at_riyadh is not None:
                sd = stage_duration_acc.setdefault(
                    sb.stage_code,
                    {
                        "stage_code": sb.stage_code,
                        "stage_name": sb.stage_name,
                        "standard_days_sum": 0.0,
                        "active_hours_sum": 0.0,
                        "sample_count": 0,
                    },
                )
                sd["standard_days_sum"] += sb.standard_days
                sd["active_hours_sum"] += sb.active_hours
                sd["sample_count"] += 1
                if sb.active_hours > sb.standard_days * 24.0:
                    c_entry["overdue_stage_count"] += 1

        # Idle gaps & exceptions
        for gap in gaps:
            transition = f"{gap.from_stage_code}->{gap.to_stage_code}"
            idle_gap_acc[transition].append(gap.gap_hours)
            if gap.gap_hours >= threshold_hours:
                exception_scheme_ids.add(str(scheme.id))
                idle_exceptions.append(
                    {
                        "scheme_id": str(scheme.id),
                        "scheme_no": scheme.scheme_no,
                        "scheme_type": scheme.scheme_type,
                        "contractor_code": latest.contractor_code,
                        "transition": transition,
                        "from_stage_code": gap.from_stage_code,
                        "to_stage_code": gap.to_stage_code,
                        "gap_start_riyadh": gap.gap_start_riyadh,
                        "gap_end_riyadh": gap.gap_end_riyadh,
                        "gap_hours": gap.gap_hours,
                        "gap_days": round(gap.gap_hours / 24.0, 2),
                    }
                )

    pending_cr_stmt = select(func.count(CorrectionRequest.id)).where(
        CorrectionRequest.status == "PENDING"
    )
    if actor.role in CONTRACTOR_ROLES:
        if actor.contractor_id is None:
            pending_cr_stmt = pending_cr_stmt.where(false())
        else:
            pending_cr_stmt = pending_cr_stmt.join(
                SchemeAssignment, SchemeAssignment.id == CorrectionRequest.assignment_id
            ).where(SchemeAssignment.contractor_id == actor.contractor_id)
    pending_corrections = db.scalar(pending_cr_stmt) or 0

    def _avg(vals: list[float]) -> float:
        return round(sum(vals) / len(vals), 2) if vals else 0.0

    kpis = {
        "as_of_riyadh": format_riyadh(now),
        "display_timezone": "Asia/Riyadh",
        "total_schemes": total_schemes,
        "open_schemes": open_count,
        "closed_schemes": closed_count,
        "cancelled_schemes": cancelled_count,
        "reassigned_schemes": reassigned_count,
        "in_progress_stages": in_progress_stages,
        "pending_correction_requests": pending_corrections,
        "avg_active_hours": _avg(active_hours_list),
        "avg_idle_hours": _avg(idle_hours_list),
        "avg_lifecycle_hours": _avg(lifecycle_hours_list),
        "avg_active_days": round(_avg(active_hours_list) / 24.0, 2),
        "avg_idle_days": round(_avg(idle_hours_list) / 24.0, 2),
        "avg_lifecycle_days": round(_avg(lifecycle_hours_list) / 24.0, 2),
        "idle_exception_threshold_hours": threshold_hours,
        "idle_exception_scheme_count": len(exception_scheme_ids),
    }

    schemes_by_stage = sorted(by_stage.values(), key=lambda x: x["stage_code"])

    avg_stage_duration = []
    for code in sorted(stage_duration_acc):
        d = stage_duration_acc[code]
        n = d["sample_count"]
        avg_h = round(d["active_hours_sum"] / n, 2)
        avg_std_d = round(d["standard_days_sum"] / n, 2)
        avg_stage_duration.append(
            {
                "stage_code": d["stage_code"],
                "stage_name": d["stage_name"],
                "sample_count": n,
                "avg_active_hours": avg_h,
                "avg_active_days": round(avg_h / 24.0, 2),
                "avg_standard_days": avg_std_d,
                "avg_variance_hours": round(avg_h - avg_std_d * 24.0, 2),
            }
        )

    idle_gaps_by_transition = [
        {
            "transition": trans,
            "count": len(vals),
            "avg_hours": round(sum(vals) / len(vals), 2),
            "max_hours": round(max(vals), 2),
            "total_hours": round(sum(vals), 2),
        }
        for trans, vals in sorted(idle_gap_acc.items())
    ]

    idle_exceptions.sort(key=lambda x: x["gap_hours"], reverse=True)

    contractor_comparison = []
    for code in sorted(contractor_acc):
        c = contractor_acc[code]
        n = c["total_schemes"]
        contractor_comparison.append(
            {
                "contractor_code": c["contractor_code"],
                "contractor_name": c["contractor_name"],
                "total_schemes": n,
                "open_schemes": c["open_schemes"],
                "closed_schemes": c["closed_schemes"],
                "cancelled_schemes": c["cancelled_schemes"],
                "reassigned_schemes": c["reassigned_schemes"],
                "avg_active_hours": round(c["active_hours_sum"] / n, 2),
                "avg_idle_hours": round(c["idle_hours_sum"] / n, 2),
                "avg_lifecycle_hours": round(c["lifecycle_hours_sum"] / n, 2),
                "avg_variance_hours": round(c["variance_hours_sum"] / n, 2),
                "overdue_stage_count": c["overdue_stage_count"],
            }
        )

    daily_intake = [
        {"date_riyadh": day, "count": count}
        for day, count in sorted(daily_intake_acc.items())
    ]

    aging_band_rows = [
        {"band": band, "count": count} for band, count in aging_bands.items()
    ]

    return {
        "kpis": kpis,
        "schemes_by_stage": schemes_by_stage,
        "avg_stage_duration": avg_stage_duration,
        "idle_gaps": idle_gaps_by_transition,
        "idle_exceptions": idle_exceptions,
        "contractor_comparison": contractor_comparison,
        "daily_intake": daily_intake,
        "aging_bands": aging_band_rows,
    }


@router.get("/kpis")
def get_kpis(
    threshold_hours: float | None = Query(default=None, ge=0),
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, threshold_hours), filters=filters
    )["kpis"]


@router.get("/schemes-by-stage")
def get_schemes_by_stage(
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, None), filters=filters
    )["schemes_by_stage"]


@router.get("/avg-stage-duration")
def get_avg_stage_duration(
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, None), filters=filters
    )["avg_stage_duration"]


@router.get("/idle-gaps")
def get_idle_gaps(
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, None), filters=filters
    )["idle_gaps"]


@router.get("/idle-exceptions")
def get_idle_exceptions(
    threshold_hours: float | None = Query(default=None, ge=0),
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, threshold_hours), filters=filters
    )["idle_exceptions"]


@router.get("/contractor-comparison")
def get_contractor_comparison(
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, None), filters=filters
    )["contractor_comparison"]


@router.get("/daily-intake")
def get_daily_intake(
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, None), filters=filters
    )["daily_intake"]


@router.get("/aging-bands")
def get_aging_bands(
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, None), filters=filters
    )["aging_bands"]


@router.get("/export.xlsx")
def export_dashboard_xlsx(
    threshold_hours: float | None = Query(default=None, ge=0),
    filters: DashboardFilters = Depends(_dashboard_filters_dep),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Export all FR-4/5 dashboard analytics as a multi-sheet .xlsx workbook."""
    data = _compute_analytics(
        db, actor, threshold_hours=_get_idle_threshold_hours(db, threshold_hours), filters=filters
    )

    wb = Workbook()
    ws_kpis = wb.active
    ws_kpis.title = "KPIs"
    ws_kpis.append(["Metric", "Value"])
    for k, v in data["kpis"].items():
        ws_kpis.append([k, v])

    def _write_table(title: str, rows: list[dict[str, Any]], default_headers: list[str]) -> None:
        ws = wb.create_sheet(title=title)
        headers = list(rows[0].keys()) if rows else default_headers
        ws.append(headers)
        for row in rows:
            ws.append([row.get(h, "") for h in headers])

    _write_table(
        "Schemes By Stage",
        data["schemes_by_stage"],
        ["stage_code", "stage_name", "scheme_count"],
    )
    _write_table(
        "Avg Stage Duration",
        data["avg_stage_duration"],
        ["stage_code", "stage_name", "sample_count", "avg_active_hours", "avg_active_days", "avg_standard_days", "avg_variance_hours"],
    )
    _write_table(
        "Idle Gaps",
        data["idle_gaps"],
        ["transition", "count", "avg_hours", "max_hours", "total_hours"],
    )
    _write_table(
        "Idle Exceptions",
        data["idle_exceptions"],
        ["scheme_id", "scheme_no", "scheme_type", "contractor_code", "transition", "gap_start_riyadh", "gap_end_riyadh", "gap_hours", "gap_days"],
    )
    _write_table(
        "Contractor Comparison",
        data["contractor_comparison"],
        ["contractor_code", "contractor_name", "total_schemes", "open_schemes", "closed_schemes", "cancelled_schemes", "reassigned_schemes", "avg_active_hours", "avg_idle_hours", "avg_lifecycle_hours", "avg_variance_hours", "overdue_stage_count"],
    )
    _write_table("Daily Intake", data["daily_intake"], ["date_riyadh", "count"])
    _write_table("Aging Bands", data["aging_bands"], ["band", "count"])

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="dashboard_metrics.xlsx"'},
    )
