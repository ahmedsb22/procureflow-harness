import { describe, expect, it } from "vitest";
import { computeKpis } from "@/application/metrics";
import { verifyAuditChain } from "@/domain/audit";
import { createSeedDb } from "@/infrastructure/seed";

describe("tamper-evident audit chain", () => {
  it("seeded ledger verifies end-to-end", () => {
    const db = createSeedDb();
    const verification = verifyAuditChain(db.auditEvents);
    expect(verification.valid).toBe(true);
    expect(verification.checked).toBe(db.auditEvents.length);
    expect(db.auditEvents[0]!.prevHash).toBe("0".repeat(64));
  });

  it("audit_chain_tamper_detection — editing a historical payload breaks the chain at that event", () => {
    const db = createSeedDb();
    const target = db.auditEvents[3]!;
    target.payload.invoiceId = "inv_tampered";

    const verification = verifyAuditChain(db.auditEvents);
    expect(verification.valid).toBe(false);
    expect(verification.brokenAtSeq).toBe(target.seq);
    expect(verification.reason).toContain("Payload hash mismatch");
  });

  it("every settled invoice carries a decision receipt", () => {
    const db = createSeedDb();
    const kpis = computeKpis(db);
    expect(kpis.auditCoveragePct).toBe(100);
    const paid = db.invoices.filter((invoice) => invoice.status === "PAID");
    for (const invoice of paid) {
      expect(
        db.auditEvents.some(
          (event) => event.caseId === invoice.id && event.type === "decision.receipt",
        ),
      ).toBe(true);
    }
  });

  it("pending approvals keep 100% of their exposure out of the payment ledger", () => {
    const db = createSeedDb();
    const pending = db.approvals.filter((approval) => approval.status === "PENDING");
    expect(pending.length).toBeGreaterThan(0);
    for (const approval of pending) {
      expect(db.payments.some((payment) => payment.invoiceId === approval.invoiceId)).toBe(false);
    }
  });
});
