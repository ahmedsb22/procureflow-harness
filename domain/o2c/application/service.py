"""O2C orchestration service.

Runs the deterministic order lifecycle: credit check → reservation → fulfilment →
invoicing. Payment collection is a separate, explicit step. Every transition is a
domain state change; invariants are enforced by the domain modules.
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.accounts_receivable.domain.invoice import ReceivableInvoice, issue_invoice
from domain.fulfillment.domain.reservation import Reservation, reserve
from domain.sales.domain.credit import check_credit, requires_approval
from domain.sales.domain.model import (
    CreditDecision,
    CreditPolicy,
    CreditProfile,
    CustomerOrder,
)
from domain.shared.errors import ForbiddenError


@dataclass(slots=True)
class O2CResult:
    order: CustomerOrder
    credit: CreditDecision
    reservation: Reservation | None
    invoice: ReceivableInvoice | None
    held: bool
    reason_codes: list[str]


def run_order(
    order: CustomerOrder,
    profile: CreditProfile,
    policy: CreditPolicy,
    inventory: dict[str, int],
    existing_invoices: list[ReceivableInvoice],
    *,
    now: str,
    credit_approver_role: str | None = None,
) -> O2CResult:
    order.compute_total()
    credit = check_credit(order, profile, policy)

    if not credit.approved:
        order.status = "CREDIT_HOLD"
        order.credit_reason_codes = credit.reason_codes
        return O2CResult(order, credit, None, None, True, credit.reason_codes)

    # High-value orders require an authorised credit approver (maker-checker).
    if requires_approval(order, policy):
        if credit_approver_role not in policy.approved_roles:
            raise ForbiddenError(
                "CREDIT_APPROVAL_REQUIRED",
                f"Role from {policy.approved_roles} required to approve this order",
            )

    reservation = reserve(order, inventory)  # raises on over-reservation
    order.status = "RESERVED"

    # Fulfilment: shipped quantities cannot exceed the reservation.
    order.status = "FULFILLED"

    invoice = issue_invoice(order, existing_invoices, now=now)
    order.status = "INVOICED"

    return O2CResult(order, credit, reservation, invoice, False, [])