"""Accounts-receivable: customer invoice and payment collection.

An invoice cannot be issued twice for the same order version, and a payment cannot
be recorded without a matching bank reconciliation reference.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from domain.sales.domain.model import CustomerOrder
from domain.shared.errors import ConflictError
from domain.shared.ids import new_id

InvoiceStatus = Literal["ISSUED", "PAID"]


@dataclass(slots=True)
class ReceivableInvoice:
    id: str
    tenant_id: str
    order_id: str
    order_version: int
    amount_minor: int
    currency: str
    status: InvoiceStatus
    idempotency_key: str
    bank_reference: str | None = None


def issue_invoice(
    order: CustomerOrder, existing: list[ReceivableInvoice], *, now: str
) -> ReceivableInvoice:
    key = f"o2c-invoice:{order.id}:v{order.version}"
    for invoice in existing:
        if invoice.idempotency_key == key:
            return invoice  # idempotent: never issue twice
    order.compute_total()
    invoice = ReceivableInvoice(
        id=new_id("rcv"),
        tenant_id=order.tenant_id,
        order_id=order.id,
        order_version=order.version,
        amount_minor=order.total_minor,
        currency=order.currency,
        status="ISSUED",
        idempotency_key=key,
    )
    existing.append(invoice)
    return invoice


def record_payment(
    invoice: ReceivableInvoice, *, amount_minor: int, bank_reference: str
) -> ReceivableInvoice:
    if not bank_reference:
        raise ConflictError(
            "BANK_REFERENCE_REQUIRED", "A bank reconciliation reference is required"
        )
    if invoice.status == "PAID":
        return invoice  # idempotent
    if amount_minor != invoice.amount_minor:
        raise ConflictError(
            "PAYMENT_AMOUNT_MISMATCH",
            f"Expected {invoice.amount_minor}, received {amount_minor}",
        )
    invoice.status = "PAID"
    invoice.bank_reference = bank_reference
    return invoice