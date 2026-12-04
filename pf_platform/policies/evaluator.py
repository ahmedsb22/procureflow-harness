"""Policy-as-code guardrail.

Mirrors the contract the Rego bundle in `policies/` exposes, so the call-site
does not change when evaluation moves out of process to OPA.

Precedence:
  1. Hard denials (supplier, contract, currency, duplicate, invalid match)
  2. Spend thresholds (maker-checker roles)
  3. Variance / tolerance escalation
  4. Otherwise: straight-through settlement within the auto-approve cap
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from domain.shared.model import (
    Currency,
    MatchResult,
    PolicyCheck,
    PolicyConfig,
    PolicyDecision,
    SupplierStatus,
)
from domain.shared.money import format_money


@dataclass(slots=True)
class PolicyContext:
    supplier_status: SupplierStatus
    supplier_contract_expires_at: str
    duplicate_of: str | None
    currency: Currency
    po_currency: Currency
    amount_minor: int
    match: MatchResult
    now: str


def _parse(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def evaluate_invoice_policy(context: PolicyContext, config: PolicyConfig) -> PolicyDecision:
    checks: list[PolicyCheck] = []
    denials: list[str] = []
    escalations: list[str] = []
    required_roles: list[str] = []

    def require_role(role: str) -> None:
        if role not in required_roles:
            required_roles.append(role)

    contract_expired = _parse(context.supplier_contract_expires_at) < _parse(context.now)

    checks.append(
        PolicyCheck(
            name="Supplier approval",
            status=(
                "PASS"
                if context.supplier_status == "APPROVED"
                else "FAIL"
                if context.supplier_status == "BLOCKED"
                else "FAIL"
                if config.require_approved_supplier
                else "WARN"
            ),
            detail=(
                "Supplier is approved for spend"
                if context.supplier_status == "APPROVED"
                else f"Supplier status is {context.supplier_status.replace('_', ' ').lower()}"
            ),
        )
    )
    if config.require_approved_supplier and context.supplier_status != "APPROVED":
        denials.append("SUPPLIER_NOT_APPROVED")

    checks.append(
        PolicyCheck(
            name="Contract validity",
            status="FAIL" if contract_expired else "PASS",
            detail=(
                "Framework agreement has expired"
                if contract_expired
                else f"Framework agreement valid until {context.supplier_contract_expires_at[:10]}"
            ),
        )
    )
    if config.require_valid_contract and contract_expired:
        denials.append("CONTRACT_EXPIRED")

    currency_aligned = (
        context.currency == context.po_currency
        and context.currency in config.allowed_currencies
    )
    checks.append(
        PolicyCheck(
            name="Currency alignment",
            status="PASS" if currency_aligned else "FAIL",
            detail=(
                f"{context.currency} matches the purchase order"
                if context.currency == context.po_currency
                else f"Invoice {context.currency} does not match PO {context.po_currency}"
            ),
        )
    )
    if not currency_aligned:
        denials.append("CURRENCY_MISMATCH")

    checks.append(
        PolicyCheck(
            name="Duplicate invoice",
            status="FAIL" if context.duplicate_of else "PASS",
            detail=(
                f"Invoice number already registered as {context.duplicate_of}"
                if context.duplicate_of
                else f"No duplicate found in the {config.duplicate_window_days}-day window"
            ),
        )
    )
    if context.duplicate_of:
        denials.append("DUPLICATE_INVOICE")

    match_failed = context.match.status == "INVALID"
    if context.match.status == "MATCHED":
        match_detail = (
            f"PO, receipt and invoice agree on {len(context.match.lines)} line(s)"
        )
    else:
        match_detail = (
            f"{context.match.status.replace('_', ' ').lower()} · exposure "
            f"{format_money(context.match.exposure_minor, context.currency)}"
        )
    checks.append(
        PolicyCheck(
            name="Three-way match",
            status=(
                "PASS"
                if context.match.status == "MATCHED"
                else "FAIL"
                if match_failed
                else "WARN"
            ),
            detail=match_detail,
        )
    )
    if match_failed:
        denials.append("INVALID_MATCH")
    elif context.match.status != "MATCHED":
        escalations.append("VARIANCE_EXCEEDS_TOLERANCE")
        require_role("FINANCE_MANAGER")

    threshold_note = "Within straight-through processing cap"
    if context.amount_minor > config.exec_approval_threshold_minor:
        escalations.append("EXEC_APPROVAL_THRESHOLD_EXCEEDED")
        threshold_note = "Above executive approval threshold"
        require_role("FINANCE_MANAGER")
        require_role("CFO")
    elif context.amount_minor > config.manager_approval_threshold_minor:
        escalations.append("MANAGER_APPROVAL_THRESHOLD_EXCEEDED")
        threshold_note = "Above manager approval threshold"
        require_role("FINANCE_MANAGER")
    elif context.amount_minor > config.auto_approve_cap_minor:
        escalations.append("AUTO_APPROVE_CAP_EXCEEDED")
        threshold_note = "Above auto-approve cap"
        require_role("FINANCE_MANAGER")

    checks.append(
        PolicyCheck(
            name="Spend threshold",
            status=(
                "WARN"
                if any("THRESHOLD" in code or "CAP" in code for code in escalations)
                else "PASS"
            ),
            detail=f"{threshold_note} · {format_money(context.amount_minor, context.currency)}",
        )
    )

    outcome = "DENY" if denials else "REQUIRE_APPROVAL" if escalations else "ALLOW"
    reason_codes = [*denials, *escalations]

    if outcome == "DENY":
        summary = (
            f"Blocked by {len(denials)} policy guardrail(s): {', '.join(denials)}."
        )
    elif outcome == "REQUIRE_APPROVAL":
        summary = (
            f"Human approval required from {' + '.join(required_roles)} before settlement."
        )
    else:
        summary = (
            "Clean match within the auto-approve cap of "
            f"{format_money(config.auto_approve_cap_minor, context.currency)}. "
            "Eligible for straight-through settlement."
        )

    return PolicyDecision(
        outcome=outcome,
        reason_codes=reason_codes,
        required_roles=required_roles,
        policy_version=config.version,
        summary=summary,
        checks=checks,
        evaluated_at=context.now,
    )
