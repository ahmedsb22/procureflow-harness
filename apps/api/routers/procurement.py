"""Procurement, suppliers, purchase orders and goods receipts."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from apps.api.dependencies import RequestContext, context
from apps.api.serialization import client_model

router = APIRouter(tags=["procurement"])


@router.get("/procurement")
def procurement(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    return {
        "suppliers": [client_model(supplier) for supplier in workspace.suppliers],
        "purchaseOrders": [client_model(order) for order in workspace.purchase_orders],
        "goodsReceipts": [client_model(receipt) for receipt in workspace.goods_receipts],
    }


@router.get("/orders")
def list_orders(ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    return {"orders": [client_model(order) for order in workspace.purchase_orders]}


@router.get("/orders/{order_id}")
def get_order(order_id: str, ctx: RequestContext = Depends(context)) -> dict:
    workspace = ctx.repository.load()
    order = workspace.purchase_order(order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    receipts = [client_model(receipt) for receipt in workspace.receipts_for(order_id)]
    return {**client_model(order), "goodsReceipts": receipts}
