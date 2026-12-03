from __future__ import annotations

from apps.api.routers.o2c import reset_store


def test_metrics_endpoint(api):
    response = api.get("/metrics")
    assert response.status_code == 200
    assert "procureflow_counters" in response.text


def test_o2c_order_and_kpis(api):
    reset_store()
    body = {
        "order_id": "ord_1",
        "customer_id": "cus_1",
        "currency": "EUR",
        "credit_limit_minor": 100000,
        "outstanding_minor": 0,
        "require_approval_above_minor": 50000,
        "inventory": {"SKU-1": 100},
        "lines": [
            {"sku": "SKU-1", "description": "Widget", "quantity": 10, "unit_price_minor": 1000}
        ],
    }
    created = api.post("/api/v1/o2c/orders", json=body)
    assert created.status_code == 201, created.text
    assert created.json()["status"] == "INVOICED"

    kpis = api.get("/api/v1/o2c/kpis")
    assert kpis.status_code == 200
    assert kpis.json()["totalOrders"] == 1
    assert kpis.json()["invoiced"] == 1
    reset_store()


def test_o2c_credit_hold(api):
    reset_store()
    body = {
        "order_id": "ord_2",
        "customer_id": "cus_1",
        "currency": "EUR",
        "credit_limit_minor": 5000,
        "outstanding_minor": 0,
        "inventory": {"SKU-1": 100},
        "lines": [
            {"sku": "SKU-1", "description": "Widget", "quantity": 10, "unit_price_minor": 1000}
        ],
    }
    created = api.post("/api/v1/o2c/orders", json=body)
    assert created.status_code == 201
    assert created.json()["status"] == "CREDIT_HOLD"
    reset_store()