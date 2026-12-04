"""ProcureFlow API.

Runs the deterministic financial engine, the supervised agent pipeline and the
governance services behind a typed HTTP contract. The Next.js application
consumes `/api/v1/workspace` for reads and proxies mutations to this service.
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse

from apps.api.routers import (
    admin,
    agents,
    approvals,
    audit,
    cases,
    invoices,
    o2c,
    policies,
    procurement,
)
from domain.shared.errors import DomainError
from pf_platform.database.models import Base
from pf_platform.database.repositories import WorkspaceRepository
from pf_platform.database.seed import seed
from pf_platform.database.session import SessionLocal, engine, settings
from pf_platform.observability.metrics import metrics
from pf_platform.security.rate_limit import RateLimiter


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        repository = WorkspaceRepository(session)
        if not repository.exists():
            seed(repository)
    yield


app = FastAPI(
    title="ProcureFlow Harness API",
    version="0.2.0",
    description=(
        "Governed Procure-to-Pay agent harness. Deterministic matching, versioned "
        "policy, payload-bound human approvals, idempotent settlement and a "
        "hash-chained audit ledger."
    ),
    lifespan=lifespan,
    openapi_url="/openapi.json",
    docs_url="/docs",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_rate_limiter = RateLimiter()


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    client = request.client.host if request.client else "unknown"
    if not _rate_limiter.check(client):
        metrics.inc("rate_limited_total")
        return JSONResponse(
            status_code=429,
            content={"error": "Too many requests", "code": "RATE_LIMITED"},
        )
    return await call_next(request)


@app.exception_handler(DomainError)
async def domain_error_handler(_: Request, error: DomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status,
        content={"error": error.message, "code": error.code},
    )


@app.get("/health", tags=["system"])
def health() -> dict:
    return {
        "status": "ok",
        "service": "procureflow-api",
        "environment": settings.procureflow_env,
        "database": engine.url.get_backend_name(),
    }


@app.get("/", tags=["system"])
def root() -> dict:
    return {
        "service": "ProcureFlow Harness API",
        "version": "0.2.0",
        "docs": "/docs",
        "stack": {
            "http": "FastAPI",
            "persistence": "SQLAlchemy 2 / Alembic",
            "policy": "in-process mirror of the Rego bundle",
            "workflow": "Temporal-ready (P2P, O2C, approval, reconciliation)",
            "agents": "supervised pipeline with a pluggable reasoning provider",
        },
    }


@app.get("/metrics", tags=["system"], response_class=PlainTextResponse)
def prometheus_metrics() -> str:
    metrics.inc("http_requests_total")
    return metrics.render()


for router in (
    cases.router,
    procurement.router,
    invoices.router,
    approvals.router,
    agents.router,
    audit.router,
    policies.router,
    o2c.router,
    admin.router,
):
    app.include_router(router, prefix="/api/v1")
