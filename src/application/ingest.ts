import { newId } from "@/domain/ids";
import type {
  AgentRun,
  Currency,
  Database,
  Invoice,
  InvoiceLine,
  InvoiceSource,
} from "@/domain/model";
import { recordAudit } from "./audit-log";
import { runInvoicePipeline } from "./pipeline";

export interface IngestLineInput {
  poLineId: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface IngestInvoiceInput {
  supplierId: string;
  poId: string;
  number: string;
  lines: IngestLineInput[];
  taxRatePct?: number;
  source?: InvoiceSource;
  receivedAt?: string;
  /** Processing timestamp override used by deterministic seed data. */
  processedAt?: string;
}

export type IngestInvoiceResult =
  | { ok: true; invoice: Invoice; run: AgentRun }
  | { ok: false; status: number; error: string; code: string };

function normalizeInvoiceNumber(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function ingestInvoice(
  db: Database,
  input: IngestInvoiceInput,
): IngestInvoiceResult {
  const now = input.processedAt ?? new Date().toISOString();
  const receivedAt = input.receivedAt ?? now;

  const supplier = db.suppliers.find(
    (entry) => entry.id === input.supplierId && entry.tenantId === db.tenant.id,
  );
  if (!supplier) {
    return { ok: false, status: 404, error: "Supplier not found in tenant", code: "SUPPLIER_NOT_FOUND" };
  }

  const purchaseOrder = db.purchaseOrders.find(
    (entry) => entry.id === input.poId && entry.tenantId === db.tenant.id,
  );
  if (!purchaseOrder) {
    return { ok: false, status: 404, error: "Purchase order not found", code: "PO_NOT_FOUND" };
  }
  if (purchaseOrder.supplierId !== supplier.id) {
    return {
      ok: false,
      status: 422,
      error: "Purchase order belongs to a different supplier",
      code: "PO_SUPPLIER_MISMATCH",
    };
  }

  const number = input.number.trim();
  if (number.length < 3) {
    return { ok: false, status: 422, error: "Invoice number is too short", code: "INVALID_NUMBER" };
  }
  if (input.lines.length === 0) {
    return { ok: false, status: 422, error: "At least one invoice line is required", code: "NO_LINES" };
  }

  const invoiceLines: InvoiceLine[] = [];
  for (const line of input.lines) {
    const poLine = purchaseOrder.lines.find((entry) => entry.id === line.poLineId);
    if (!poLine) {
      return {
        ok: false,
        status: 422,
        error: `Line ${line.poLineId} does not exist on ${purchaseOrder.number}`,
        code: "UNKNOWN_PO_LINE",
      };
    }
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      return { ok: false, status: 422, error: "Invoice quantities must be positive integers", code: "INVALID_QUANTITY" };
    }
    if (!Number.isInteger(line.unitPriceMinor) || line.unitPriceMinor <= 0) {
      return { ok: false, status: 422, error: "Unit prices must be positive integer minor units", code: "INVALID_PRICE" };
    }
    invoiceLines.push({
      id: newId("lin"),
      poLineId: poLine.id,
      description: poLine.description,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
    });
  }

  const normalized = normalizeInvoiceNumber(number);
  const duplicate = db.invoices.find(
    (candidate) =>
      candidate.tenantId === db.tenant.id &&
      candidate.supplierId === supplier.id &&
      normalizeInvoiceNumber(candidate.number) === normalized,
  );

  const netMinor = invoiceLines.reduce(
    (sum, line) => sum + line.quantity * line.unitPriceMinor,
    0,
  );
  const taxRatePct = input.taxRatePct ?? 19;
  const taxMinor = Math.round((netMinor * taxRatePct) / 100);

  const invoice: Invoice = {
    id: newId("inv"),
    tenantId: db.tenant.id,
    number,
    supplierId: supplier.id,
    poId: purchaseOrder.id,
    currency: purchaseOrder.currency as Currency,
    lines: invoiceLines,
    netMinor,
    taxRatePct,
    taxMinor,
    totalMinor: netMinor + taxMinor,
    status: "PROCESSING",
    version: 1,
    source: input.source ?? "MANUAL",
    receivedAt,
    dueDate: new Date(
      new Date(receivedAt).getTime() + supplier.paymentTermsDays * 86_400_000,
    ).toISOString(),
    extractionConfidence: input.source === "MANUAL" ? 1 : 0.972,
    documentRef: `doc://${number.toLowerCase()}.pdf`,
    duplicateOf: duplicate?.id,
  };

  db.invoices.push(invoice);

  recordAudit(db, {
    caseId: invoice.id,
    type: "invoice.received",
    actorType: "SYSTEM",
    actorId: "ingress-api",
    summary: `Invoice ${invoice.number} received via ${invoice.source.toLowerCase()}`,
    payload: {
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      supplierId: invoice.supplierId,
      purchaseOrderId: invoice.poId,
      netMinor: invoice.netMinor,
      totalMinor: invoice.totalMinor,
      currency: invoice.currency,
      duplicateOf: invoice.duplicateOf ?? null,
      documentRef: invoice.documentRef,
    },
    createdAt: receivedAt,
  });

  const run = runInvoicePipeline(db, invoice, { now, receivedAt });
  return { ok: true, invoice, run };
}
