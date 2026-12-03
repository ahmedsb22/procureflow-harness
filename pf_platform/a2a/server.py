"""A2A server: a demo external supplier agent behind the A2A contract.

Exposes a capability card at `/.well-known/agent.json` and a message endpoint that
handles structured tasks (e.g. `request_quote`) and returns a typed result. The
server is idempotent on `idempotency_key`: a retried task returns the original
result instead of producing a second quote.

This is a *reference peer* for demonstrating interoperability; a real deployment
points `endpoint` at an external supplier agent and validates responses through
the same governance boundary.
"""

from __future__ import annotations

from fastapi import FastAPI, HTTPException

from pf_platform.a2a.envelope import A2AMessage, AgentCard

AGENT_NAME = "supplier-agent"

CARD = AgentCard(
    name=AGENT_NAME,
    version="1.0",
    endpoint="/a2a/message",
    capabilities=["request_quote", "get_lead_time"],
)

# Process-local idempotency ledger: idempotency_key -> result payload.
_RESULTS: dict[str, dict] = {}


def reset_store() -> None:
    _RESULTS.clear()


app = FastAPI(title="A2A Supplier Agent", version="1.0")


@app.get("/.well-known/agent.json", tags=["a2a"])
def agent_card() -> dict:
    return CARD.model_dump()


def _handle_task(message: A2AMessage) -> dict:
    task = message.payload.get("task")
    if task == "request_quote":
        items = message.payload.get("items", [])
        total = sum(
            int(item.get("quantity", 0)) * int(item.get("unit_price_minor", 0))
            for item in items
        )
        return {"quote": {"currency": "EUR", "total_minor": total, "items": items}}
    if task == "get_lead_time":
        return {"lead_time_days": 14}
    raise HTTPException(status_code=422, detail=f"Unsupported task '{task}'")


@app.post("/a2a/message", tags=["a2a"])
def receive(message: A2AMessage) -> dict:
    if message.recipient != AGENT_NAME:
        raise HTTPException(status_code=422, detail=f"Unknown recipient '{message.recipient}'")

    if message.idempotency_key in _RESULTS:
        return _RESULTS[message.idempotency_key]

    if message.type != "task":
        raise HTTPException(status_code=422, detail="Only 'task' messages are accepted")

    payload = _handle_task(message)
    result = A2AMessage(
        message_id=f"msg_{message.idempotency_key}",
        correlation_id=message.correlation_id,
        tenant_id=message.tenant_id,
        sender=AGENT_NAME,
        recipient=message.sender,
        type="result",
        idempotency_key=message.idempotency_key,
        payload=payload,
        created_at=message.created_at,
    ).model_dump()
    _RESULTS[message.idempotency_key] = result
    return result