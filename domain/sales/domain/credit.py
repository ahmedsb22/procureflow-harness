"""Deterministic credit / fraud check.

An order cannot bypass credit controls. The decision is a pure function over the
order, the customer's credit profile and the credit policy — no model judgement.
"""

from __future__ import annotations

from domain.sales.domain.model import (
    CreditDecision,
    CreditPolicy,
    CreditProfile,
    CustomerOrder,
)


def check_credit(
    order: CustomerOrder, profile: CreditProfile, policy: CreditPolicy
) -> CreditDecision:
    order.compute_total()
    available = profile.available_minor()
    reason_codes: list[str] = []

    if profile.status == "ON_HOLD":
        reason_codes.append("CUSTOMER_ON_HOLD")
    if order.total_minor > profile.limit_minor:
        reason_codes.append("ORDER_EXCEEDS_CREDIT_LIMIT")
    if order.total_minor > available:
        reason_codes.append("INSUFFICIENT_AVAILABLE_CREDIT")

    approved = not reason_codes
    status = "APPROVED" if approved else "LIMIT_EXCEEDED"
    if "CUSTOMER_ON_HOLD" in reason_codes:
        status = "ON_HOLD"

    return CreditDecision(
        approved=approved,
        status=status,  # type: ignore[arg-type]
        reason_codes=reason_codes,
        available_minor=available,
    )


def requires_approval(order: CustomerOrder, policy: CreditPolicy) -> bool:
    return order.total_minor > policy.require_approval_above_minor