"""Transactional outbox + broker abstraction.

The outbox row is written in the *same* database transaction as the business
change, so a domain update and its event publication intent commit atomically. A
separate worker publishes pending rows to a broker with at-least-once delivery;
consumers deduplicate on the event id. The default broker is in-memory (offline);
a RabbitMQ broker implements the same `Broker` protocol.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from domain.shared.ids import new_id
from pf_platform.database.models import OutboxRow


@dataclass(slots=True)
class OutboxEvent:
    id: str
    tenant_id: str
    aggregate_id: str
    type: str
    payload: dict[str, Any] = field(default_factory=dict)
    created_at: str = ""


class Broker(Protocol):
    def publish(self, event: OutboxEvent) -> None: ...


class InMemoryBroker:
    """Offline broker used by the reference build and tests."""

    def __init__(self) -> None:
        self.published: list[OutboxEvent] = []

    def publish(self, event: OutboxEvent) -> None:
        self.published.append(event)


class OutboxRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def append(self, event: OutboxEvent) -> OutboxEvent:
        row = OutboxRow(
            id=event.id or new_id("evt"),
            tenant_id=event.tenant_id,
            aggregate_id=event.aggregate_id,
            type=event.type,
            payload=event.payload,
            published=False,
            created_at=event.created_at,
        )
        self.session.add(row)
        return OutboxEvent(
            row.id, row.tenant_id, row.aggregate_id, row.type, row.payload, row.created_at
        )

    def pending(self) -> list[OutboxEvent]:
        rows = self.session.scalars(
            select(OutboxRow).where(OutboxRow.published.is_(False))
        )
        return [
            OutboxEvent(r.id, r.tenant_id, r.aggregate_id, r.type, r.payload, r.created_at)
            for r in rows
        ]

    def mark_published(self, event_id: str) -> None:
        row = self.session.get(OutboxRow, event_id)
        if row is not None:
            row.published = True

    def publish_pending(self, broker: Broker) -> int:
        published = 0
        for event in self.pending():
            broker.publish(event)
            self.mark_published(event.id)
            published += 1
        self.session.commit()
        return published