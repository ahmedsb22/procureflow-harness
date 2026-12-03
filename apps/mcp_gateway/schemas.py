"""Strict MCP tool argument contracts.

Every field that reaches a tool handler is validated here. `extra="forbid"`
rejects unknown fields so a model (or a hostile caller) cannot smuggle
arguments past the declared capability. Tenant scope is explicit on every tool:
MCP is an interoperability protocol, never an authorization boundary, so the
gateway re-validates tenant, role and state independently of the caller.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class StrictArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class GetPurchaseOrderArgs(StrictArgs):
    tenant_id: str = Field(min_length=1, max_length=64)
    po_id: str = Field(min_length=1, max_length=64)


class GetGoodsReceiptArgs(StrictArgs):
    tenant_id: str = Field(min_length=1, max_length=64)
    po_id: str = Field(min_length=1, max_length=64)


class GetSupplierProfileArgs(StrictArgs):
    tenant_id: str = Field(min_length=1, max_length=64)
    supplier_id: str = Field(min_length=1, max_length=64)


class DraftLine(StrictArgs):
    sku: str = Field(min_length=1, max_length=64)
    description: str = Field(min_length=1, max_length=200)
    quantity: int = Field(gt=0, le=1_000_000)
    unit_price_minor: int = Field(gt=0, le=1_000_000_000)


class CreatePurchaseOrderDraftArgs(StrictArgs):
    tenant_id: str = Field(min_length=1, max_length=64)
    supplier_id: str = Field(min_length=1, max_length=64)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    idempotency_key: str = Field(min_length=1, max_length=120)
    lines: list[DraftLine] = Field(min_length=1, max_length=100)


class RequestFinanceApprovalArgs(StrictArgs):
    tenant_id: str = Field(min_length=1, max_length=64)
    invoice_id: str = Field(min_length=1, max_length=64)


class CallToolRequest(StrictArgs):
    tool: str = Field(min_length=1, max_length=80)
    arguments: dict = Field(default_factory=dict)