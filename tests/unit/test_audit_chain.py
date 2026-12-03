from __future__ import annotations

from domain.compliance.domain.audit_chain import (
    AuditEventInput,
    append_audit_event,
    verify_audit_chain,
)


def _event(index: int):
    return AuditEventInput(
        id=f"evt_{index}",
        tenant_id="tnt_northwind",
        case_id="inv_test",
        type="invoice.received",
        actor_type="SYSTEM",
        actor_id="ingress-api",
        summary=f"Event {index}",
        payload={"index": index},
        created_at="2026-12-03T09:00:00.000Z",
    )


def _chain(length: int = 4):
    events = []
    for index in range(length):
        events.append(append_audit_event(events, _event(index)))
    return events


def test_chain_links_and_verifies() -> None:
    events = _chain()
    assert [event.seq for event in events] == [1, 2, 3, 4]
    assert events[1].prev_hash == events[0].hash
    result = verify_audit_chain(events)
    assert result.valid is True
    assert result.checked == 4


def test_payload_tampering_breaks_the_chain() -> None:
    events = _chain()
    events[2].payload["index"] = 999
    result = verify_audit_chain(events)
    assert result.valid is False
    assert result.broken_at_seq == 3
    assert "modified" in (result.reason or "")


def test_sequence_gap_is_detected() -> None:
    events = _chain()
    del events[1]
    result = verify_audit_chain(events)
    assert result.valid is False
    assert "Sequence gap" in (result.reason or "")


def test_prev_hash_pointer_is_enforced() -> None:
    events = _chain()
    events[3].prev_hash = "f" * 64
    result = verify_audit_chain(events)
    assert result.valid is False
    assert result.broken_at_seq == 4
