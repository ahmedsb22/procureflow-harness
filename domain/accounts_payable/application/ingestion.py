"""Invoice ingestion: validation, normalization and duplicate registration.

This service creates the invoice case and its `invoice.received` evidence. The
supervised pipeline is invoked by the caller (API or workflow worker) so the
ingestion boundary stays independent of agent orchestration.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from domain.compliance.application.audit_log import record_audit
from domain.shared.errors import DomainError, NotFoundError
from domain.shared.ids import new_id
from domain.shared.model import Invoice, InvoiceLine, InvoiceSource, Workspace


@dataclass(slots=True)
class IngestLineInput:
    po_line_id: str
    quantity: int
    unit_price_minor: int


@dataclass(slots=True)
class IngestInvoiceInput:
    supplier_id: str
    po_id: str
    number: str
    lines: list[IngestLineInput]
    tax_rate_pct: float = 19
    source: InvoiceSource = "MANUAL"
    received_at: str | None = None
    processed_at: str | None = None


def _normalize_number(value: str) -> str:
    return re.sub(r"\s+", "", value.strip().upper())


def _round_half_up(value: float) -> int:
    return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def ingest_invoice(workspace: Workspace, payload: IngestInvoiceInput) -> Invoice:
    now = payload.processed_at or datetime.now(UTC).isoformat(timespec="milliseconds").replace(
        "+00:00", "Z"
    )
    received_at = payload.received_at or now

    supplier = workspace.supplier(payload.supplier_id)
    if supplier is None or supplier.tenant_id != workspace.tenant.id:
        raise NotFoundError("SUPPLIER_NOT_FOUND", "Supplier not found in tenant")

    purchase_order = workspace.purchase_order(payload.po_id)
    if purchase_order is None or purchase_order.tenant_id != workspace.tenant.id:
        raise NotFoundError("PO_NOT_FOUND", "Purchase order not found")
    if purchase_order.supplier_id != supplier.id:
        raise DomainError(
            "PO_SUPPLIER_MISMATCH",
            "Purchase order belongs to a different supplier",
            422,
        )

    number = payload.number.strip()
    if len(number) < 3:
        raise DomainError("INVALID_NUMBER", "Invoice number is too short", 422)
    if not payload.lines:
        raise DomainError("NO_LINES", "At least one invoice line is required", 422)

    po_lines = {line.id: line for line in purchase_order.lines}
    invoice_lines: list[InvoiceLine] = []
    for line in payload.lines:
        po_line = po_lines.get(line.po_line_id)
        if po_line is None:
            raise DomainError(
                "UNKNOWN_PO_LINE",
                f"Line {line.po_line_id} does not exist on {purchase_order.number}",
                422,
            )
        if not isinstance(line.quantity, int) or line.quantity <= 0:
            raise DomainError(
                "INVALID_QUANTITY", "Invoice quantities must be positive integers", 422
            )
        if not isinstance(line.unit_price_minor, int) or line.unit_price_minor <= 0:
            raise DomainError(
                "INVALID_PRICE",
                "Unit prices must be positive integer minor units",
                422,
            )
        invoice_lines.append(
            InvoiceLine(
                id=new_id("lin"),
                po_line_id=po_line.id,
                description=po_line.description,
                quantity=line.quantity,
                unit_price_minor=line.unit_price_minor,
            )
        )

    normalized = _normalize_number(number)
    duplicate = next(
        (
            candidate
            for candidate in workspace.invoices
            if candidate.tenant_id == workspace.tenant.id
            and candidate.supplier_id == supplier.id
            and _normalize_number(candidate.number) == normalized
        ),
        None,
    )

    net_minor = sum(line.quantity * line.unit_price_minor for line in invoice_lines)
    tax_rate = payload.tax_rate_pct
    tax_minor = _round_half_up(net_minor * tax_rate / 100)

    received_moment = datetime.fromisoformat(received_at.replace("Z", "+00:00"))
    due_date = (received_moment.astimezone(UTC) + timedelta(days=supplier.payment_terms_days))
    due_date_iso = due_date.isoformat(timespec="milliseconds").replace("+00:00", "Z")

    invoice = Invoice(
        id=new_id("inv"),
        tenant_id=workspace.tenant.id,
        number=number,
        supplier_id=supplier.id,
        po_id=purchase_order.id,
        currency=purchase_order.currency,
        lines=invoice_lines,
        net_minor=net_minor,
        tax_rate_pct=tax_rate,
        tax_minor=tax_minor,
        total_minor=net_minor + tax_minor,
        status="PROCESSING",
        version=1,
        source=payload.source,
        received_at=received_at,
        due_date=due_date_iso,
        extraction_confidence=1.0 if payload.source == "MANUAL" else 0.972,
        document_ref=f"doc://{number.lower()}.pdf",
        duplicate_of=duplicate.id if duplicate else None,
    )
    workspace.invoices.append(invoice)

    record_audit(
        workspace,
        case_id=invoice.id,
        type="invoice.received",
        actor_type="SYSTEM",
        actor_id="ingress-api",
        summary=f"Invoice {invoice.number} received via {invoice.source.lower()}",
        payload={
            "invoiceId": invoice.id,
            "invoiceNumber": invoice.number,
            "supplierId": invoice.supplier_id,
            "purchaseOrderId": invoice.po_id,
            "netMinor": invoice.net_minor,
            "totalMinor": invoice.total_minor,
            "currency": invoice.currency,
            "duplicateOf": invoice.duplicate_of,
            "documentRef": invoice.document_ref,
        },
        created_at=received_at,
    )

    return invoice
