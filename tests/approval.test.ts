import { describe, expect, it } from "vitest";
import { decideApproval } from "@/application/approvals";
import { settleInvoice } from "@/application/settlement";
import { createSeedDb } from "@/infrastructure/seed";

const now = "2026-06-01T12:00:00.000Z";

describe("governed execution", () => {
  it("approval releases settlement exactly once and records the approver", () => {
    const db = createSeedDb();
    const invoice = db.invoices.find((entry) => entry.number === "INV-2026-8852")!;
    const approval = db.approvals.find((entry) => entry.invoiceId === invoice.id)!;
    const paymentsBefore = db.payments.length;

    const result = decideApproval(db, approval.id, {
      decision: "APPROVED",
      actor: "finance.manager@northwind.example",
      comment: "Credit note accepted.",
      now,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invoice.status).toBe("PAID");
    expect(result.approval.status).toBe("APPROVED");
    expect(result.approval.decidedBy).toBe("finance.manager@northwind.example");
    expect(db.payments).toHaveLength(paymentsBefore + 1);
    expect(result.payment?.approvalId).toBe(approval.id);
    expect(db.auditEvents.some((event) => event.type === "decision.receipt")).toBe(true);
  });

  it("approval_invalidated_on_payload_change — a modified invoice cannot reuse its approval", () => {
    const db = createSeedDb();
    const invoice = db.invoices.find((entry) => entry.number === "INV-2026-8852")!;
    const approval = db.approvals.find((entry) => entry.invoiceId === invoice.id)!;
    const paymentsBefore = db.payments.length;

    // Simulate a supplier resubmitting a corrected invoice after review started.
    invoice.lines[0]!.unitPriceMinor = 4_800;
    invoice.totalMinor -= 40_000;
    invoice.version += 1;

    const result = decideApproval(db, approval.id, {
      decision: "APPROVED",
      actor: "finance.manager@northwind.example",
      now,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("APPROVAL_BINDING_INVALIDATED");
    expect(result.status).toBe(409);
    expect(approval.status).toBe("INVALIDATED");
    expect(invoice.status).toBe("BLOCKED");
    expect(db.payments).toHaveLength(paymentsBefore);
    expect(
      db.auditEvents.some((event) => event.type === "approval.invalidated"),
    ).toBe(true);
  });

  it("settlement_idempotency — replaying settlement never writes a second payment", () => {
    const db = createSeedDb();
    const paid = db.invoices.find((invoice) => invoice.status === "PAID")!;
    const paymentsBefore = db.payments.length;

    const first = settleInvoice(db, paid, { actorId: "test", now });
    const second = settleInvoice(db, paid, { actorId: "test", now });

    expect(first.idempotentReplay).toBe(true);
    expect(second.payment.id).toBe(first.payment.id);
    expect(db.payments).toHaveLength(paymentsBefore);
  });

  it("a rejected approval leaves no payment instruction", () => {
    const db = createSeedDb();
    const invoice = db.invoices.find((entry) => entry.number === "INV-2026-8852")!;
    const approval = db.approvals.find((entry) => entry.invoiceId === invoice.id)!;
    const paymentsBefore = db.payments.length;

    const result = decideApproval(db, approval.id, {
      decision: "REJECTED",
      actor: "finance.manager@northwind.example",
      comment: "Awaiting corrected invoice.",
      now,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invoice.status).toBe("REJECTED");
    expect(result.payment).toBeUndefined();
    expect(db.payments).toHaveLength(paymentsBefore);
  });

  it("duplicate_invoice_blocked — seeded resubmission never received a second payment", () => {
    const db = createSeedDb();
    const duplicates = db.invoices.filter((invoice) => invoice.number === "INV-2026-8834");
    expect(duplicates).toHaveLength(2);
    const blocked = duplicates.find((invoice) => invoice.status === "BLOCKED")!;
    expect(blocked.policy?.reasonCodes).toContain("DUPLICATE_INVOICE");
    expect(blocked.duplicateOf).toBeDefined();
    expect(db.payments.filter((payment) => payment.invoiceId === blocked.id)).toHaveLength(0);
  });

  it("compliance-blocked supplier cannot be approved into a payment", () => {
    const db = createSeedDb();
    const invoice = db.invoices.find((entry) => entry.number === "INV-VX-2291")!;
    expect(invoice.status).toBe("BLOCKED");
    expect(invoice.policy?.reasonCodes).toContain("SUPPLIER_NOT_APPROVED");
    expect(db.approvals.filter((approval) => approval.invoiceId === invoice.id)).toHaveLength(0);
    expect(db.payments.filter((payment) => payment.invoiceId === invoice.id)).toHaveLength(0);
  });
});
