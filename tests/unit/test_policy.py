from __future__ import annotations

from domain.accounts_payable.domain.reconciliation import (
    ReconcileInput,
    ReconcileInputLine,
    reconcile,
)
from domain.shared.model import PolicyConfig
from domain.shared.clock import iso_offset
from pf_platform.policies.evaluator import PolicyContext, evaluate_invoice_policy


def _config(**overrides) -> PolicyConfig:
    base = dict(
        version="2026.1",
        effective_from=iso_offset(days=-45),
        auto_approve_cap_minor=1_500_000,
        manager_approval_threshold_minor=2_500_000,
        exec_approval_threshold_minor=25_000_000,
        price_tolerance_pct=2,
        allowed_currencies=["EUR", "USD", "GBP"],
        require_approved_supplier=True,
        require_valid_contract=True,
        duplicate_window_days=180,
        approval_ttl_hours=72,
    )
    base.update(overrides)
    return PolicyConfig(**base)  # type: ignore[arg-type]


def _match(*, expected=1_100_000, invoiced=1_250_000, status=None):
    quantity = 100
    po_price = expected // quantity
    invoice_price = invoiced // quantity
    return reconcile(
        ReconcileInput(
            currency="EUR",
            po_currency="EUR",
            tolerance_pct=2,
            lines=[
                ReconcileInputLine(
                    po_line_id="pol_1",
                    sku="SKU-1",
                    description="Widget",
                    po_quantity=quantity,
                    received_quantity=quantity,
                    invoiced_quantity=quantity,
                    po_unit_price_minor=po_price,
                    invoice_unit_price_minor=invoice_price,
                )
            ],
        )
    )


def _context(**overrides) -> PolicyContext:
    base = dict(
        supplier_status="APPROVED",
        supplier_contract_expires_at=iso_offset(days=300),
        duplicate_of=None,
        currency="EUR",
        po_currency="EUR",
        amount_minor=1_000_000,
        match=_match(),
        now=iso_offset(),
    )
    base.update(overrides)
    return PolicyContext(**base)  # type: ignore[arg-type]


def test_clean_invoice_within_cap_is_allowed() -> None:
    decision = evaluate_invoice_policy(
        _context(match=_match(expected=1_000_000, invoiced=1_000_000)),
        _config(),
    )
    assert decision.outcome == "ALLOW"
    assert decision.reason_codes == []


def test_duplicate_invoice_is_denied() -> None:
    decision = evaluate_invoice_policy(_context(duplicate_of="inv_original"), _config())
    assert decision.outcome == "DENY"
    assert "DUPLICATE_INVOICE" in decision.reason_codes


def test_unapproved_supplier_is_denied() -> None:
    decision = evaluate_invoice_policy(_context(supplier_status="PENDING_COMPLIANCE"), _config())
    assert decision.outcome == "DENY"
    assert "SUPPLIER_NOT_APPROVED" in decision.reason_codes


def test_variance_requires_finance_manager() -> None:
    decision = evaluate_invoice_policy(_context(), _config())
    assert decision.outcome == "REQUIRE_APPROVAL"
    assert "VARIANCE_EXCEEDS_TOLERANCE" in decision.reason_codes
    assert decision.required_roles == ["FINANCE_MANAGER"]


def test_exec_threshold_requires_cfo() -> None:
    decision = evaluate_invoice_policy(
        _context(
            amount_minor=30_000_000,
            match=_match(expected=30_000_000, invoiced=30_000_000),
        ),
        _config(),
    )
    assert decision.outcome == "REQUIRE_APPROVAL"
    assert "EXEC_APPROVAL_THRESHOLD_EXCEEDED" in decision.reason_codes
    assert set(decision.required_roles) == {"FINANCE_MANAGER", "CFO"}
