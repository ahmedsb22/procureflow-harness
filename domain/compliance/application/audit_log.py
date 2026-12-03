"""Audit recording service: the only way events enter the chain."""

from __future__ import annotations

from domain.compliance.domain.audit_chain import AuditEventInput, append_audit_event
from domain.shared.ids import new_id
from domain.shared.model import ActorType, AuditEvent, Workspace


def record_audit(
    workspace: Workspace,
    *,
    case_id: str,
    type: str,
    actor_type: ActorType,
    actor_id: str,
    summary: str,
    payload: dict,
    created_at: str,
) -> AuditEvent:
    event = append_audit_event(
        workspace.audit_events,
        AuditEventInput(
            id=new_id("evt"),
            tenant_id=workspace.tenant.id,
            case_id=case_id,
            type=type,
            actor_type=actor_type,
            actor_id=actor_id,
            summary=summary,
            payload=payload,
            created_at=created_at,
        ),
    )
    workspace.audit_events.append(event)
    return event
