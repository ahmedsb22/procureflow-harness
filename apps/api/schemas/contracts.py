"""Request contracts. Every field that reaches domain state is validated here."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class InvoiceLineRequest(BaseModel):
    po_line_id: str = Field(min_length=1)
    quantity: int = Field(gt=0, le=1_000_000)
    unit_price_minor: int = Field(gt=0, le=1_000_000_000)


class IngestInvoiceRequest(BaseModel):
    supplier_id: str = Field(min_length=1)
    po_id: str = Field(min_length=1)
    number: str = Field(min_length=3, max_length=64)
    tax_rate_pct: float | None = Field(default=None, ge=0, le=30)
    source: Literal["EMAIL", "EDI", "PORTAL", "MANUAL"] = "MANUAL"
    lines: list[InvoiceLineRequest] = Field(min_length=1, max_length=100)


class DecideApprovalRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    comment: str | None = Field(default=None, max_length=500)


class SimulatePolicyRequest(BaseModel):
    invoice_id: str
    amount_minor: int | None = Field(default=None, gt=0)
