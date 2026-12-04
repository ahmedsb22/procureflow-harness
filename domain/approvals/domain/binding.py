"""Approvals are cryptographically bound to the transaction they authorise.

If the invoice changes (amount, lines, supplier, version) the stored hash no
longer matches, and the approval is invalidated at execution time. An approval
can never be replayed onto modified financial data.
"""

from __future__ import annotations

from dataclasses import asdict
from datetime import datetime

from domain.shared.hashing import hash_payload
from domain.shared.model import Approval, Invoice


def approval_binding_hash(invoice: Invoice, policy_version: str) -> str:
    lines = sorted(
        (
            {
                "poLineId": line.po_line_id,
                "quantity": line.quantity,
                "unitPriceMinor": line.unit_price_minor,
            }
            for line in invoice.lines
        ),
        key=lambda line: line["poLineId"],
    )
    return hash_payload(
        {
            "action": "invoice.settle",
            "invoiceId": invoice.id,
            "invoiceVersion": invoice.version,
            "invoiceNumber": invoice.number,
            "tenantId": invoice.tenant_id,
            "supplierId": invoice.supplier_id,
            "poId": invoice.po_id,
            "currency": invoice.currency,
            "amountMinor": invoice.total_minor,
            "lines": lines,
            "policyVersion": policy_version,
        }
    )


def approval_is_expired(approval: Approval, now: str) -> bool:
    expires = datetime.fromisoformat(approval.expires_at.replace("Z", "+00:00"))
    moment = datetime.fromisoformat(now.replace("Z", "+00:00"))
    return expires <= moment


def approval_matches_invoice(approval: Approval, invoice: Invoice) -> bool:
    return approval.payload_hash == approval_binding_hash(invoice, approval.policy_version)


def invoice_fingerprint(invoice: Invoice) -> str:
    """Short digest of the financial payload, used in receipts."""
    return hash_payload(
        {
            "id": invoice.id,
            "version": invoice.version,
            "totalMinor": invoice.total_minor,
            "lines": [asdict(line) for line in invoice.lines],
        }
    )
