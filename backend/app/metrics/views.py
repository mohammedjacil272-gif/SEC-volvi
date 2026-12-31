"""Single-source PostgreSQL FR-4 metric view definitions (v_scheme_stage_metrics, v_scheme_metrics)."""

from __future__ import annotations

V_SCHEME_STAGE_METRICS_SQL = """
CREATE OR REPLACE VIEW v_scheme_stage_metrics AS
WITH base AS (
    SELECT
        ss.id AS scheme_stage_id,
        ss.assignment_id,
        sa.scheme_id,
        s.scheme_no,
        s.scheme_type,
        ss.stage_code,
        ss.stage_name,
        ss.sequence_order,
        ss.parallel_group,
        CASE WHEN ss.is_inserted THEN 'inserted' ELSE 'template' END AS origin,
        ss.is_mandatory,
        ss.standard_days,
        ss.status,
        ss.started_at,
        ss.ended_at,
        date_trunc('minute', now()) AS evaluated_at,
        CASE
            WHEN ss.started_at IS NULL THEN NULL
            ELSE COALESCE(ss.ended_at, GREATEST(ss.started_at, date_trunc('minute', now())))
        END AS effective_end_at,
        CASE
            WHEN ss.started_at IS NULL THEN 0::bigint
            ELSE GREATEST(
                0::bigint,
                FLOOR(
                    EXTRACT(
                        EPOCH FROM (
                            COALESCE(ss.ended_at, GREATEST(ss.started_at, date_trunc('minute', now())))
                            - ss.started_at
                        )
                    ) / 60.0
                )::bigint
            )
        END AS duration_minutes
    FROM scheme_stage ss
    JOIN scheme_assignment sa ON sa.id = ss.assignment_id
    JOIN scheme s ON s.id = sa.scheme_id
    WHERE ss.is_removed = false
)
SELECT
    scheme_stage_id,
    assignment_id,
    scheme_id,
    scheme_no,
    scheme_type,
    stage_code,
    stage_name,
    sequence_order,
    parallel_group,
    origin,
    is_mandatory,
    standard_days,
    status,
    started_at,
    ended_at,
    evaluated_at,
    effective_end_at,
    duration_minutes,
    ROUND((duration_minutes / 60.0)::numeric, 2) AS duration_hours,
    (duration_minutes / 1440)::text || ' d ' || ((duration_minutes % 1440) / 60)::text || ' h' AS duration_formatted,
    (duration_minutes - (standard_days::bigint * 1440)) AS variance_minutes,
    (duration_minutes > (standard_days::bigint * 1440)) AS is_overdue,
    CASE
        WHEN duration_minutes > (standard_days::bigint * 1440)
        THEN FLOOR((duration_minutes - (standard_days::bigint * 1440)) / 1440.0)::integer
        ELSE 0
    END AS overdue_days,
    (started_at IS NOT NULL AND ended_at IS NULL AND status = 'IN_PROGRESS') AS is_running
FROM base;
"""

