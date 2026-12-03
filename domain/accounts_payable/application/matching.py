"""Assemble a deterministic three-way match for an invoice case."""

from __future__ import annotations

from domain.accounts_payable.domain.reconciliation import (
    ReconcileInput,
    ReconcileInputLine,
    reconcile,
)
from domain.shared.model import Invoice, MatchResult, Workspace


def build_match(workspace: Workspace, invoice: Invoice, tolerance_pct: float) -> MatchResult:
    purchase_order = workspace.purchase_order(invoice.po_id)
    if purchase_order is None or purchase_order.tenant_id != invoice.tenant_id:
        raise LookupError(
            f"Purchase order {invoice.po_id} not found for invoice {invoice.id}"
        )

    received_by_line: dict[str, int] = {}
    for receipt in workspace.receipts_for(purchase_order.id):
        for line in receipt.lines:
            received_by_line[line.po_line_id] = (
                received_by_line.get(line.po_line_id, 0) + line.quantity
            )

    po_lines = {line.id: line for line in purchase_order.lines}
    lines = []
    for invoice_line in invoice.lines:
        po_line = po_lines.get(invoice_line.po_line_id)
        lines.append(
            ReconcileInputLine(
                po_line_id=invoice_line.po_line_id,
                sku=po_line.sku if po_line else "UNKNOWN",
                description=po_line.description if po_line else invoice_line.description,
                po_quantity=po_line.quantity if po_line else 0,
                received_quantity=received_by_line.get(invoice_line.po_line_id, 0),
                invoiced_quantity=invoice_line.quantity,
                po_unit_price_minor=po_line.unit_price_minor if po_line else 0,
                invoice_unit_price_minor=invoice_line.unit_price_minor,
            )
        )

    return reconcile(
        ReconcileInput(
            currency=invoice.currency,
            po_currency=purchase_order.currency,
            tolerance_pct=tolerance_pct,
            lines=lines,
        )
    )
