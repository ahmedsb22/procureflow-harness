from __future__ import annotations

import pytest

from domain.accounts_receivable.domain.invoice import record_payment
from domain.o2c.application.service import run_order
from domain.sales.domain.credit import check_credit
from domain.sales.domain.model import (
    CreditPolicy,
    CreditProfile,
    CustomerOrder,
    OrderLine,
)
from domain.shared.errors import ConflictError, ForbiddenError

NOW = "2026-01-01T00:00:00Z"


def _order(total_sku_qty: int = 10) -> CustomerOrder:
    return CustomerOrder(
        id="ord_1",
        tenant_id="t1",
        customer_id="cus_1",
        currency="EUR",
        lines=[OrderLine("SKU-1", "Widget", total_sku_qty, 1000)],
    )


def _profile(limit: int = 100_000, outstanding: int = 0) -> CreditProfile:
    return CreditProfile(customer_id="cus_1", limit_minor=limit, outstanding_minor=outstanding)


def _policy(approval_above: int = 50_000) -> CreditPolicy:
    return CreditPolicy(
        require_approval_above_minor=approval_above, approved_roles=["CREDIT_MANAGER"]
    )


def test_successful_order_lifecycle():
    order = _order()
    invoices: list = []
    result = run_order(order, _profile(), _policy(), {"SKU-1": 100}, invoices, now=NOW)
    assert result.held is False
    assert order.status == "INVOICED"
    assert result.invoice is not None
    assert result.invoice.amount_minor == 10_000

    paid = record_payment(result.invoice, amount_minor=10_000, bank_reference="BANK-1")
    assert paid.status == "PAID"

    # Idempotent payment and invoicing.
    again = record_payment(result.invoice, amount_minor=10_000, bank_reference="BANK-1")
    assert again.status == "PAID"
    assert len(invoices) == 1


def test_credit_limit_exceeded_holds_order():
    order = _order()
    result = run_order(order, _profile(limit=5_000), _policy(), {"SKU-1": 100}, [], now=NOW)
    assert result.held is True
    assert order.status == "CREDIT_HOLD"
    assert "ORDER_EXCEEDS_CREDIT_LIMIT" in order.credit_reason_codes
    assert result.invoice is None


def test_over_reservation_is_rejected():
    order = _order()
    with pytest.raises(ConflictError) as exc:
        run_order(order, _profile(), _policy(), {"SKU-1": 5}, [], now=NOW)
    assert exc.value.code == "INSUFFICIENT_INVENTORY"


def test_high_value_requires_credit_approver():
    order = _order()
    with pytest.raises(ForbiddenError) as exc:
        run_order(order, _profile(), _policy(approval_above=1_000), {"SKU-1": 100}, [], now=NOW)
    assert exc.value.code == "CREDIT_APPROVAL_REQUIRED"

    order2 = _order()
    result = run_order(
        order2,
        _profile(),
        _policy(approval_above=1_000),
        {"SKU-1": 100},
        [],
        now=NOW,
        credit_approver_role="CREDIT_MANAGER",
    )
    assert result.held is False


def test_payment_requires_bank_reference():
    order = _order()
    result = run_order(order, _profile(), _policy(), {"SKU-1": 100}, [], now=NOW)
    with pytest.raises(ConflictError) as exc:
        record_payment(result.invoice, amount_minor=10_000, bank_reference="")
    assert exc.value.code == "BANK_REFERENCE_REQUIRED"


def test_credit_check_is_pure():
    order = _order()
    decision = check_credit(order, _profile(limit=5_000), _policy())
    assert decision.approved is False
    assert decision.available_minor == 5_000