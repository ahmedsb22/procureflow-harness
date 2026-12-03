"""MCP gateway server.

A standalone FastAPI application that exposes the governed tool surface over the
Model Context Protocol. It is intentionally separate from the case-management
API: MCP is an interoperability mechanism, so every call is independently
authenticated, tenant-scoped, schema-validated and (for writes) authorised and
audited. The handlers reuse the same domain services as the REST API — there is
one financial engine, not two.

Run standalone:

    uvicorn apps.mcp_gateway.server:app --port 8787

Endpoints:
    GET  /mcp/health   liveness
    GET  /mcp/tools    capability discovery (name, scopes, JSON Schema)
    POST /mcp/call     { "tool": ..., "arguments": { ... } }
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from apps.api.dependencies import RequestContext, context
from apps.mcp_gateway.registry import TOOLS, describe, get_tool
from apps.mcp_gateway.schemas import CallToolRequest
from domain.shared.clock import now_iso
from domain.shared.errors import DomainError, ForbiddenError, NotFoundError
from pf_platform.database.models import Base
from pf_platform.database.repositories import WorkspaceRepository
from pf_platform.database.seed import seed
from pf_platform.database.session import SessionLocal, engine

_WRITE_ROLE = "PROCUREMENT_ADMIN"


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        repository = WorkspaceRepository(session)
        if not repository.exists():
            seed(repository)
    yield


app = FastAPI(
    title="ProcureFlow MCP Gateway",
    version="0.2.0",
    description=(
        "Scoped, tenant-isolated MCP tools over the governed P2P core. "
        "No unrestricted tools; every write is authorised and audited."
    ),
    lifespan=lifespan,
)


@app.exception_handler(DomainError)
async def domain_error_handler(_: Request, error: DomainError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status,
        content={"error": error.message, "code": error.code},
    )


@app.get("/mcp/health", tags=["mcp"])
def health() -> dict:
    return {"status": "ok", "service": "procureflow-mcp", "tools": len(TOOLS)}


@app.get("/mcp/tools", tags=["mcp"])
def list_tools() -> dict:
    return {"tools": describe(), "count": len(TOOLS)}


@app.post("/mcp/call", tags=["mcp"])
def call_tool(payload: CallToolRequest, ctx: RequestContext = Depends(context)) -> dict:
    tool = get_tool(payload.tool)
    if tool is None:
        raise NotFoundError("TOOL_NOT_FOUND", f"Unknown tool '{payload.tool}'")

    try:
        args = tool.args_model.model_validate(payload.arguments)
    except ValidationError as error:
        detail = error.errors(include_url=False)
        raise DomainError("INVALID_ARGUMENTS", str(detail), 422) from error

    workspace = ctx.repository.load()
    tenant_id = getattr(args, "tenant_id", None)
    if tenant_id != workspace.tenant.id:
        raise ForbiddenError(
            "TENANT_MISMATCH", "Tool tenant scope does not match the active tenant"
        )

    now = now_iso()

    if tool.write:
        if _WRITE_ROLE not in ctx.principal.roles:
            raise ForbiddenError(
                "INSUFFICIENT_ROLE",
                f"Role '{_WRITE_ROLE}' is required for '{tool.name}'",
            )
        result = ctx.repository.transact(lambda store: tool.handler(store, args, now))
    else:
        result = tool.handler(workspace, args, now)

    return {"tool": tool.name, "result": result}