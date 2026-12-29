"""Key normalization and SHA-256 hashing helpers for UDS Excel imports."""

from __future__ import annotations

import hashlib
from typing import Any


def compute_sha256(data: bytes) -> str:
    """Compute hex-encoded SHA-256 digest of uploaded file bytes."""
    return hashlib.sha256(data).hexdigest()


def normalize_key_part(value: Any) -> str:
    """
    Normalize a composite-key component (scheme_no or scheme_type) as text:
    - None -> ""
    - int / integer-valued float -> str without trailing .0
    - strip surrounding whitespace
    - strip leading Excel text-forcing apostrophe(s) (')
    - preserve leading zeros ("40" != "040")
    """
    if value is None:
        return ""
    if isinstance(value, bool):
        return str(value).strip()
    if isinstance(value, int):
        text = str(value)
    elif isinstance(value, float):
        text = str(int(value)) if value.is_integer() else str(value)
    else:
        text = str(value)

    text = text.strip()
    while text.startswith("'"):
        text = text[1:].lstrip()
    return text.strip()


def normalize_text(value: Any) -> str | None:
    """Normalize optional metadata string fields."""
    if value is None:
        return None
    text = str(value).strip()
    while text.startswith("'"):
        text = text[1:].lstrip()
    text = text.strip()
    return text or None
