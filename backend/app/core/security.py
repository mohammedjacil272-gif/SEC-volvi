"""Password hashing, JWT token helpers, and RBAC role constants."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from enum import StrEnum
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from app.core.config import get_settings

_password_hasher = PasswordHasher()


class UserRole(StrEnum):
    """Phase 1 RBAC roles."""

    ADMIN = "ADMIN"
    IMPORT_OPERATOR = "IMPORT_OPERATOR"
    CLIENT_SUPERVISOR = "CLIENT_SUPERVISOR"
    CONTRACTOR_USER = "CONTRACTOR_USER"
    CONTRACTOR_SUPERVISOR = "CONTRACTOR_SUPERVISOR"
    VIEWER = "VIEWER"


GLOBAL_ROLES: frozenset[str] = frozenset(
    {
        UserRole.ADMIN.value,
        UserRole.IMPORT_OPERATOR.value,
        UserRole.CLIENT_SUPERVISOR.value,
        UserRole.VIEWER.value,
    }
)

CONTRACTOR_ROLES: frozenset[str] = frozenset(
    {
        UserRole.CONTRACTOR_USER.value,
        UserRole.CONTRACTOR_SUPERVISOR.value,
    }
)


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2 hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except VerifyMismatchError:
        return False


def assert_contractor_scope(
    actor_role: str,
    actor_contractor_id: str | None,
    target_contractor_id: str | None,
) -> None:
    """Enforce AC-13 cross-contractor isolation (raises PermissionError for 403)."""
    if actor_role in (UserRole.CONTRACTOR_USER, UserRole.CONTRACTOR_SUPERVISOR):
        if not actor_contractor_id or str(actor_contractor_id) != str(target_contractor_id):
            raise PermissionError("Forbidden: cross-contractor access is not permitted")


def _get_jwt_secret() -> str:
    settings = get_settings()
    secret = (settings.jwt_secret_key or "").strip()
    if not secret:
        raise RuntimeError("JWT_SECRET_KEY is not configured")
    if settings.app_env.lower() == "production" and secret == "CHANGE_ME_BEFORE_PRODUCTION":
        raise RuntimeError("JWT_SECRET_KEY must be replaced in production")
    return secret


def create_access_token(
    *,
    subject: str,
    username: str,
    role: str,
    contractor_id: str | None = None,
    expires_minutes: int | None = None,
) -> tuple[str, datetime]:
    """Create a signed JWT access token and return (token, expires_at_utc)."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    ttl = expires_minutes if expires_minutes is not None else settings.jwt_expire_minutes
    expires_at = now + timedelta(minutes=ttl)

    payload: dict[str, Any] = {
        "sub": subject,
        "username": username,
        "role": role,
        "contractor_id": contractor_id,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(payload, _get_jwt_secret(), algorithm=settings.jwt_algorithm)
    return token, expires_at


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a signed JWT access token."""
    settings = get_settings()
    return jwt.decode(
        token,
        _get_jwt_secret(),
        algorithms=[settings.jwt_algorithm],
        options={"require": ["sub", "exp"]},
    )
