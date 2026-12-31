"""FastAPI application entrypoint for Phase 1 UDS Scheme Tracking."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.admin import router as admin_router
from app.api.auth import router as auth_router
from app.api.corrections import router as corrections_router
from app.api.imports import router as imports_router
from app.api.metrics import router as metrics_router
from app.api.schemes import router as schemes_router
from app.api.stages import router as stages_router
from app.core.config import get_settings, validate_jwt_secret

logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    settings = get_settings()
    validate_jwt_secret(settings.app_env, settings.jwt_secret_key)

    allowed_origins = list(settings.cors_allowed_origins)
    allowed_origins_set = set(allowed_origins)

    application = FastAPI(
        title="UDS Phase 1 Scheme Tracking API",
        version="0.1.0",
        description="Member 2 REST API layer for FR-1..FR-6, RBAC, audit trail, and analytics.",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        """Return a clean JSON 500 response while preserving CORS headers for allowed origins."""
        logger.exception(
            "Unhandled exception on %s %s",
            request.method,
            request.url.path,
            exc_info=exc,
        )
        headers: dict[str, str] = {}
        origin = request.headers.get("origin")
        if origin and origin in allowed_origins_set:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Access-Control-Allow-Credentials"] = "true"
            headers["Vary"] = "Origin"
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error"},
            headers=headers,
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
