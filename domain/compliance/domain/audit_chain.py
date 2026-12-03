"""Append-only, tamper-evident audit chain.

hash = sha256(seq | prevHash | tenant | type | canonical(payload))

Verification recomputes every link, so modifying any historical payload breaks
the chain at that sequence number.
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.shared.hashing import GENESIS_HASH, hash_payload, sha256
from domain.shared.model import ActorType, AuditEvent


@dataclass(slots=True)
class AuditEventInput:
    id: str
    tenant_id: str
    case_id: str
    type: str
    actor_type: ActorType
    actor_id: str
    summary: str
    payload: dict
    created_at: str


@dataclass(slots=True)
class ChainVerification:
    valid: bool
    checked: int
    broken_at_seq: int | None = None
    reason: str | None = None


def append_audit_event(events: list[AuditEvent], entry: AuditEventInput) -> AuditEvent:
    previous = events[-1] if events else None
    prev_hash = previous.hash if previous else GENESIS_HASH
    seq = (previous.seq if previous else 0) + 1
    digest = sha256(
        "|".join(
            [
                str(seq),
                prev_hash,
                entry.tenant_id,
                entry.type,
                hash_payload(entry.payload),
            ]
        )
    )
    return AuditEvent(
        id=entry.id,
        seq=seq,
        tenant_id=entry.tenant_id,
        case_id=entry.case_id,
        type=entry.type,
        actor_type=entry.actor_type,
        actor_id=entry.actor_id,
        summary=entry.summary,
        payload=entry.payload,
        prev_hash=prev_hash,
        hash=digest,
        created_at=entry.created_at,
    )


def verify_audit_chain(events: list[AuditEvent]) -> ChainVerification:
    prev_hash = GENESIS_HASH
    for index, event in enumerate(events):
        expected_seq = index + 1
        if event.seq != expected_seq:
            return ChainVerification(
                valid=False,
                checked=index,
                broken_at_seq=event.seq,
                reason=f"Sequence gap: expected {expected_seq}, found {event.seq}",
            )
        if event.prev_hash != prev_hash:
            return ChainVerification(
                valid=False,
                checked=index,
                broken_at_seq=event.seq,
                reason="Previous hash pointer does not match the chain",
            )
        recomputed = sha256(
            "|".join(
                [
                    str(event.seq),
                    event.prev_hash,
                    event.tenant_id,
                    event.type,
                    hash_payload(event.payload),
                ]
            )
        )
        if recomputed != event.hash:
            return ChainVerification(
                valid=False,
                checked=index,
                broken_at_seq=event.seq,
                reason="Payload hash mismatch — record was modified after append",
            )
        prev_hash = event.hash
    return ChainVerification(valid=True, checked=len(events))
