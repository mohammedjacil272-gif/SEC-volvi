"""Shared ORM-to-schema serializers and metric breakdown helpers."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Iterable

from app.api.schemas import (
    AssignmentMetricsResponse,
    AuditLogResponse,
    CorrectionRequestResponse,
    IdleGapItem,
    SchemeAssignmentResponse,
    SchemeListItemResponse,
    SchemeStageResponse,
    StageDurationBreakdown,
)
from app.core.time_utils import ensure_utc, format_riyadh, utc_now_minute
from app.db.models import (
    AuditLog,
    CorrectionRequest,
    Scheme,
    SchemeAssignment,
    SchemeStage,
)
from app.metrics.calculator import AssignmentMetrics, compute_assignment_metrics


def serialize_metrics(metrics: AssignmentMetrics) -> AssignmentMetricsResponse:
    return AssignmentMetricsResponse(
        active_hours=round(metrics.active_duration.total_seconds() / 3600.0, 2),
        idle_hours=round(metrics.idle_duration.total_seconds() / 3600.0, 2),
        lifecycle_hours=round(metrics.lifecycle_duration.total_seconds() / 3600.0, 2),
        effort_hours=round(metrics.effort_duration.total_seconds() / 3600.0, 2),
        standard_days_total=metrics.standard_days_total,
        variance_hours=metrics.variance_hours,
        active_formatted=metrics.active_formatted,
        idle_formatted=metrics.idle_formatted,
        lifecycle_formatted=metrics.lifecycle_formatted,
        effort_formatted=metrics.effort_formatted,
        first_started_at_riyadh=metrics.first_started_at_riyadh,
        last_ended_at_riyadh=metrics.last_ended_at_riyadh,
    )


def compute_stage_breakdown_and_gaps(
    stages: Iterable[SchemeStage],
    *,
    as_of: datetime | None = None,
) -> tuple[list[StageDurationBreakdown], list[IdleGapItem]]:
    """Compute per-stage durations and idle gaps between merged active intervals."""
    now = ensure_utc(as_of) if as_of else utc_now_minute()
    active_stages = sorted(
        (s for s in stages if not s.is_removed),
        key=lambda s: (s.sequence_order, s.stage_code),
    )

    breakdown: list[StageDurationBreakdown] = []
    raw_spans: list[tuple[datetime, datetime, str]] = []

    for st in active_stages:
        if st.started_at is not None:
            start = ensure_utc(st.started_at)
            end = ensure_utc(st.ended_at) if st.ended_at is not None else now
            if end > start:
                hours = round((end - start).total_seconds() / 3600.0, 2)
                raw_spans.append((start, end, st.stage_code))
            else:
                hours = 0.0
        else:
            hours = 0.0

        variance_hours = round(hours - st.standard_days * 24.0, 2) if st.started_at else round(-st.standard_days * 24.0, 2)
        breakdown.append(
            StageDurationBreakdown(
                scheme_stage_id=st.id,
                stage_code=st.stage_code,
                stage_name=st.stage_name,
                status=st.status,
                standard_days=st.standard_days,
                active_hours=hours,
                variance_hours=variance_hours,
                started_at_riyadh=format_riyadh(st.started_at),
                ended_at_riyadh=format_riyadh(st.ended_at),
            )
        )

    raw_spans.sort(key=lambda item: (item[0], item[1]))
    merged_spans: list[tuple[datetime, datetime, str, str]] = []
    for start, end, code in raw_spans:
        if not merged_spans:
            merged_spans.append((start, end, code, code))
        else:
            prev_s, prev_e, prev_first, prev_last = merged_spans[-1]
            if start <= prev_e:
                new_end = max(prev_e, end)
                new_last = code if end >= prev_e else prev_last
                merged_spans[-1] = (prev_s, new_end, prev_first, new_last)
            else:
                merged_spans.append((start, end, code, code))

    gaps: list[IdleGapItem] = []
    for idx in range(1, len(merged_spans)):
        prev_end = merged_spans[idx - 1][1]
        prev_last_code = merged_spans[idx - 1][3]
        curr_start = merged_spans[idx][0]
        curr_first_code = merged_spans[idx][2]
        gap = curr_start - prev_end
        if gap > timedelta(0):
            gaps.append(
                IdleGapItem(
                    from_stage_code=prev_last_code,
                    to_stage_code=curr_first_code,
                    gap_start_riyadh=format_riyadh(prev_end) or "",
                    gap_end_riyadh=format_riyadh(curr_start) or "",
                    gap_hours=round(gap.total_seconds() / 3600.0, 2),
                )
            )

    return breakdown, gaps


def serialize_stage(stage: SchemeStage) -> SchemeStageResponse:
    return SchemeStageResponse(
        id=stage.id,
        assignment_id=stage.assignment_id,
        stage_code=stage.stage_code,
        stage_name=stage.stage_name,
        sequence_order=stage.sequence_order,
        parallel_group=stage.parallel_group,
        standard_days=stage.standard_days,
        is_mandatory=stage.is_mandatory,
        is_inserted=stage.is_inserted,
        is_removed=stage.is_removed,
        status=stage.status,
        started_at=stage.started_at,
        started_at_riyadh=format_riyadh(stage.started_at),
        ended_at=stage.ended_at,
        ended_at_riyadh=format_riyadh(stage.ended_at),
        notes=stage.notes,
    )


def serialize_assignment(
    assignment: SchemeAssignment,
    *,
    as_of: datetime | None = None,
) -> SchemeAssignmentResponse:
    ordered_stages = sorted(
        assignment.stages, key=lambda s: (s.sequence_order, s.stage_code)
    )
    metrics = compute_assignment_metrics(ordered_stages, as_of=as_of)
    return SchemeAssignmentResponse(
        id=assignment.id,
        scheme_id=assignment.scheme_id,
        contractor_id=assignment.contractor_id,
        contractor_code=assignment.contractor_code,
        contractor_name=assignment.contractor_name,
        assignment_seq=assignment.assignment_seq,
        status=assignment.status,
        is_read_only=assignment.is_read_only,
        assigned_at=assignment.assigned_at,
        assigned_at_riyadh=format_riyadh(assignment.assigned_at),
        closed_at=assignment.closed_at,
        closed_at_riyadh=format_riyadh(assignment.closed_at),
        close_reason=assignment.close_reason,
        stages=[serialize_stage(s) for s in ordered_stages],
        metrics=serialize_metrics(metrics),
    )


def serialize_audit_entry(entry: AuditLog) -> AuditLogResponse:
    return AuditLogResponse(
        id=entry.id,
        occurred_at=entry.occurred_at,
        occurred_at_riyadh=format_riyadh(entry.occurred_at),
        actor_user_id=entry.actor_user_id,
        actor_username=entry.actor_username,
        actor_role=entry.actor_role,
        action=entry.action,
        entity_type=entry.entity_type,
        entity_id=entry.entity_id,
        scheme_id=entry.scheme_id,
        assignment_id=entry.assignment_id,
        details=entry.details or {},
    )


def serialize_correction_request(req: CorrectionRequest) -> CorrectionRequestResponse:
    return CorrectionRequestResponse(
        id=req.id,
        scheme_id=req.scheme_id,
        assignment_id=req.assignment_id,
        scheme_stage_id=req.scheme_stage_id,
        requested_by_user_id=req.requested_by_user_id,
        request_type=req.request_type,
        reason=req.reason,
        proposed_started_at=req.proposed_started_at,
        proposed_started_at_riyadh=format_riyadh(req.proposed_started_at),
        proposed_ended_at=req.proposed_ended_at,
        proposed_ended_at_riyadh=format_riyadh(req.proposed_ended_at),
        status=req.status,
        reviewed_by_user_id=req.reviewed_by_user_id,
        reviewed_at=req.reviewed_at,
        reviewed_at_riyadh=format_riyadh(req.reviewed_at),
        review_notes=req.review_notes,
        created_at=req.created_at,
        created_at_riyadh=format_riyadh(req.created_at),
    )


def get_current_stage_codes(assignment: SchemeAssignment | None) -> list[str]:
    if assignment is None:
        return []
    active_stages = [s for s in assignment.stages if not s.is_removed]
    in_progress = sorted(
        (s for s in active_stages if s.status == "IN_PROGRESS"),
        key=lambda s: (s.sequence_order, s.stage_code),
    )
    if in_progress:
        return [s.stage_code for s in in_progress]

    pending = [s for s in active_stages if s.status == "NOT_STARTED"]
    if not pending:
        return []
    min_order = min(s.sequence_order for s in pending)
    return sorted(s.stage_code for s in pending if s.sequence_order == min_order)


def build_scheme_list_item(
    scheme: Scheme,
    *,
    as_of: datetime | None = None,
) -> SchemeListItemResponse:
    assignments = sorted(scheme.assignments, key=lambda a: a.assignment_seq)
    latest = assignments[-1] if assignments else None
    assignment_count = len(assignments)
    reassignment_count = max(0, assignment_count - 1)
    is_reassigned = assignment_count > 1

    reassignment_marker = (
        f"REASSIGNED ({reassignment_count}x)" if is_reassigned else None
    )
    metrics_resp = (
        serialize_metrics(compute_assignment_metrics(latest.stages, as_of=as_of))
        if latest is not None
        else None
    )

    return SchemeListItemResponse(
        id=scheme.id,
        scheme_no=scheme.scheme_no,
        scheme_type=scheme.scheme_type,
        title=scheme.title,
        location=scheme.location,
        uds_status=scheme.uds_status,
        lifecycle_status=scheme.lifecycle_status,
        closed_at=scheme.closed_at,
        closed_at_riyadh=format_riyadh(scheme.closed_at),
        closed_reason=scheme.closed_reason,
        is_reassigned=is_reassigned,
        assignment_count=assignment_count,
        reassignment_count=reassignment_count,
        reassignment_marker=reassignment_marker,
        current_assignment_id=latest.id if latest else None,
        current_assignment_seq=latest.assignment_seq if latest else None,
        current_contractor_code=latest.contractor_code if latest else None,
        current_contractor_name=latest.contractor_name if latest else None,
        current_stages=get_current_stage_codes(latest),
        metrics=metrics_resp,
        created_at=scheme.created_at,
        created_at_riyadh=format_riyadh(scheme.created_at),
        updated_at=scheme.updated_at,
        updated_at_riyadh=format_riyadh(scheme.updated_at),
    )
