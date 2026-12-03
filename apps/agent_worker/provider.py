"""Reasoning provider boundary.

Agents never talk to a model vendor directly. The reference provider is
deterministic and offline so demos and evaluations are reproducible; a LiteLLM
adapter can implement the same protocol without touching orchestration,
policy evaluation or financial execution.
"""

from __future__ import annotations

from typing import Protocol

from domain.shared.model import MatchResult, Supplier
from domain.shared.money import format_money, format_pct


class ReasoningProvider(Protocol):
    name: str

    def explain_match(self, match: MatchResult, supplier: Supplier) -> str: ...

    def recommend_resolution(self, match: MatchResult) -> str: ...


class DeterministicProvider:
    name = "deterministic-guardrailed-v1"

    def explain_match(self, match: MatchResult, supplier: Supplier) -> str:
        line = next((entry for entry in match.lines if entry.status != "MATCHED"), None)
        if line is None:
            return (
                f"Exact three-way agreement across {len(match.lines)} line(s). "
                f"{supplier.legal_name} delivered on time {supplier.on_time_delivery_pct}% "
                "of the last 12 months."
            )
        reasons: list[str] = []
        if "PRICE" in line.status:
            reasons.append(
                "unit price is "
                + format_money(
                    line.invoice_unit_price_minor - line.po_unit_price_minor,
                    match.currency,
                    sign=True,
                )
                + f" vs PO ({format_pct(abs(line.price_variance_pct), 2)})"
            )
        if "QUANTITY" in line.status:
            unit = "" if abs(line.quantity_variance) == 1 else "s"
            direction = "over" if line.quantity_variance > 0 else "under"
            reasons.append(
                f"{abs(line.quantity_variance)} unit{unit} {direction} the accepted receipt"
            )
        return (
            f"Line {line.sku} deviates: {' and '.join(reasons)}. "
            "Deterministic engine, no model arithmetic."
        )

    def recommend_resolution(self, match: MatchResult) -> str:
        if match.status == "MATCHED":
            return "No variance detected; route directly to settlement within policy."
        line = next((entry for entry in match.lines if entry.status != "MATCHED"), None)
        credit_minor = max(0, match.exposure_minor)
        parts = [
            "Request a supplier credit note of "
            f"{format_money(credit_minor, match.currency)} to align with the accepted receipt."
        ]
        if line is not None:
            parts.append(
                f"Alternatively reject line {line.sku} and re-issue the invoice against "
                f"accepted quantities ({line.accepted_quantity})."
            )
        parts.append(
            "Do not release funds until the finance reviewer confirms the corrected payload hash."
        )
        return " ".join(parts)


deterministic_provider: ReasoningProvider = DeterministicProvider()
