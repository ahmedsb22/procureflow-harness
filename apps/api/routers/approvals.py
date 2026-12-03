"""Approval center."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from apps.api.dependencies import RequestContext, context
from apps.api.schemas.contracts import DecideApprovalRequest
from apps.api.serialization import client_model
from domain.approvals.application.decisions import decide_approval
from domain.shared.clock import now_iso
from pf_platform.security.authorization import require_any_role

router = APIRouter(prefix="/approvals", tags=["approvals"])


@router.get("")
def list_approvals(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    approvals = [
        {**client_model(approval), "invoice": client_model(invoice)}
        for approval in workspace.approvals
        for invoice in [workspace.invoice(approval.invoice_id)]
        if invoice is not None
    ]
    return {"approvals": approvals, "count": len(approvals)}


@router.post("/{approval_id}/decide")
def decide(
    approval_id: str,
    payload: DecideApprovalRequest,
    ctx: RequestContext = Depends(context),
) -> dict:
    workspace = ctx.repository.load()
    approval = workspace.approval(approval_id)
    if approval is None:
        raise HTTPException(status_code=404, detail="Approval request not found")

    require_any_role(ctx.principal, approval.required_roles)

    now = now_iso()

    def operation(store):
        return decide_approval(
            store,
            approval_id,
            decision=payload.decision,
            actor=ctx.principal.actor,
            comment=payload.comment,
            now=now,
        )

    result = ctx.repository.transact(operation)

    return {
        "approvalId": result.approval.id,
        "approvalStatus": result.approval.status,
        "invoiceStatus": result.invoice.status,
        "paymentId": result.payment.id if result.payment else None,
        "paymentReference": result.payment.reference if result.payment else None,
    }
