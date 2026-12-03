from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from pf_platform.database.models import Base
from pf_platform.database.repositories import WorkspaceRepository
from pf_platform.database.seed import seed
from pf_platform.database.session import SessionLocal, engine

TENANT = "tnt_northwind"

TOOL_NAMES = {
    "get_purchase_order",
    "get_goods_receipt",
    "get_supplier_profile",
    "create_purchase_order_draft",
    "request_finance_approval",
}


@pytest.fixture()
def mcp():
    from apps.mcp_gateway.server import app

    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        seed(WorkspaceRepository(session))
    with TestClient(app) as client:
        yield client


def _workspace():
    with SessionLocal() as session:
        return WorkspaceRepository(session).load()


def _call(mcp, tool: str, arguments: dict):
    return mcp.post("/mcp/call", json={"tool": tool, "arguments": arguments})


def test_health_and_tool_discovery(mcp) -> None:
    assert mcp.get("/mcp/health").json()["status"] == "ok"
    body = mcp.get("/mcp/tools").json()
    assert body["count"] == 5
    assert {tool["name"] for tool in body["tools"]} == TOOL_NAMES
    for tool in body["tools"]:
        assert tool["inputSchema"]["additionalProperties"] is False


def test_get_purchase_order(mcp) -> None:
    response = _call(mcp, "get_purchase_order", {"tenant_id": TENANT, "po_id": "po_0142"})
    assert response.status_code == 200, response.text
    order = response.json()["result"]
    assert order["number"] == "PO-2026-0142"
    assert len(order["lines"]) == 2


def test_get_goods_receipt(mcp) -> None:
    response = _call(mcp, "get_goods_receipt", {"tenant_id": TENANT, "po_id": "po_0142"})
    assert response.status_code == 200, response.text
    body = response.json()["result"]
    assert body["count"] == 1
    assert body["goodsReceipts"][0]["number"] == "GRN-7781"


def test_unknown_purchase_order_is_404(mcp) -> None:
    response = _call(mcp, "get_purchase_order", {"tenant_id": TENANT, "po_id": "nope"})
    assert response.status_code == 404
    assert response.json()["code"] == "PO_NOT_FOUND"


def test_tenant_mismatch_is_forbidden(mcp) -> None:
    response = _call(mcp, "get_purchase_order", {"tenant_id": "tnt_other", "po_id": "po_0142"})
    assert response.status_code == 403
    assert response.json()["code"] == "TENANT_MISMATCH"


def test_unknown_argument_is_rejected(mcp) -> None:
    arguments = {"tenant_id": TENANT, "po_id": "po_0142", "amountMinor": 1}
    response = _call(mcp, "get_purchase_order", arguments)
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_ARGUMENTS"


def test_create_draft_is_idempotent_and_audited(mcp) -> None:
    arguments = {
        "tenant_id": TENANT,
        "supplier_id": "sup_helix",
        "currency": "EUR",
        "idempotency_key": "mcp-draft-001",
        "lines": [
            {"sku": "HX-220", "description": "Housing", "quantity": 10, "unit_price_minor": 4500}
        ],
    }
    first = _call(mcp, "create_purchase_order_draft", arguments)
    assert first.status_code == 200, first.text
    body = first.json()["result"]
    assert body["idempotentReplay"] is False
    draft_id = body["draft"]["id"]
    assert body["draft"]["totalMinor"] == 45_000

    second = _call(mcp, "create_purchase_order_draft", arguments)
    assert second.status_code == 200
    assert second.json()["result"]["idempotentReplay"] is True
    assert second.json()["result"]["draft"]["id"] == draft_id

    workspace = _workspace()
    assert sum(1 for order in workspace.purchase_orders if order.id == draft_id) == 1
    assert any(
        event.type == "purchase_order.draft_created" and event.case_id == draft_id
        for event in workspace.audit_events
    )


def test_create_draft_rejects_disallowed_currency(mcp) -> None:
    arguments = {
        "tenant_id": TENANT,
        "supplier_id": "sup_helix",
        "currency": "JPY",
        "idempotency_key": "mcp-draft-002",
        "lines": [{"sku": "X", "description": "Y", "quantity": 1, "unit_price_minor": 100}],
    }
    response = _call(mcp, "create_purchase_order_draft", arguments)
    assert response.status_code == 409
    assert response.json()["code"] == "CURRENCY_NOT_ALLOWED"


def test_request_finance_approval_surfaces_pending(mcp) -> None:
    workspace = _workspace()
    flagship = next(i for i in workspace.invoices if i.number == "INV-2026-8852")
    arguments = {"tenant_id": TENANT, "invoice_id": flagship.id}
    response = _call(mcp, "request_finance_approval", arguments)
    assert response.status_code == 200, response.text
    result = response.json()["result"]
    assert result["status"] == "PENDING"
    assert result["invoiceNumber"] == "INV-2026-8852"
    assert result["payloadHash"]


def test_request_finance_approval_without_pending_is_conflict(mcp) -> None:
    workspace = _workspace()
    paid = next(i for i in workspace.invoices if i.status == "PAID")
    arguments = {"tenant_id": TENANT, "invoice_id": paid.id}
    response = _call(mcp, "request_finance_approval", arguments)
    assert response.status_code == 409
    assert response.json()["code"] == "APPROVAL_NOT_PENDING"