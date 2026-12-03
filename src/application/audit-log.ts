import type { ActorType, AuditEvent, Database } from "@/domain/model";
import { appendAuditEvent } from "@/domain/audit";
import { newId } from "@/domain/ids";

export interface RecordAuditInput {
  caseId: string;
  type: string;
  actorType: ActorType;
  actorId: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export function recordAudit(db: Database, input: RecordAuditInput): AuditEvent {
  const event = appendAuditEvent(db.auditEvents, {
    id: newId("evt"),
    tenantId: db.tenant.id,
    ...input,
  });
  db.auditEvents.push(event);
  return event;
}
