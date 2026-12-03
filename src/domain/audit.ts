import type { ActorType, AuditEvent } from "./model";
import { GENESIS_HASH, hashPayload, sha256 } from "./hash";

export interface AuditEventInput {
  tenantId: string;
  caseId: string;
  type: string;
  actorType: ActorType;
  actorId: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
  id: string;
}

/**
 * Append-only, tamper-evident audit chain.
 * hash = sha256(seq | prevHash | canonical(payload))
 *
 * Verification recomputes every link, so modifying any historical payload
 * breaks the chain at that sequence number.
 */
export function appendAuditEvent(
  events: AuditEvent[],
  input: AuditEventInput,
): AuditEvent {
  const previous = events[events.length - 1];
  const prevHash = previous?.hash ?? GENESIS_HASH;
  const seq = (previous?.seq ?? 0) + 1;
  const hash = sha256(
    [String(seq), prevHash, input.tenantId, input.type, hashPayload(input.payload)].join("|"),
  );

  return {
    id: input.id,
    seq,
    tenantId: input.tenantId,
    caseId: input.caseId,
    type: input.type,
    actorType: input.actorType,
    actorId: input.actorId,
    summary: input.summary,
    payload: input.payload,
    prevHash,
    hash,
    createdAt: input.createdAt,
  };
}

export interface ChainVerification {
  valid: boolean;
  checked: number;
  brokenAtSeq?: number;
  reason?: string;
}

export function verifyAuditChain(events: AuditEvent[]): ChainVerification {
  let prevHash = GENESIS_HASH;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (!event) continue;
    const expectedSeq = index + 1;
    if (event.seq !== expectedSeq) {
      return {
        valid: false,
        checked: index,
        brokenAtSeq: event.seq,
        reason: `Sequence gap: expected ${expectedSeq}, found ${event.seq}`,
      };
    }
    if (event.prevHash !== prevHash) {
      return {
        valid: false,
        checked: index,
        brokenAtSeq: event.seq,
        reason: "Previous hash pointer does not match the chain",
      };
    }
    const recomputed = sha256(
      [
        String(event.seq),
        event.prevHash,
        event.tenantId,
        event.type,
        hashPayload(event.payload),
      ].join("|"),
    );
    if (recomputed !== event.hash) {
      return {
        valid: false,
        checked: index,
        brokenAtSeq: event.seq,
        reason: "Payload hash mismatch — record was modified after append",
      };
    }
    prevHash = event.hash;
  }
  return { valid: true, checked: events.length };
}
