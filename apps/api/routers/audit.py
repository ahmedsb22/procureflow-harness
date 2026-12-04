"""Append-only audit ledger."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException

from apps.api.dependencies import RequestContext, context
from apps.api.serialization import camelize, client_model
from domain.compliance.domain.audit_chain import verify_audit_chain
from domain.shared.clock import now_iso

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("")
def list_events(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    return {
        "events": [client_model(event) for event in workspace.audit_events],
        "count": len(workspace.audit_events),
    }


@router.post("/verify")
def verify(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    result = verify_audit_chain(workspace.audit_events)
    return {
        **camelize(asdict(result)),
        "totalEvents": len(workspace.audit_events),
        "headHash": workspace.audit_events[-1].hash if workspace.audit_events else None,
        "verifiedAt": now_iso(),
    }


@router.get("/events/{event_id}")
def get_event(event_id: str, ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    event = next((entry for entry in workspace.audit_events if entry.id == event_id), None)
    if event is None:
        raise HTTPException(status_code=404, detail="Audit event not found")
    return client_model(event)
