"""Deterministic three-way matching engine.

This module is the only place where quantity/price variance is derived.
The LLM may explain a variance; it may never compute one.

Formulas (per line):
    accepted  = min(ordered, received)
    expected  = accepted x PO unit price
    invoiced  = invoiced qty x invoice unit price
    price d%  = (invoice price - PO price) / PO price x 100
    qty d     = invoiced qty - accepted qty
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.shared.model import Currency, MatchResult, MatchStatus, ReconcileLine

EPSILON = 2.220446049250313e-16


@dataclass(slots=True)
class ReconcileInputLine:
    po_line_id: str
    sku: str
    description: str
    po_quantity: int
    received_quantity: int
    invoiced_quantity: int
    po_unit_price_minor: int
    invoice_unit_price_minor: int


@dataclass(slots=True)
class ReconcileInput:
    currency: Currency
    po_currency: Currency
    tolerance_pct: float
    lines: list[ReconcileInputLine]


def _classify(price_mismatch: bool, quantity_mismatch: bool) -> MatchStatus:
    if price_mismatch and quantity_mismatch:
        return "PRICE_AND_QUANTITY_VARIANCE"
    if price_mismatch:
        return "PRICE_VARIANCE"
    if quantity_mismatch:
        return "QUANTITY_VARIANCE"
    return "MATCHED"


def _roll_up(statuses: list[MatchStatus]) -> MatchStatus:
    if "INVALID" in statuses:
        return "INVALID"
    if "PRICE_AND_QUANTITY_VARIANCE" in statuses:
        return "PRICE_AND_QUANTITY_VARIANCE"
    if "PRICE_VARIANCE" in statuses and "QUANTITY_VARIANCE" in statuses:
        return "PRICE_AND_QUANTITY_VARIANCE"
    if "PRICE_VARIANCE" in statuses:
        return "PRICE_VARIANCE"
    if "QUANTITY_VARIANCE" in statuses:
        return "QUANTITY_VARIANCE"
    return "MATCHED"


def reconcile(payload: ReconcileInput) -> MatchResult:
    blockers: list[str] = []
    currency_mismatch = payload.currency != payload.po_currency
    if currency_mismatch:
        blockers.append("CURRENCY_MISMATCH")

    lines: list[ReconcileLine] = []
    for line in payload.lines:
        invalid = (
            line.po_quantity <= 0
            or line.invoiced_quantity <= 0
            or line.po_unit_price_minor <= 0
            or line.invoice_unit_price_minor <= 0
        )
        accepted_quantity = max(0, min(line.po_quantity, line.received_quantity))
        expected_minor = accepted_quantity * line.po_unit_price_minor
        invoiced_minor = line.invoiced_quantity * line.invoice_unit_price_minor
        price_variance_pct = (
            (line.invoice_unit_price_minor - line.po_unit_price_minor)
            / line.po_unit_price_minor
            * 100
            if line.po_unit_price_minor > 0
            else 0.0
        )
        quantity_variance = line.invoiced_quantity - accepted_quantity

        if invalid:
            lines.append(
                ReconcileLine(
                    po_line_id=line.po_line_id,
                    sku=line.sku,
                    description=line.description,
                    po_quantity=line.po_quantity,
                    received_quantity=line.received_quantity,
                    accepted_quantity=accepted_quantity,
                    invoiced_quantity=line.invoiced_quantity,
                    po_unit_price_minor=line.po_unit_price_minor,
                    invoice_unit_price_minor=line.invoice_unit_price_minor,
                    expected_minor=expected_minor,
                    invoiced_minor=invoiced_minor,
                    price_variance_pct=round(price_variance_pct, 2),
                    quantity_variance=quantity_variance,
                    status="INVALID",
                )
            )
            continue

        price_mismatch = abs(price_variance_pct) > payload.tolerance_pct + EPSILON
        quantity_mismatch = quantity_variance != 0
        if quantity_variance > 0:
            blockers.append(f"OVER_RECEIPT:{line.sku}")

        lines.append(
            ReconcileLine(
                po_line_id=line.po_line_id,
                sku=line.sku,
                description=line.description,
                po_quantity=line.po_quantity,
                received_quantity=line.received_quantity,
                accepted_quantity=accepted_quantity,
                invoiced_quantity=line.invoiced_quantity,
                po_unit_price_minor=line.po_unit_price_minor,
                invoice_unit_price_minor=line.invoice_unit_price_minor,
                expected_minor=expected_minor,
                invoiced_minor=invoiced_minor,
                price_variance_pct=round(price_variance_pct, 4),
                quantity_variance=quantity_variance,
                status=_classify(price_mismatch, quantity_mismatch),
            )
        )

    expected_total_minor = sum(line.expected_minor for line in lines)
    invoice_total_minor = sum(line.invoiced_minor for line in lines)
    quantity_variance_total = sum(line.quantity_variance for line in lines)
    max_price_variance_pct = round(
        max((abs(line.price_variance_pct) for line in lines), default=0), 4
    )

    status: MatchStatus = (
        "INVALID" if currency_mismatch else _roll_up([line.status for line in lines])
    )

    return MatchResult(
        status=status,
        currency=payload.currency,
        po_currency=payload.po_currency,
        lines=lines,
        expected_total_minor=expected_total_minor,
        invoice_total_minor=invoice_total_minor,
        exposure_minor=invoice_total_minor - expected_total_minor,
        max_price_variance_pct=max_price_variance_pct,
        quantity_variance_total=quantity_variance_total,
        tolerance_pct=payload.tolerance_pct,
        within_tolerance=(
            status == "MATCHED"
            and max_price_variance_pct <= payload.tolerance_pct + EPSILON
            and quantity_variance_total == 0
        ),
        blockers=list(dict.fromkeys(blockers)),
    )
