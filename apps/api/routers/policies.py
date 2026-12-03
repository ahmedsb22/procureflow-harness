"""Policy registry and read-only simulator."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException

from apps.api.dependencies import RequestContext, context
from apps.api.schemas.contracts import SimulatePolicyRequest
from apps.api.serialization import camelize, client_model
from pf_platform.policies.evaluator import PolicyContext, evaluate_invoice_policy

router = APIRouter(prefix="/policies", tags=["policies"])


@router.get("")
def list_policies(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    return {
        "policies": [client_model(record) for record in workspace.policies],
        "activeVersion": next(
            (record.version for record in workspace.policies if record.status == "ACTIVE"),
            None,
        ),
    }


@router.post("/simulate")
def simulate(payload: SimulatePolicyRequest, ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    invoice = workspace.invoice(payload.invoice_id)
    if invoice is None or invoice.match is None:
        raise HTTPException(status_code=404, detail="Case is not ready for simulation")
    supplier = workspace.supplier(invoice.supplier_id)
    purchase_order = workspace.purchase_order(invoice.po_id)
    if supplier is None or purchase_order is None:
        raise HTTPException(status_code=409, detail="Case references missing master data")

    config = workspace.active_policy()
    decision = evaluate_invoice_policy(
        PolicyContext(
            supplier_status=supplier.status,
            supplier_contract_expires_at=supplier.contract_expires_at,
            duplicate_of=invoice.duplicate_of,
            currency=invoice.currency,
            po_currency=purchase_order.currency,
            amount_minor=payload.amount_minor or invoice.total_minor,
            match=invoice.match,
            now=invoice.received_at,
        ),
        config,
    )
    return {
        "invoiceId": invoice.id,
        "invoiceNumber": invoice.number,
        "amountMinor": payload.amount_minor or invoice.total_minor,
        "match": camelize(asdict(invoice.match)),
        "decision": camelize(asdict(decision)),
        "readOnly": True,
    }
