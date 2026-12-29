"""FastAPI application entrypoint for Phase 1 UDS Scheme Tracking."""

from fastapi import FastAPI

from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title="UDS Phase 1 Scheme Tracking API",
    version="0.1.0",
)


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Basic liveness endpoint."""
    return {
        "status": "ok",
        "storage_timezone": settings.storage_timezone,
        "display_timezone": settings.display_timezone,
    }
