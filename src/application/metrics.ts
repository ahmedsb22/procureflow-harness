import { formatMoney } from "@/domain/money";
import type { Database, Invoice, Supplier } from "@/domain/model";

export interface SupplierExposure {
  supplier: Supplier;
  invoice: Invoice;
  approvalId?: string;
  amountMinor: number;
}

export interface Kpis {
  totalCases: number;
  autoSettled: number;
  stpPct: number;
  exceptionRate: number;
  matchRatePct: number;
  pendingApprovals: number;
  pendingExposureMinor: number;
  settledMinor: number;
  blocked: number;
  auditCoveragePct: number;
  avgResolutionHours: number;
  suppliersAtRisk: number;
}

export function computeKpis(db: Database): Kpis {
  const invoices = db.invoices;
  const totalCases = invoices.length;
  const autoSettled = db.payments.filter((payment) => !payment.approvalId).length;
  const eligible = invoices.filter((invoice) => invoice.status !== "BLOCKED").length;
  const withMatch = invoices.filter((invoice) => invoice.match);
  const exceptions = withMatch.filter(
    (invoice) => invoice.match && invoice.match.status !== "MATCHED",
  ).length;
  const matched = withMatch.filter(
    (invoice) => invoice.match?.status === "MATCHED",
  ).length;

  const pending = db.approvals.filter((approval) => approval.status === "PENDING");
  const settledInvoices = invoices.filter((invoice) => invoice.status === "PAID");
  const withReceipt = settledInvoices.filter((invoice) =>
    db.auditEvents.some(
      (event) => event.caseId === invoice.id && event.type === "decision.receipt",
    ),
  ).length;

  const resolutionHours = settledInvoices
    .map((invoice) => {
      const payment = db.payments.find((entry) => entry.invoiceId === invoice.id);
      if (!payment) return null;
      return (
        (new Date(payment.executedAt).getTime() - new Date(invoice.receivedAt).getTime()) /
        3_600_000
      );
    })
    .filter((value): value is number => value !== null && value >= 0);

  return {
    totalCases,
    autoSettled,
    stpPct: eligible === 0 ? 0 : Math.round((autoSettled / eligible) * 100),
    exceptionRate:
      withMatch.length === 0 ? 0 : Math.round((exceptions / withMatch.length) * 100),
    matchRatePct:
      withMatch.length === 0 ? 0 : Math.round((matched / withMatch.length) * 100),
    pendingApprovals: pending.length,
    pendingExposureMinor: pending.reduce(
      (sum, approval) => sum + approval.amountMinor,
      0,
    ),
    settledMinor: db.payments.reduce((sum, payment) => sum + payment.amountMinor, 0),
    blocked: invoices.filter((invoice) => invoice.status === "BLOCKED").length,
    auditCoveragePct:
      settledInvoices.length === 0
        ? 100
        : Math.round((withReceipt / settledInvoices.length) * 100),
    avgResolutionHours:
      resolutionHours.length === 0
        ? 0
        : Math.round(
            (resolutionHours.reduce((sum, hours) => sum + hours, 0) /
              resolutionHours.length) *
              10,
          ) / 10,
    suppliersAtRisk: db.suppliers.filter(
      (supplier) => supplier.status !== "APPROVED" || supplier.riskScore >= 60,
    ).length,
  };
}

export function pendingExposure(db: Database): SupplierExposure[] {
  const result: SupplierExposure[] = [];
  for (const approval of db.approvals) {
    if (approval.status !== "PENDING") continue;
    const invoice = db.invoices.find((entry) => entry.id === approval.invoiceId);
    if (!invoice) continue;
    const supplier = db.suppliers.find((entry) => entry.id === invoice.supplierId);
    if (!supplier) continue;
    result.push({
      supplier,
      invoice,
      approvalId: approval.id,
      amountMinor: approval.amountMinor,
    });
  }
  return result;
}

export function formatExposure(minor: number, currency: "EUR" | "USD" | "GBP" = "EUR") {
  return formatMoney(minor, currency);
}
