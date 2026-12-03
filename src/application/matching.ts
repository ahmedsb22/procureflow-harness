import type { Database, Invoice, MatchResult } from "@/domain/model";
import { reconcile } from "@/domain/reconciliation";

/** Builds the deterministic three-way match for an invoice case. */
export function buildMatch(
  db: Database,
  invoice: Invoice,
  tolerancePct: number,
): MatchResult {
  const purchaseOrder = db.purchaseOrders.find(
    (entry) => entry.id === invoice.poId && entry.tenantId === invoice.tenantId,
  );
  if (!purchaseOrder) {
    throw new Error(`Purchase order ${invoice.poId} not found for invoice ${invoice.id}`);
  }

  const receipts = db.goodsReceipts.filter(
    (receipt) => receipt.poId === purchaseOrder.id,
  );
  const receivedByLine = new Map<string, number>();
  for (const receipt of receipts) {
    for (const line of receipt.lines) {
      receivedByLine.set(
        line.poLineId,
        (receivedByLine.get(line.poLineId) ?? 0) + line.quantity,
      );
    }
  }

  return reconcile({
    currency: invoice.currency,
    poCurrency: purchaseOrder.currency,
    tolerancePct,
    lines: invoice.lines.map((line) => {
      const poLine = purchaseOrder.lines.find(
        (candidate) => candidate.id === line.poLineId,
      );
      return {
        poLineId: line.poLineId,
        sku: poLine?.sku ?? "UNKNOWN",
        description: poLine?.description ?? line.description,
        poQuantity: poLine?.quantity ?? 0,
        receivedQuantity: receivedByLine.get(line.poLineId) ?? 0,
        invoicedQuantity: line.quantity,
        poUnitPriceMinor: poLine?.unitPriceMinor ?? 0,
        invoiceUnitPriceMinor: line.unitPriceMinor,
      };
    }),
  });
}
