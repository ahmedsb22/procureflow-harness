"""Case queue and executive metrics."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from apps.api.dependencies import RequestContext, context
from apps.api.serialization import client_model

router = APIRouter(prefix="/cases", tags=["cases"])


@router.get("")
def list_cases(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    pending = [invoice for invoice in workspace.invoices if invoice.status == "PENDING_APPROVAL"]
    paid = [invoice for invoice in workspace.invoices if invoice.status == "PAID"]
    blocked = [invoice for invoice in workspace.invoices if invoice.status == "BLOCKED"]
    settled_without_human = [
        invoice for invoice in paid if invoice.policy and invoice.policy.outcome == "ALLOW"
    ]
    total_cases = len(workspace.invoices) or 1

    return {
        "cases": [client_model(invoice) for invoice in workspace.invoices],
        "kpis": {
            "caseCount": len(workspace.invoices),
            "pendingApprovals": len(pending),
            "blockedCases": len(blocked),
            "pendingExposureMinor": sum(invoice.total_minor for invoice in pending),
            "settledMinor": sum(payment.amount_minor for payment in workspace.payments),
            "straightThroughPct": round(len(settled_without_human) / total_cases * 100, 1),
        },
    }
