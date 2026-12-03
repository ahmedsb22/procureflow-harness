import type { Database, MatchResult, PolicyDecision } from "@/domain/model";
import { activePolicy, evaluateInvoicePolicy } from "@/domain/policy";
import { buildMatch } from "./matching";

export interface PolicySimulation {
  invoiceId: string;
  invoiceNumber: string;
  match: MatchResult;
  decision: PolicyDecision;
}

/**
 * Read-only "what would policy decide?" — used by the policy simulator.
 * It shares the exact match builder and evaluator used by the agent pipeline,
 * so a simulation can never drift from real execution behaviour.
 */
export function simulatePolicy(
  db: Database,
  invoiceId: string,
): PolicySimulation | { error: string } {
  const invoice = db.invoices.find((entry) => entry.id === invoiceId);
  if (!invoice) return { error: "Invoice not found" };
  const supplier = db.suppliers.find((entry) => entry.id === invoice.supplierId);
  const purchaseOrder = db.purchaseOrders.find((entry) => entry.id === invoice.poId);
  if (!supplier || !purchaseOrder) return { error: "Invoice references unknown entities" };

  const config = activePolicy(db.policies);
  const match = buildMatch(db, invoice, config.priceTolerancePct);
  const decision = evaluateInvoicePolicy(
    {
      supplierStatus: supplier.status,
      supplierContractExpiresAt: supplier.contractExpiresAt,
      duplicateOf: invoice.duplicateOf,
      currency: invoice.currency,
      poCurrency: purchaseOrder.currency,
      amountMinor: invoice.totalMinor,
      match,
      now: new Date().toISOString(),
    },
    config,
  );

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.number,
    match,
    decision,
  };
}
