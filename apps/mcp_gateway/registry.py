"""MCP tool registry.

Each tool declares a narrow capability: a strict argument schema, the scopes it
requires, whether it writes, and a handler. The gateway enforces tenant scope and
(when configured) role scope before dispatch; the handler re-validates domain
state. There are deliberately no unrestricted tools such as `execute_sql`,
`run_shell_command` or `release_any_payment`.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from apps.mcp_gateway.schemas import (
    CreatePurchaseOrderDraftArgs,
    GetGoodsReceiptArgs,
    GetPurchaseOrderArgs,
    GetSupplierProfileArgs,
    RequestFinanceApprovalArgs,
)
from apps.mcp_gateway.tools import finance, procurement
from domain.shared.model import Workspace

Handler = Callable[..., dict[str, Any]]


@dataclass(frozen=True, slots=True)
class ToolSpec:
    name: str
    description: str
    scopes: tuple[str, ...]
    args_model: type
    handler: Handler
    write: bool


def _get_supplier_profile(workspace: Workspace, args: GetSupplierProfileArgs, _now: str) -> dict:
    from apps.api.serialization import client_model

    supplier = workspace.supplier(args.supplier_id)
    if supplier is None:
        from domain.shared.errors import NotFoundError

        raise NotFoundError(
            "SUPPLIER_NOT_FOUND", f"Supplier '{args.supplier_id}' was not found"
        )
    return client_model(supplier)


def _create_draft(workspace: Workspace, args: CreatePurchaseOrderDraftArgs, now: str) -> dict:
    return procurement.create_purchase_order_draft(workspace, args, now=now)


def _get_po(workspace: Workspace, args: GetPurchaseOrderArgs, _now: str) -> dict:
    return procurement.get_purchase_order(workspace, args)


def _get_receipts(workspace: Workspace, args: GetGoodsReceiptArgs, _now: str) -> dict:
    return procurement.get_goods_receipt(workspace, args)


def _request_approval(workspace: Workspace, args: RequestFinanceApprovalArgs, _now: str) -> dict:
    return finance.request_finance_approval(workspace, args)


TOOLS: tuple[ToolSpec, ...] = (
    ToolSpec(
        name="get_purchase_order",
        description="Retrieve a purchase order and its lines by id.",
        scopes=("procurement.read",),
        args_model=GetPurchaseOrderArgs,
        handler=_get_po,
        write=False,
    ),
    ToolSpec(
        name="get_goods_receipt",
        description="Retrieve the goods receipts recorded against a purchase order.",
        scopes=("procurement.read",),
        args_model=GetGoodsReceiptArgs,
        handler=_get_receipts,
        write=False,
    ),
    ToolSpec(
        name="get_supplier_profile",
        description="Retrieve a supplier profile, compliance status and contract validity.",
        scopes=("supplier.read",),
        args_model=GetSupplierProfileArgs,
        handler=_get_supplier_profile,
        write=False,
    ),
    ToolSpec(
        name="create_purchase_order_draft",
        description=(
            "Create a non-binding draft purchase order. Idempotent on idempotency_key; "
            "does not commit budget or trigger any payment."
        ),
        scopes=("procurement.write",),
        args_model=CreatePurchaseOrderDraftArgs,
        handler=_create_draft,
        write=True,
    ),
    ToolSpec(
        name="request_finance_approval",
        description=(
            "Surface the pending, payload-bound approval for an invoice. Read-only: "
            "never approves and never releases funds."
        ),
        scopes=("approvals.read",),
        args_model=RequestFinanceApprovalArgs,
        handler=_request_approval,
        write=False,
    ),
)

_BY_NAME: dict[str, ToolSpec] = {tool.name: tool for tool in TOOLS}


def get_tool(name: str) -> ToolSpec | None:
    return _BY_NAME.get(name)


def describe() -> list[dict[str, Any]]:
    return [
        {
            "name": tool.name,
            "description": tool.description,
            "scopes": list(tool.scopes),
            "write": tool.write,
            "inputSchema": tool.args_model.model_json_schema(),
        }
        for tool in TOOLS
    ]