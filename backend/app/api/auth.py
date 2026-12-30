"""Authentication endpoints: POST /auth/login and GET /auth/me."""

from __future__ import annotations

from collections import defaultdict, deque
import threading
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.schemas import LoginRequest, TokenResponse, UserResponse
from app.audit.writer import record_audit_event
from app.core.config import get_settings
from app.core.security import create_access_token, verify_password
from app.core.time_utils import format_riyadh
from app.db.models import Contractor, User
from app.db.session import get_db

router = APIRouter(prefix="/auth", tags=["auth"])

_rate_limit_lock = threading.Lock()
_login_attempts: dict[str, deque[float]] = defaultdict(deque)


def reset_login_rate_limiter() -> None:
    """Clear in-memory login rate-limit buckets (for tests)."""
    with _rate_limit_lock:
        _login_attempts.clear()


def _check_login_rate_limit(client_key: str) -> None:
    settings = get_settings()
    if not settings.login_rate_limit_enabled:
        return
    max_attempts = max(1, settings.login_rate_limit_max_attempts)
    window = max(1, settings.login_rate_limit_window_seconds)
    now = time.monotonic()

    with _rate_limit_lock:
        bucket = _login_attempts[client_key]
        while bucket and now - bucket[0] >= window:
            bucket.popleft()
        if len(bucket) >= max_attempts:
            retry_after = max(1, int(window - (now - bucket[0])))
            raise HTTPException(
                status_code=429,
                detail="Too many login attempts; please try again later",
                headers={"Retry-After": str(retry_after)},
            )
        bucket.append(now)


def _serialize_user(db: Session, user: User) -> UserResponse:
    contractor_code = None
    if user.contractor_id is not None:
        contractor = db.get(Contractor, user.contractor_id)
        contractor_code = contractor.code if contractor else None
    return UserResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        contractor_id=user.contractor_id,
        contractor_code=contractor_code,
        is_active=user.is_active,
    )


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate with username + password (Argon2id) and issue a JWT."""
    client_host = request.client.host if request.client else "unknown"
    _check_login_rate_limit(f"{client_host}:{payload.username}")
    user = db.scalar(select(User).where(User.username == payload.username))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token, expires_at = create_access_token(
        subject=str(user.id),
        username=user.username,
        role=user.role,
        contractor_id=str(user.contractor_id) if user.contractor_id else None,
    )
    record_audit_event(
        db,
        action="AUTH_LOGIN",
        entity_type="user",
        entity_id=user.id,
        actor=user,
        details={"username": user.username, "role": user.role},
    )
    db.commit()

    return TokenResponse(
        access_token=token,
        expires_at=expires_at,
        expires_at_riyadh=format_riyadh(expires_at) or "",
        user=_serialize_user(db, user),
    )


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Return the currently authenticated user profile."""
    return _serialize_user(db, current_user)
