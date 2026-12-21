from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.api.v1.router import api_v1_router
from app.core.config import SYNTHETIC_DISCLAIMER, SYNTHETIC_PROVENANCE, settings
from app.core.errors import NexusDomainError
from app.data.repository import load_repository


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    network_id: str
    node_count: int
    edge_count: int
    data_provenance: str
    disclaimer: str


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Research-grade FastAPI mathematical backend for NEXUS-X: uncovering hidden "
            "interdependencies and cascading risk in synthetic metro-like networks. "
            + SYNTHETIC_DISCLAIMER
        ),
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.exception_handler(NexusDomainError)
    async def domain_error_handler(_request: Request, exc: NexusDomainError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                },
                "data_provenance": SYNTHETIC_PROVENANCE,
                "disclaimer": SYNTHETIC_DISCLAIMER,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = [
            {
                "loc": [str(p) for p in err.get("loc", ())],
                "msg": err.get("msg", "Invalid input"),
                "type": err.get("type", "value_error"),
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "validation_error",
                    "message": "Request payload failed schema validation.",
                    "details": {"errors": errors},
                },
                "data_provenance": SYNTHETIC_PROVENANCE,
                "disclaimer": SYNTHETIC_DISCLAIMER,
            },
        )

    @app.get("/health", response_model=HealthResponse, tags=["System"], summary="Service health check")
    def health_check() -> HealthResponse:
        repo = load_repository()
        return HealthResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            network_id=repo.network_id,
            node_count=len(repo.graph.nodes),
            edge_count=len(repo.graph.edges),
            data_provenance=SYNTHETIC_PROVENANCE,
            disclaimer=SYNTHETIC_DISCLAIMER,
        )

    app.include_router(api_v1_router, prefix=settings.api_prefix)
    return app


app = create_app()
