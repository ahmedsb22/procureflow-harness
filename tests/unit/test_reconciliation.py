from __future__ import annotations

from domain.accounts_payable.domain.reconciliation import (
    ReconcileInput,
    ReconcileInputLine,
    reconcile,
)


def _line(**overrides) -> ReconcileInputLine:
    base = dict(
        po_line_id="pol_220",
        sku="HX-220",
        description="Aluminium housing, anodized",
        po_quantity=200,
        received_quantity=180,
        invoiced_quantity=200,
        po_unit_price_minor=4500,
        invoice_unit_price_minor=5000,
    )
    base.update(overrides)
    return ReconcileInputLine(**base)


def test_flagship_variance_is_computed_exactly() -> None:
    result = reconcile(
        ReconcileInput(
            currency="EUR",
            po_currency="EUR",
            tolerance_pct=2,
            lines=[
                _line(),
                _line(
                    po_line_id="pol_sk",
                    sku="HX-SK",
                    description="Seal kit",
                    po_quantity=250,
                    received_quantity=250,
                    invoiced_quantity=250,
                    po_unit_price_minor=1200,
                    invoice_unit_price_minor=1000,
                ),
            ],
        )
    )

    assert result.expected_total_minor == 1_110_000
    assert result.invoice_total_minor == 1_250_000
    assert result.exposure_minor == 140_000
    assert result.status == "PRICE_AND_QUANTITY_VARIANCE"
    assert result.within_tolerance is False
    assert "OVER_RECEIPT:HX-220" in result.blockers
    first = result.lines[0]
    assert first.accepted_quantity == 180
    assert first.price_variance_pct == 11.1111
    assert first.quantity_variance == 20
    assert result.lines[1].status == "PRICE_VARIANCE"


def test_clean_partial_delivery_matches() -> None:
    result = reconcile(
        ReconcileInput(
            currency="EUR",
            po_currency="EUR",
            tolerance_pct=2,
            lines=[
                _line(
                    po_quantity=100,
                    received_quantity=60,
                    invoiced_quantity=60,
                    po_unit_price_minor=2000,
                    invoice_unit_price_minor=2000,
                )
            ],
        )
    )
    assert result.status == "MATCHED"
    assert result.within_tolerance is True
    assert result.expected_total_minor == 120_000


def test_currency_mismatch_is_invalid() -> None:
    result = reconcile(
        ReconcileInput(
            currency="USD",
            po_currency="EUR",
            tolerance_pct=2,
            lines=[_line()],
        )
    )
    assert result.status == "INVALID"
    assert "CURRENCY_MISMATCH" in result.blockers


def test_zero_quantity_line_is_invalid() -> None:
    result = reconcile(
        ReconcileInput(
            currency="EUR",
            po_currency="EUR",
            tolerance_pct=2,
            lines=[_line(invoiced_quantity=0)],
        )
    )
    assert result.status == "INVALID"
    assert result.lines[0].status == "INVALID"
