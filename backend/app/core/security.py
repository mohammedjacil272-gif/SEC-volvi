"""Password hashing and RBAC role constants."""

from enum import StrEnum
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

_password_hasher = PasswordHasher()


class UserRole(StrEnum):
    """Phase 1 RBAC roles."""

    ADMIN = "ADMIN"
    IMPORT_OPERATOR = "IMPORT_OPERATOR"
    CLIENT_SUPERVISOR = "CLIENT_SUPERVISOR"
    CONTRACTOR_USER = "CONTRACTOR_USER"
    CONTRACTOR_SUPERVISOR = "CONTRACTOR_SUPERVISOR"
    VIEWER = "VIEWER"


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
