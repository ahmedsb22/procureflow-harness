"""Administrative endpoints for the reference deployment."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status

from apps.api.dependencies import RequestContext, context
from apps.api.serialization import workspace_snapshot
from pf_platform.database.seed import seed

router = APIRouter(tags=["admin"])


@router.get("/workspace")
def workspace(ctx: RequestContext = Depends(context)) -> dict:
    return workspace_snapshot(ctx.repository.load())


@router.post("/demo/reset", status_code=status.HTTP_200_OK)
def reset_demo(ctx: RequestContext = Depends(context)) -> dict:
    workspace = seed(ctx.repository)
    return {
        "reset": True,
        "invoices": len(workspace.invoices),
        "auditEvents": len(workspace.audit_events),
    }
