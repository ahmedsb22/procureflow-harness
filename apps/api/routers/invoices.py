"""Invoice ingestion and case queries."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from apps.agent_worker.pipeline import run_invoice_pipeline
from apps.api.dependencies import RequestContext, context
from apps.api.schemas.contracts import IngestInvoiceRequest
from apps.api.serialization import client_model
from domain.accounts_payable.application.ingestion import (
    IngestInvoiceInput,
    IngestLineInput,
    ingest_invoice,
)
from domain.shared.clock import now_iso

router = APIRouter(prefix="/invoices", tags=["invoices"])


@router.get("")
def list_invoices(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    return {
        "invoices": [client_model(invoice) for invoice in workspace.invoices],
        "count": len(workspace.invoices),
    }


@router.get("/{invoice_id}")
def get_invoice(invoice_id: str, ctx: RequestContext = Depends(context)) -> dict:
    invoice = ctx.repository.load().invoice(invoice_id)
    if invoice is None:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return client_model(invoice)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_invoice(payload: IngestInvoiceRequest, ctx: RequestContext = Depends(context)) -> dict:
    now = now_iso()
    request = IngestInvoiceInput(
        supplier_id=payload.supplier_id,
        po_id=payload.po_id,
        number=payload.number,
        tax_rate_pct=payload.tax_rate_pct if payload.tax_rate_pct is not None else 19,
        source=payload.source,
        processed_at=now,
        lines=[
            IngestLineInput(
                po_line_id=line.po_line_id,
                quantity=line.quantity,
                unit_price_minor=line.unit_price_minor,
            )
            for line in payload.lines
        ],
    )

    def operation(workspace):
        invoice = ingest_invoice(workspace, request)
        run = run_invoice_pipeline(workspace, invoice, now=now)
        approval = next(
            (
                entry
                for entry in workspace.approvals
                if entry.invoice_id == invoice.id and entry.status == "PENDING"
            ),
            None,
        )
        return invoice, run, approval

    invoice, run, approval = ctx.repository.transact(operation)

    return {
        "invoiceId": invoice.id,
        "invoiceNumber": invoice.number,
        "status": invoice.status,
        "matchStatus": invoice.match.status if invoice.match else None,
        "policyOutcome": invoice.policy.outcome if invoice.policy else None,
        "runStatus": run.status,
        "approvalId": approval.id if approval else None,
    }
