"""Procurement MCP tools: read a PO, read its goods receipts, draft a PO.

A draft PO is a non-binding record: it carries no approval and triggers no
financial write. Issuance, budget commitment and payment remain behind the
governance boundary. The write tool is idempotent on `idempotency_key` so a
retried MCP call can never create a second draft.
"""

from __future__ import annotations

import hashlib
from typing import Any

from apps.api.serialization import client_model
from apps.mcp_gateway.schemas import (
    CreatePurchaseOrderDraftArgs,
    GetGoodsReceiptArgs,
    GetPurchaseOrderArgs,
)
from domain.compliance.application.audit_log import record_audit
from domain.shared.errors import ConflictError, NotFoundError
from domain.shared.model import (
    PurchaseOrder,
    PurchaseOrderLine,
    Workspace,
)


def get_purchase_order(workspace: Workspace, args: GetPurchaseOrderArgs) -> dict[str, Any]:
    order = workspace.purchase_order(args.po_id)
    if order is None:
        raise NotFoundError("PO_NOT_FOUND", f"Purchase order '{args.po_id}' was not found")
    return client_model(order)


def get_goods_receipt(workspace: Workspace, args: GetGoodsReceiptArgs) -> dict[str, Any]:
    order = workspace.purchase_order(args.po_id)
    if order is None:
        raise NotFoundError("PO_NOT_FOUND", f"Purchase order '{args.po_id}' was not found")
    receipts = workspace.receipts_for(args.po_id)
    return {
        "poId": order.id,
        "count": len(receipts),
        "goodsReceipts": [client_model(receipt) for receipt in receipts],
    }


def _draft_id(idempotency_key: str) -> str:
    digest = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()
    return f"po_{digest[:16]}"


def create_purchase_order_draft(
    workspace: Workspace,
    args: CreatePurchaseOrderDraftArgs,
    *,
    now: str,
) -> dict[str, Any]:
    supplier = workspace.supplier(args.supplier_id)
    if supplier is None:
        raise NotFoundError("SUPPLIER_NOT_FOUND", f"Supplier '{args.supplier_id}' was not found")

    config = workspace.active_policy()
    if args.currency not in config.allowed_currencies:
        raise ConflictError(
            "CURRENCY_NOT_ALLOWED",
            f"Currency '{args.currency}' is not permitted by policy {config.version}",
        )

    draft_id = _draft_id(args.idempotency_key)
    existing = workspace.purchase_order(draft_id)
    if existing is not None:
        # Idempotent replay: return the original draft, write nothing new.
        return {"draft": client_model(existing), "idempotentReplay": True}

    lines = [
        PurchaseOrderLine(
            id=f"{draft_id}_l{index}",
            sku=line.sku,
            description=line.description,
            quantity=line.quantity,
            unit_price_minor=line.unit_price_minor,
        )
        for index, line in enumerate(args.lines)
    ]
    total_minor = sum(line.quantity * line.unit_price_minor for line in lines)

    draft = PurchaseOrder(
        id=draft_id,
        tenant_id=workspace.tenant.id,
        number=f"PO-DRAFT-{draft_id[3:].upper()}",
        supplier_id=supplier.id,
        currency=args.currency,  # type: ignore[arg-type]
        status="OPEN",
        lines=lines,
        total_minor=total_minor,
        budget_minor=total_minor,
        version=1,
        created_at=now,
    )
    workspace.purchase_orders.append(draft)

    record_audit(
        workspace,
        case_id=draft.id,
        type="purchase_order.draft_created",
        actor_type="AGENT",
        actor_id="mcp-gateway",
        summary=f"Draft PO {draft.number} created for {supplier.legal_name} · {total_minor} minor",
        payload={
            "purchaseOrderId": draft.id,
            "supplierId": supplier.id,
            "currency": draft.currency,
            "totalMinor": total_minor,
            "idempotencyKey": args.idempotency_key,
        },
        created_at=now,
    )

    return {"draft": client_model(draft), "idempotentReplay": False}