V_SCHEME_METRICS_SQL = """
CREATE OR REPLACE VIEW v_scheme_metrics AS
WITH stage_intervals AS (
    SELECT
        ss.assignment_id,
        ss.started_at,
        COALESCE(ss.ended_at, GREATEST(ss.started_at, date_trunc('minute', now()))) AS effective_end_at,
        GREATEST(
            0::bigint,
            FLOOR(
                EXTRACT(
                    EPOCH FROM (
                        COALESCE(ss.ended_at, GREATEST(ss.started_at, date_trunc('minute', now())))
                        - ss.started_at
                    )
                ) / 60.0
            )::bigint
        ) AS stage_minutes
    FROM scheme_stage ss
    WHERE ss.is_removed = false
      AND ss.started_at IS NOT NULL
),
ordered_intervals AS (
    SELECT
        assignment_id,
        started_at,
        effective_end_at,
        stage_minutes,
        MAX(effective_end_at) OVER (
            PARTITION BY assignment_id
            ORDER BY started_at, effective_end_at
            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ) AS prev_max_end
    FROM stage_intervals
    WHERE effective_end_at > started_at
),
island_marks AS (
    SELECT
        assignment_id,
        started_at,
        effective_end_at,
        SUM(
            CASE
                WHEN prev_max_end IS NULL OR started_at > prev_max_end THEN 1
                ELSE 0
            END
        ) OVER (
            PARTITION BY assignment_id
            ORDER BY started_at, effective_end_at
            ROWS UNBOUNDED PRECEDING
        ) AS island_id
    FROM ordered_intervals
),
merged_islands AS (
    SELECT
        assignment_id,
        island_id,
        MIN(started_at) AS island_start,
        MAX(effective_end_at) AS island_end
    FROM island_marks
    GROUP BY assignment_id, island_id
),
active_agg AS (
    SELECT
        assignment_id,
        COALESCE(
            SUM(
                GREATEST(
                    0::bigint,
                    FLOOR(EXTRACT(EPOCH FROM (island_end - island_start)) / 60.0)::bigint
                )
            )::bigint,
            0::bigint
        ) AS active_minutes,
        MIN(island_start) AS first_started_at,
        MAX(island_end) AS last_ended_at
    FROM merged_islands
    GROUP BY assignment_id
),
effort_agg AS (
    SELECT
        assignment_id,
        COALESCE(SUM(stage_minutes)::bigint, 0::bigint) AS effort_minutes
    FROM stage_intervals
    GROUP BY assignment_id
),
assignment_calc AS (
    SELECT
        sa.id AS assignment_id,
        sa.scheme_id,
        s.scheme_no,
        s.scheme_type,
        s.lifecycle_status,
        sa.contractor_id,
        sa.contractor_code,
        sa.contractor_name,
        sa.assignment_seq,
        sa.status AS assignment_status,
        sa.assigned_at,
        sa.closed_at AS assignment_closed_at,
        st.standard_days AS scheme_standard_days,
        date_trunc('minute', now()) AS evaluated_at,
        COALESCE(aa.active_minutes, 0::bigint) AS active_minutes,
        COALESCE(ea.effort_minutes, 0::bigint) AS effort_minutes,
        GREATEST(
            COALESCE(aa.active_minutes, 0::bigint),
            GREATEST(
                0::bigint,
                FLOOR(
                    EXTRACT(
                        EPOCH FROM (
                            COALESCE(sa.closed_at, GREATEST(sa.assigned_at, date_trunc('minute', now())))
                            - sa.assigned_at
                        )
                    ) / 60.0
                )::bigint
            )
        ) AS lifecycle_minutes,
        aa.first_started_at,
        aa.last_ended_at
    FROM scheme_assignment sa
    JOIN scheme s ON s.id = sa.scheme_id
    JOIN scheme_type st ON st.code = s.scheme_type
    LEFT JOIN active_agg aa ON aa.assignment_id = sa.id
    LEFT JOIN effort_agg ea ON ea.assignment_id = sa.id
)
SELECT
    assignment_id,
    scheme_id,
    scheme_no,
    scheme_type,
    lifecycle_status,
    contractor_id,
    contractor_code,
    contractor_name,
    assignment_seq,
    assignment_status,
    assigned_at,
    assignment_closed_at,
    scheme_standard_days,
    evaluated_at,
    active_minutes,
    GREATEST(0::bigint, lifecycle_minutes - active_minutes) AS idle_minutes,
    lifecycle_minutes,
    effort_minutes,
    (lifecycle_minutes - (scheme_standard_days::bigint * 1440)) AS variance_minutes,
    (lifecycle_minutes > (scheme_standard_days::bigint * 1440)) AS is_overdue,
    CASE
        WHEN lifecycle_minutes > (scheme_standard_days::bigint * 1440)
        THEN FLOOR((lifecycle_minutes - (scheme_standard_days::bigint * 1440)) / 1440.0)::integer
        ELSE 0
    END AS overdue_days,
    (active_minutes / 1440)::text || ' d ' || ((active_minutes % 1440) / 60)::text || ' h' AS active_formatted,
    (GREATEST(0::bigint, lifecycle_minutes - active_minutes) / 1440)::text
        || ' d '
        || ((GREATEST(0::bigint, lifecycle_minutes - active_minutes) % 1440) / 60)::text
        || ' h' AS idle_formatted,
    (lifecycle_minutes / 1440)::text || ' d ' || ((lifecycle_minutes % 1440) / 60)::text || ' h' AS lifecycle_formatted,
    (effort_minutes / 1440)::text || ' d ' || ((effort_minutes % 1440) / 60)::text || ' h' AS effort_formatted,
    first_started_at,
    last_ended_at
FROM assignment_calc;
"""

DROP_METRIC_VIEWS_SQL = """
DROP VIEW IF EXISTS v_scheme_metrics;
DROP VIEW IF EXISTS v_scheme_stage_metrics;
"""
