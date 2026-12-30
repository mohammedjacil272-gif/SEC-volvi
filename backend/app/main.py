"""FastAPI application entrypoint for Phase 1 UDS Scheme Tracking."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.admin import router as admin_router
from app.api.auth import router as auth_router
from app.api.corrections import router as corrections_router
from app.api.imports import router as imports_router
from app.api.metrics import router as metrics_router
from app.api.schemes import router as schemes_router
from app.api.stages import router as stages_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="UDS Phase 1 Scheme Tracking API",
        version="0.1.0",
        description="Member 2 REST API layer for FR-1..FR-6, RBAC, audit trail, and analytics.",
    )

    if settings.app_env.lower() != "production":
        application.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @application.get("/health", tags=["health"])
    def health_check() -> dict[str, str]:
        """Basic liveness endpoint."""
        return {
            "status": "ok",
            "storage_timezone": settings.storage_timezone,
            "display_timezone": settings.display_timezone,
        }

    application.include_router(auth_router)
    application.include_router(imports_router)
    application.include_router(schemes_router)
    application.include_router(stages_router)
    application.include_router(corrections_router)
    application.include_router(metrics_router)
    application.include_router(admin_router)
    return application


app = create_app()
