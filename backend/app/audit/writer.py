"""Append-only audit log writer. Never emits UPDATE or DELETE."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.time_utils import ensure_utc, utc_now_minute
from app.db.models import AuditLog, User


def record_audit_event(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: str | uuid.UUID,
    actor: User | None = None,
    scheme_id: uuid.UUID | None = None,
    assignment_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
    occurred_at: datetime | None = None,
) -> AuditLog:
    """Append an immutable audit_log entry."""
    entry = AuditLog(
        occurred_at=ensure_utc(occurred_at) if occurred_at else utc_now_minute(),
        actor_user_id=actor.id if actor else None,
        actor_username=actor.username if actor else "system",
        actor_role=actor.role if actor else "SYSTEM",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        scheme_id=scheme_id,
        assignment_id=assignment_id,
        details=details or {},
    )
    db.add(entry)
    return entry
