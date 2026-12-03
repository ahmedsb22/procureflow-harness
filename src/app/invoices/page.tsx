import Link from "next/link";
import { ChevronRight, Filter, ReceiptText } from "lucide-react";
import type { Currency } from "@/domain/model";
import { InvoiceIntake, type IntakePoOption } from "@/components/invoice-intake";
import { InvoiceStatusBadge, MatchBadge } from "@/components/status";
import {
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
} from "@/components/ui";
import { formatMoney } from "@/domain/money";
import { getDb } from "@/infrastructure/db";
import { relativeTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "ALL", label: "All cases" },
  { key: "PENDING_APPROVAL", label: "Awaiting approval" },
  { key: "PAID", label: "Settled" },
  { key: "BLOCKED", label: "Blocked" },
] as const;

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const params = await searchParams;
  const db = await getDb();
  const filter = FILTERS.some((entry) => entry.key === params.status)
    ? params.status
    : "ALL";

  const supplierById = new Map(db.suppliers.map((supplier) => [supplier.id, supplier]));
  const poById = new Map(db.purchaseOrders.map((order) => [order.id, order]));

  const invoices = [...db.invoices]
    .filter((invoice) => filter === "ALL" || invoice.status === filter)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  const receivedByPoLine = new Map<string, number>();
  for (const receipt of db.goodsReceipts) {
    for (const line of receipt.lines) {
      receivedByPoLine.set(
        line.poLineId,
        (receivedByPoLine.get(line.poLineId) ?? 0) + line.quantity,
      );
    }
  }

  const options: IntakePoOption[] = db.purchaseOrders
    .filter((order) => order.status !== "CLOSED")
    .map((order) => ({
    id: order.id,
    number: order.number,
    supplierId: order.supplierId,
    supplierName: supplierById.get(order.supplierId)?.legalName ?? "Unknown supplier",
    currency: order.currency as Currency,
    lines: order.lines.map((line) => ({
      id: line.id,
      sku: line.sku,
      description: line.description,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
      receivedQuantity: receivedByPoLine.get(line.id) ?? 0,
    })),
    }));

  return (
    <>
      <PageHeader
        eyebrow="Accounts payable · Procure-to-Pay"
        title="Invoice workspace"
        description="Ingest a supplier document and watch the supervised pipeline normalize it, verify the supplier, run a deterministic three-way match and route the case through policy."
        actions={
          <>
            <ButtonLink href="/procurement" variant="secondary">
              Purchase orders
            </ButtonLink>
            <InvoiceIntake options={options} />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((entry) => {
            const count =
              entry.key === "ALL"
                ? db.invoices.length
                : db.invoices.filter((invoice) => invoice.status === entry.key).length;
            const active = filter === entry.key;
            return (
              <Link
                key={entry.key}
                href={entry.key === "ALL" ? "/invoices" : `/invoices?status=${entry.key}`}
                className={
                  active
                    ? "inline-flex items-center gap-1.5 rounded-md border border-accent/25 bg-accent/10 px-2.5 py-1.5 text-[11px] font-medium text-accent"
                    : "inline-flex items-center gap-1.5 rounded-md border border-line bg-panel px-2.5 py-1.5 text-[11px] text-muted transition-colors hover:text-ink"
                }
              >
                {entry.label}
                <span className={active ? "num text-[9.5px] opacity-75" : "num text-[9.5px] text-subtle"}>
                  {count}
                </span>
              </Link>
            );
          })}
        </div>
        <p className="flex items-center gap-1.5 text-[10.5px] text-subtle">
          <Filter size={11} />
          {invoices.length} case{invoices.length === 1 ? "" : "s"} in view · tenant scoped
        </p>
      </div>

      <Card>
        <CardHeader
          title="Case queue"
          subtitle="Three-way match status is computed deterministically, never by the model"
          action={
            <span className="hidden items-center gap-1.5 rounded-md border border-line bg-raised px-2 py-1 text-[9.5px] text-muted sm:inline-flex">
              <ReceiptText size={10} className="text-accent" />
              durable case state
            </span>
          }
        />
        {invoices.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={16} />}
            title="No cases match this filter"
            description="Ingest a new supplier invoice or switch filters to inspect existing cases."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head px-5 py-3">Invoice</th>
                  <th className="table-head px-3 py-3">Supplier</th>
                  <th className="table-head px-3 py-3">Purchase order</th>
                  <th className="table-head px-3 py-3">Three-way match</th>
                  <th className="table-head px-3 py-3 text-right">Net</th>
                  <th className="table-head px-3 py-3 text-right">Gross</th>
                  <th className="table-head px-3 py-3">State</th>
                  <th className="table-head px-3 py-3 text-right">Age</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => {
                  const supplier = supplierById.get(invoice.supplierId);
                  const order = poById.get(invoice.poId);
                  return (
                    <tr
                      key={invoice.id}
                      className="group border-b border-line-soft/70 transition-colors last:border-0 hover:bg-raised/40"
                    >
                      <td className="px-5 py-3.5">
                        <Link href={`/invoices/${invoice.id}`} className="block">
                          <p className="mono text-[11.5px] font-medium text-ink group-hover:text-accent">
                            {invoice.number}
                          </p>
                          <p className="mt-0.5 text-[10px] text-subtle">
                            {invoice.source.toLowerCase()} · confidence{" "}
                            {(invoice.extractionConfidence * 100).toFixed(1)}%
                          </p>
                        </Link>
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-3.5 text-[11.5px] text-muted">
                        {supplier?.legalName ?? "—"}
                      </td>
                      <td className="mono px-3 py-3.5 text-[10.5px] text-subtle">
                        {order?.number ?? "—"}
                      </td>
                      <td className="px-3 py-3.5">
                        <MatchBadge status={invoice.match?.status} />
                      </td>
                      <td className="num px-3 py-3.5 text-right text-[11.5px] text-muted">
                        {formatMoney(invoice.netMinor, invoice.currency)}
                      </td>
                      <td className="num px-3 py-3.5 text-right text-[11.5px] font-medium text-ink">
                        {formatMoney(invoice.totalMinor, invoice.currency)}
                      </td>
                      <td className="px-3 py-3.5">
                        <InvoiceStatusBadge status={invoice.status} />
                      </td>
                      <td className="px-3 py-3.5 text-right text-[10.5px] text-subtle">
                        {relativeTime(invoice.receivedAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          aria-label={`Open ${invoice.number}`}
                          className="inline-flex text-subtle transition-colors hover:text-accent"
                        >
                          <ChevronRight size={14} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="mt-3 text-[10.5px] leading-relaxed text-subtle">
        Scenario tip: choose <span className="mono text-muted">PO-2026-0142</span> and ingest
        with the default lines to reproduce the over-receipt exception. Raise the HX-220 unit
        price to <span className="mono text-muted">50.00</span> to reproduce the full
        €12,500-vs-€11,100 case from the seeded evidence pack.
      </p>
    </>
  );
}
