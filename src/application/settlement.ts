import type { Database, Invoice, Payment } from "@/domain/model";
import { hashPayload } from "@/domain/hash";
import { newId } from "@/domain/ids";
import { recordAudit } from "./audit-log";

export interface SettlementOptions {
  approvalId?: string;
  actorId: string;
  now: string;
  runId?: string;
}

export interface SettlementResult {
  payment: Payment;
  idempotentReplay: boolean;
}

/**
 * The only path that writes a payment. It is idempotent on
 * `settle:<invoiceId>:v<invoiceVersion>`: replaying the same settlement
 * (retries, duplicate events, worker recovery) returns the existing payment
 * instead of moving money twice.
 */
export function settleInvoice(
  db: Database,
  invoice: Invoice,
  options: SettlementOptions,
): SettlementResult {
  const idempotencyKey = `settle:${invoice.id}:v${invoice.version}`;
  const existing = db.payments.find(
    (payment) => payment.idempotencyKey === idempotencyKey,
  );

  if (existing) {
    invoice.status = "PAID";
    return { payment: existing, idempotentReplay: true };
  }

  const payment: Payment = {
    id: newId("pay"),
    tenantId: invoice.tenantId,
    invoiceId: invoice.id,
    approvalId: options.approvalId,
    amountMinor: invoice.totalMinor,
    currency: invoice.currency,
    reference: `PAY-${invoice.number.replace(/^INV-/, "")}-${db.payments.length + 1}`,
    idempotencyKey,
    status: "EXECUTED",
    executedAt: options.now,
  };

  db.payments.push(payment);
  invoice.status = "PAID";

  recordAudit(db, {
    caseId: invoice.id,
    type: "payment.executed",
    actorType: "SYSTEM",
    actorId: "settlement-service",
    summary: `Settlement executed · ${payment.reference}`,
    payload: {
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      paymentId: payment.id,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      approvalId: options.approvalId ?? null,
      idempotencyKey,
    },
    createdAt: options.now,
  });

  recordAudit(db, {
    caseId: invoice.id,
    type: "decision.receipt",
    actorType: "SYSTEM",
    actorId: "receipt-service",
    summary: `Decision receipt sealed for ${invoice.number}`,
    payload: {
      invoiceId: invoice.id,
      invoiceVersion: invoice.version,
      invoiceHash: hashPayload({
        id: invoice.id,
        version: invoice.version,
        totalMinor: invoice.totalMinor,
        lines: invoice.lines,
      }),
      supplierId: invoice.supplierId,
      purchaseOrderId: invoice.poId,
      matchStatus: invoice.match?.status ?? "UNKNOWN",
      expectedMinor: invoice.match?.expectedTotalMinor ?? null,
      exposureMinor: invoice.match?.exposureMinor ?? null,
      policyVersion: invoice.policy?.policyVersion ?? null,
      policyOutcome: invoice.policy?.outcome ?? null,
      reasonCodes: invoice.policy?.reasonCodes ?? [],
      approvalId: options.approvalId ?? null,
      paymentId: payment.id,
      agentRunId: options.runId ?? null,
    },
    createdAt: options.now,
  });

  return { payment, idempotentReplay: false };
}
