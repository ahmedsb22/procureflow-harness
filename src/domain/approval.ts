import type { Approval, Invoice } from "./model";
import { hashPayload } from "./hash";

/**
 * Approvals are cryptographically bound to the exact transaction payload they
 * authorise. If the invoice changes (amount, lines, supplier, version) the
 * stored hash no longer matches and the approval is invalidated at execution
 * time — an approval can never be replayed onto modified financial data.
 */
export function approvalBindingHash(invoice: Invoice, policyVersion: string): string {
  return hashPayload({
    action: "invoice.settle",
    invoiceId: invoice.id,
    invoiceVersion: invoice.version,
    invoiceNumber: invoice.number,
    tenantId: invoice.tenantId,
    supplierId: invoice.supplierId,
    poId: invoice.poId,
    currency: invoice.currency,
    amountMinor: invoice.totalMinor,
    lines: invoice.lines
      .map((line) => ({
        poLineId: line.poLineId,
        quantity: line.quantity,
        unitPriceMinor: line.unitPriceMinor,
      }))
      .sort((a, b) => a.poLineId.localeCompare(b.poLineId)),
    policyVersion,
  });
}

export function approvalIsExpired(approval: Approval, now: string): boolean {
  return new Date(approval.expiresAt).getTime() <= new Date(now).getTime();
}

export function approvalMatchesInvoice(
  approval: Approval,
  invoice: Invoice,
): boolean {
  return approval.payloadHash === approvalBindingHash(invoice, approval.policyVersion);
}
