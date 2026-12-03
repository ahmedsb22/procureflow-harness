"""Order-to-Cash API: run an order and expose fulfilment KPIs (DSO proxy)."""

from __future__ import annotations

from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from domain.o2c.application.service import run_order
from domain.sales.domain.model import CreditPolicy, CreditProfile, CustomerOrder, OrderLine
from domain.shared.clock import now_iso

router = APIRouter(prefix="/o2c", tags=["o2c"])

# Process-local store for the reference build (production persists in PostgreSQL).
_ORDERS: dict[str, dict] = {}


class OrderLineRequest(BaseModel):
    sku: str = Field(min_length=1)
    description: str = Field(min_length=1)
    quantity: int = Field(gt=0)
    unit_price_minor: int = Field(gt=0)


class OrderRequest(BaseModel):
    order_id: str = Field(min_length=1)
    customer_id: str = Field(min_length=1)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    credit_limit_minor: int = Field(ge=0)
    outstanding_minor: int = Field(default=0, ge=0)
    require_approval_above_minor: int = Field(default=50_000, ge=0)
    credit_approver_role: str | None = None
    inventory: dict[str, int] = Field(default_factory=dict)
    lines: list[OrderLineRequest] = Field(min_length=1)


def reset_store() -> None:
    _ORDERS.clear()


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_order(payload: OrderRequest) -> dict:
    order = CustomerOrder(
        id=payload.order_id,
        tenant_id="t1",
        customer_id=payload.customer_id,
        currency=payload.currency,  # type: ignore[arg-type]
        lines=[
            OrderLine(line.sku, line.description, line.quantity, line.unit_price_minor)
            for line in payload.lines
        ],
    )
    profile = CreditProfile(
        payload.customer_id, payload.credit_limit_minor, payload.outstanding_minor
    )
    policy = CreditPolicy(payload.require_approval_above_minor, ["CREDIT_MANAGER"])
    result = run_order(
        order,
        profile,
        policy,
        payload.inventory,
        [],
        now=now_iso(),
        credit_approver_role=payload.credit_approver_role,
    )
    _ORDERS[order.id] = {
        "orderId": order.id,
        "status": order.status,
        "totalMinor": order.total_minor,
        "held": result.held,
        "invoiceId": result.invoice.id if result.invoice else None,
        "reasonCodes": result.reason_codes,
    }
    return _ORDERS[order.id]


@router.get("/kpis")
def kpis() -> dict:
    orders = list(_ORDERS.values())
    invoiced = [o for o in orders if o["invoiceId"]]
    paid = [o for o in orders if o["status"] == "PAID"]
    outstanding = sum(o["totalMinor"] for o in invoiced if o["status"] != "PAID")
    total_invoiced = sum(o["totalMinor"] for o in invoiced) or 1
    return {
        "totalOrders": len(orders),
        "invoiced": len(invoiced),
        "paid": len(paid),
        "creditHolds": len([o for o in orders if o["status"] == "CREDIT_HOLD"]),
        "dsoDaysProxy": round(outstanding / total_invoiced * 30, 1),
    }