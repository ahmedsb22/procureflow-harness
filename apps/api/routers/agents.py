"""Agent Control Center: runs, traces and capability registry."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from apps.agent_worker.registry import capability_registry
from apps.api.dependencies import RequestContext, context
from apps.api.serialization import client_model

router = APIRouter(prefix="/agents", tags=["agents"])


@router.get("")
def list_runs(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    return {
        "runs": [client_model(run) for run in workspace.agent_runs],
        "capabilities": capability_registry(),
    }


@router.get("/{run_id}")
def get_run(run_id: str, ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    run = next((entry for entry in workspace.agent_runs if entry.id == run_id), None)
    if run is None:
        raise HTTPException(status_code=404, detail="Agent run not found")
    return client_model(run)
