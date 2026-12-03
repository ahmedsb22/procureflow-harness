from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from pf_platform.a2a.envelope import A2AMessage
from pf_platform.a2a.server import app, reset_store

CREATED = "2026-01-01T00:00:00Z"


@pytest.fixture()
def client():
    reset_store()
    with TestClient(app) as test_client:
        yield test_client
    reset_store()


def _task(key: str) -> dict:
    return {
        "message_id": "m1",
        "correlation_id": "c1",
        "tenant_id": "t1",
        "sender": "procureflow",
        "recipient": "supplier-agent",
        "type": "task",
        "idempotency_key": key,
        "payload": {
            "task": "request_quote",
            "items": [{"sku": "HX-220", "quantity": 2, "unit_price_minor": 4500}],
        },
        "created_at": CREATED,
    }


def test_agent_card_is_discoverable(client):
    card = client.get("/.well-known/agent.json").json()
    assert card["name"] == "supplier-agent"
    assert "request_quote" in card["capabilities"]


def test_quote_roundtrip(client):
    response = client.post("/a2a/message", json=_task("k1"))
    assert response.status_code == 200, response.text
    result = A2AMessage(**response.json())
    assert result.type == "result"
    assert result.payload["quote"]["total_minor"] == 9000


def test_idempotent_retry_returns_same_result(client):
    first = client.post("/a2a/message", json=_task("k1")).json()
    second = client.post("/a2a/message", json=_task("k1")).json()
    assert first["message_id"] == second["message_id"]


def test_unknown_recipient_is_rejected(client):
    body = _task("k2")
    body["recipient"] = "ghost-agent"
    response = client.post("/a2a/message", json=body)
    assert response.status_code == 422


def test_unknown_field_is_rejected(client):
    body = _task("k3")
    body["unexpected"] = True
    response = client.post("/a2a/message", json=body)
    assert response.status_code == 422