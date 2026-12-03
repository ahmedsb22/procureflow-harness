from __future__ import annotations

from sqlalchemy.orm import Session

from pf_platform.database.models import Base
from pf_platform.database.session import build_engine
from pf_platform.messaging.outbox import InMemoryBroker, OutboxEvent, OutboxRepository


def _session():
    engine = build_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    return Session(bind=engine)


def test_outbox_is_atomic_and_published_once():
    session = _session()
    repo = OutboxRepository(session)
    repo.append(
        OutboxEvent("", "t1", "inv_1", "invoice.paid", {"amount": 100}, "2026-01-01T00:00:00Z")
    )
    session.commit()  # business row + outbox row commit together

    broker = InMemoryBroker()
    assert repo.publish_pending(broker) == 1
    assert len(broker.published) == 1
    assert repo.publish_pending(broker) == 0  # no double publish


def test_outbox_pending_only_returns_unpublished():
    session = _session()
    repo = OutboxRepository(session)
    repo.append(OutboxEvent("", "t1", "inv_1", "a", {}, "2026-01-01T00:00:00Z"))
    session.commit()
    assert len(repo.pending()) == 1
    repo.publish_pending(InMemoryBroker())
    assert repo.pending() == []