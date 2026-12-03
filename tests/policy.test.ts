import { describe, expect, it } from "vitest";
import { evaluateInvoicePolicy, type PolicyContext } from "@/domain/policy";
import type { PolicyConfig } from "@/domain/model";
import { reconcile } from "@/domain/reconciliation";

const config: PolicyConfig = {
  version: "test.1",
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  autoApproveCapMinor: 1_500_000,
  managerApprovalThresholdMinor: 2_500_000,
  execApprovalThresholdMinor: 25_000_000,
  priceTolerancePct: 2,
  allowedCurrencies: ["EUR", "USD", "GBP"],
  requireApprovedSupplier: true,
  requireValidContract: true,
  duplicateWindowDays: 180,
  approvalTtlHours: 72,
};

const now = "2026-06-01T12:00:00.000Z";

function matched(overrides: { quantity?: number; price?: number } = {}) {
  return reconcile({
    currency: "EUR",
    poCurrency: "EUR",
    tolerancePct: config.priceTolerancePct,
    lines: [
      {
        poLineId: "pol_1",
        sku: "SKU-1",
        description: "Part",
        poQuantity: 100,
        receivedQuantity: 100,
        invoicedQuantity: overrides.quantity ?? 100,
        poUnitPriceMinor: 1000,
        invoiceUnitPriceMinor: overrides.price ?? 1000,
      },
    ],
  });
}

function context(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    supplierStatus: "APPROVED",
    supplierContractExpiresAt: "2027-01-01T00:00:00.000Z",
    currency: "EUR",
    poCurrency: "EUR",
    amountMinor: 100_000,
    match: matched(),
    now,
    ...overrides,
  };
}

describe("policy-as-code guardrails", () => {
  it("allows a clean invoice inside the auto-approve cap", () => {
    const decision = evaluateInvoicePolicy(context(), config);
    expect(decision.outcome).toBe("ALLOW");
    expect(decision.reasonCodes).toHaveLength(0);
    expect(decision.checks.every((check) => check.status === "PASS")).toBe(true);
  });

  it("denies spend for a supplier pending compliance", () => {
    const decision = evaluateInvoicePolicy(context({ supplierStatus: "PENDING_COMPLIANCE" }), config);
    expect(decision.outcome).toBe("DENY");
    expect(decision.reasonCodes).toContain("SUPPLIER_NOT_APPROVED");
  });

  it("duplicate_invoice_blocked — a duplicate number is a hard denial", () => {
    const decision = evaluateInvoicePolicy(context({ duplicateOf: "inv_previous" }), config);
    expect(decision.outcome).toBe("DENY");
    expect(decision.reasonCodes).toContain("DUPLICATE_INVOICE");
  });

  it("denies an expired framework agreement", () => {
    const decision = evaluateInvoicePolicy(
      context({ supplierContractExpiresAt: "2025-01-01T00:00:00.000Z" }),
      config,
    );
    expect(decision.outcome).toBe("DENY");
    expect(decision.reasonCodes).toContain("CONTRACT_EXPIRED");
  });

  it("price_variance_escalation — variance above tolerance requires a finance manager", () => {
    const decision = evaluateInvoicePolicy(
      context({ match: matched({ price: 1100 }), amountMinor: 110_000 }),
      config,
    );
    expect(decision.outcome).toBe("REQUIRE_APPROVAL");
    expect(decision.requiredRoles).toContain("FINANCE_MANAGER");
    expect(decision.reasonCodes).toContain("VARIANCE_EXCEEDS_TOLERANCE");
  });

  it("clean spend above the manager threshold requires maker-checker", () => {
    const decision = evaluateInvoicePolicy(context({ amountMinor: 3_000_000 }), config);
    expect(decision.outcome).toBe("REQUIRE_APPROVAL");
    expect(decision.reasonCodes).toContain("MANAGER_APPROVAL_THRESHOLD_EXCEEDED");
    expect(decision.requiredRoles).toEqual(["FINANCE_MANAGER"]);
  });

  it("executive threshold demands two independent roles", () => {
    const decision = evaluateInvoicePolicy(context({ amountMinor: 30_000_000 }), config);
    expect(decision.outcome).toBe("REQUIRE_APPROVAL");
    expect(decision.requiredRoles).toEqual(
      expect.arrayContaining(["FINANCE_MANAGER", "CFO"]),
    );
  });

  it("currency mismatch is denied before any financial write", () => {
    const decision = evaluateInvoicePolicy(context({ currency: "USD" }), config);
    expect(decision.outcome).toBe("DENY");
    expect(decision.reasonCodes).toContain("CURRENCY_MISMATCH");
  });
});
