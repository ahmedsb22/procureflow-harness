from __future__ import annotations

from domain.approvals.domain.binding import (
    approval_binding_hash,
    approval_is_expired,
    approval_matches_invoice,
)
from domain.shared.clock import iso_offset
from domain.shared.model import Approval, Invoice, InvoiceLine


def _invoice(version: int = 1, total_minor: int = 1_487_500) -> Invoice:
    return Invoice(
        id="inv_test",
        tenant_id="tnt_northwind",
        number="INV-2026-8852",
        supplier_id="sup_helix",
        po_id="po_0142",
        currency="EUR",
        lines=[
            InvoiceLine(
                id="lin_1",
                po_line_id="pol_220",
                description="Aluminium housing, anodized",
                quantity=200,
                unit_price_minor=5000,
            )
        ],
        net_minor=1_250_000,
        tax_rate_pct=19,
        tax_minor=237_500,
        total_minor=total_minor,
        status="PENDING_APPROVAL",
        version=version,
        source="EMAIL",
        received_at=iso_offset(hours=-5),
        due_date=iso_offset(days=25),
        extraction_confidence=0.972,
        document_ref="doc://inv-2026-8852.pdf",
    )


def _approval(invoice: Invoice, ttl_hours: int = 72) -> Approval:
    return Approval(
        id="apr_test",
        tenant_id=invoice.tenant_id,
        invoice_id=invoice.id,
        action="invoice.settle",
        payload_hash=approval_binding_hash(invoice, "2026.1"),
        policy_version="2026.1",
        amount_minor=invoice.total_minor,
        currency=invoice.currency,
        required_roles=["FINANCE_MANAGER"],
        status="PENDING",
        requested_by="governance-agent",
        requested_at=iso_offset(hours=-1),
        expires_at=iso_offset(hours=ttl_hours),
    )


def test_binding_hash_is_order_insensitive_on_lines() -> None:
    invoice = _invoice()
    reordered = _invoice()
    reordered.lines = list(reversed(reordered.lines))
    assert approval_binding_hash(invoice, "2026.1") == approval_binding_hash(reordered, "2026.1")


def test_amount_change_invalidates_approval() -> None:
    invoice = _invoice()
    approval = _approval(invoice)
    invoice.total_minor = 1_600_000
    assert approval_matches_invoice(approval, invoice) is False


def test_version_bump_invalidates_approval() -> None:
    approval = _approval(_invoice())
    assert approval_matches_invoice(approval, _invoice(version=2)) is False


def test_expired_approval_is_detected() -> None:
    invoice = _invoice()
    approval = _approval(invoice, ttl_hours=-1)
    assert approval_is_expired(approval, iso_offset()) is True
