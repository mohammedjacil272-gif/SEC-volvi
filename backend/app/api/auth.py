"""Authentication endpoints: POST /auth/login and GET /auth/me."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.schemas import LoginRequest, TokenResponse, UserResponse
from app.audit.writer import record_audit_event
from app.core.security import create_access_token, verify_password
from app.core.time_utils import format_riyadh
from app.db.models import Contractor, User
from app.db.session import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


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
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate with username + password (Argon2id) and issue a JWT."""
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
