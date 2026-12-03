import { approvalIsExpired, approvalMatchesInvoice } from "@/domain/approval";
import type { Approval, Database, Invoice, Payment } from "@/domain/model";
import { recordAudit } from "./audit-log";
import { settleInvoice } from "./settlement";

export interface DecideApprovalInput {
  decision: "APPROVED" | "REJECTED";
  actor: string;
  comment?: string;
  now?: string;
}

export type DecideApprovalResult =
  | { ok: true; approval: Approval; invoice: Invoice; payment?: Payment }
  | { ok: false; status: number; error: string; code: string };

/**
 * Maker-checker execution boundary.
 * The approver's identity is recorded, the payload hash is re-derived from
 * current invoice state, and expired/invalidated approvals can never execute.
 */
export function decideApproval(
  db: Database,
  approvalId: string,
  input: DecideApprovalInput,
): DecideApprovalResult {
  const now = input.now ?? new Date().toISOString();
  const approval = db.approvals.find((entry) => entry.id === approvalId);
  if (!approval) {
    return { ok: false, status: 404, error: "Approval request not found", code: "APPROVAL_NOT_FOUND" };
  }
  if (approval.status !== "PENDING") {
    return {
      ok: false,
      status: 409,
      error: `Approval is already ${approval.status.toLowerCase()}`,
      code: "APPROVAL_NOT_PENDING",
    };
  }

  const invoice = db.invoices.find((entry) => entry.id === approval.invoiceId);
  if (!invoice) {
    return { ok: false, status: 404, error: "Invoice not found", code: "INVOICE_NOT_FOUND" };
  }

  if (approvalIsExpired(approval, now)) {
    approval.status = "EXPIRED";
    recordAudit(db, {
      caseId: invoice.id,
      type: "approval.expired",
      actorType: "SYSTEM",
      actorId: "approval-service",
      summary: `Approval ${approval.id} expired before a decision`,
      payload: { approvalId: approval.id, invoiceId: invoice.id, expiresAt: approval.expiresAt },
      createdAt: now,
    });
    return { ok: false, status: 409, error: "Approval request has expired", code: "APPROVAL_EXPIRED" };
  }

  if (input.decision === "REJECTED") {
    approval.status = "REJECTED";
    approval.decidedBy = input.actor;
    approval.decidedAt = now;
    approval.comment = input.comment;
    invoice.status = "REJECTED";

    recordAudit(db, {
      caseId: invoice.id,
      type: "approval.rejected",
      actorType: "HUMAN",
      actorId: input.actor,
      summary: `${input.actor} rejected settlement of ${invoice.number}`,
      payload: {
        approvalId: approval.id,
        invoiceId: invoice.id,
        payloadHash: approval.payloadHash,
        comment: input.comment ?? null,
        decision: input.decision,
      },
      createdAt: now,
    });

    return { ok: true, approval, invoice };
  }

  if (!approvalMatchesInvoice(approval, invoice)) {
    approval.status = "INVALIDATED";
    approval.decidedBy = input.actor;
    approval.decidedAt = now;
    approval.invalidatedReason =
      "Transaction payload changed after the approval was requested";
    invoice.status = "BLOCKED";

    recordAudit(db, {
      caseId: invoice.id,
      type: "approval.invalidated",
      actorType: "SYSTEM",
      actorId: "approval-service",
      summary: `Approval ${approval.id} invalidated — bound payload no longer matches`,
      payload: {
        approvalId: approval.id,
        invoiceId: invoice.id,
        invoiceVersion: invoice.version,
        expectedHash: approval.payloadHash,
        observedHash: null,
        reason: approval.invalidatedReason,
      },
      createdAt: now,
    });

    return {
      ok: false,
      status: 409,
      error: "Approval payload is stale. The transaction changed after approval was requested; a new approval is required.",
      code: "APPROVAL_BINDING_INVALIDATED",
    };
  }

  approval.status = "APPROVED";
  approval.decidedBy = input.actor;
  approval.decidedAt = now;
  approval.comment = input.comment;

  recordAudit(db, {
    caseId: invoice.id,
    type: "approval.approved",
    actorType: "HUMAN",
    actorId: input.actor,
    summary: `${input.actor} approved settlement of ${invoice.number}`,
    payload: {
      approvalId: approval.id,
      invoiceId: invoice.id,
      payloadHash: approval.payloadHash,
      amountMinor: approval.amountMinor,
      comment: input.comment ?? null,
      decision: input.decision,
    },
    createdAt: now,
  });

  const settlement = settleInvoice(db, invoice, {
    approvalId: approval.id,
    actorId: input.actor,
    now,
  });

  return { ok: true, approval, invoice, payment: settlement.payment };
}
