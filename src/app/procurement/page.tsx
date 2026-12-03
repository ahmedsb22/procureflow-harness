import Link from "next/link";
import { ArrowUpRight, PackageCheck, ShoppingCart, Truck } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader, Progress } from "@/components/ui";
import { formatMoney } from "@/domain/money";
import type { Supplier } from "@/domain/model";
import { getDb } from "@/infrastructure/db";
import { formatDate, humanize, type Tone } from "@/lib/format";

export const dynamic = "force-dynamic";

function supplierTone(status: Supplier["status"]): Tone {
  return status === "APPROVED" ? "emerald" : status === "BLOCKED" ? "rose" : "amber";
}

export default async function ProcurementPage() {
  const db = await getDb();
  const supplierById = new Map(db.suppliers.map((supplier) => [supplier.id, supplier]));

  const receivedByLine = new Map<string, number>();
  for (const receipt of db.goodsReceipts) {
    for (const line of receipt.lines) {
      receivedByLine.set(
        line.poLineId,
        (receivedByLine.get(line.poLineId) ?? 0) + line.quantity,
      );
    }
  }

  const invoicedByLine = new Map<string, number>();
  for (const invoice of db.invoices) {
    if (invoice.status === "BLOCKED") continue;
    for (const line of invoice.lines) {
      invoicedByLine.set(
        line.poLineId,
        (invoicedByLine.get(line.poLineId) ?? 0) + line.quantity,
      );
    }
  }

  const committedMinor = db.purchaseOrders.reduce((sum, order) => sum + order.totalMinor, 0);
  const receivedValueMinor = db.purchaseOrders.reduce((sum, order) => {
    return (
      sum +
      order.lines.reduce(
        (lineSum, line) =>
          lineSum +
          Math.min(line.quantity, receivedByLine.get(line.id) ?? 0) * line.unitPriceMinor,
        0,
      )
    );
  }, 0);
  const openOrders = db.purchaseOrders.filter((order) => order.status !== "CLOSED").length;

  return (
    <>
      <PageHeader
        eyebrow="Procure-to-Pay · upstream"
        title="Purchase orders & receiving"
        description="Orders, goods receipts and supplier compliance are the deterministic ground truth for every match. In production these records are mirrored from the ERP through scoped MCP tools."
        actions={
          <Link
            href="/invoices"
            className="focus-ring inline-flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/15 px-3 py-1.5 text-[12px] font-medium text-accent"
          >
            Invoice workspace <ArrowUpRight size={12} />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Purchase orders", value: String(db.purchaseOrders.length), hint: `${openOrders} still receiving` },
          { label: "Committed spend", value: formatMoney(committedMinor, "EUR", { compact: true }), hint: "sum of issued POs" },
          { label: "Accepted value", value: formatMoney(receivedValueMinor, "EUR", { compact: true }), hint: "min(ordered, received)" },
          {
            label: "Goods receipts",
            value: String(db.goodsReceipts.length),
            hint: `${db.goodsReceipts.filter((receipt) => receipt.receivedAt > new Date(Date.now() - 7 * 86400000).toISOString()).length} in last 7 days`,
          },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="label">{stat.label}</p>
            <p className="num mt-2 text-[20px] font-semibold tracking-tight text-ink">{stat.value}</p>
            <p className="mt-1 text-[10px] text-subtle">{stat.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-3 space-y-3">
        {db.purchaseOrders.map((order) => {
          const supplier = supplierById.get(order.supplierId);
          const receivedTotal = order.lines.reduce(
            (sum, line) => sum + Math.min(line.quantity, receivedByLine.get(line.id) ?? 0),
            0,
          );
          const orderedTotal = order.lines.reduce((sum, line) => sum + line.quantity, 0);
          const receivedPct = orderedTotal === 0 ? 0 : (receivedTotal / orderedTotal) * 100;
          const receipts = db.goodsReceipts.filter((receipt) => receipt.poId === order.id);
          return (
            <Card key={order.id}>
              <CardHeader
                eyebrow={`${supplier?.country ?? "—"} · ${supplier?.category ?? "Uncategorised"} · created ${formatDate(order.createdAt)}`}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="mono text-[13px]">{order.number}</span>
                    <Badge tone={order.status === "CLOSED" ? "slate" : "sky"}>
                      {humanize(order.status)}
                    </Badge>
                    {supplier ? (
                      <Badge tone={supplierTone(supplier.status)} dot>
                        {supplier.status === "APPROVED"
                          ? "supplier approved"
                          : humanize(supplier.status)}
                      </Badge>
                    ) : null}
                  </span>
                }
                subtitle={`${supplier?.legalName ?? "Unknown supplier"} · terms net ${supplier?.paymentTermsDays ?? "—"} · on-time ${supplier?.onTimeDeliveryPct ?? "—"}%`}
                action={
                  <div className="text-right">
                    <p className="label">Order value</p>
                    <p className="num mt-1 text-[16px] font-semibold text-ink">
                      {formatMoney(order.totalMinor, order.currency)}
                    </p>
                  </div>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="table-head px-5 py-2.5">Line</th>
                      <th className="table-head px-2 py-2.5 text-right">Ordered</th>
                      <th className="table-head px-2 py-2.5 text-right">Received</th>
                      <th className="table-head px-2 py-2.5 text-right">Invoiced</th>
                      <th className="table-head px-2 py-2.5 text-right">Unit price</th>
                      <th className="table-head px-2 py-2.5 text-right">Line total</th>
                      <th className="table-head px-5 py-2.5 text-right">Accepted value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.lines.map((line) => {
                      const received = receivedByLine.get(line.id) ?? 0;
                      const invoiced = invoicedByLine.get(line.id) ?? 0;
                      const accepted = Math.min(line.quantity, received);
                      return (
                        <tr key={line.id} className="border-b border-line-soft/60 last:border-0">
                          <td className="px-5 py-2.5">
                            <p className="mono text-[10.5px] text-ink">{line.sku}</p>
                            <p className="text-[9.5px] text-subtle">{line.description}</p>
                          </td>
                          <td className="num px-2 py-2.5 text-right text-[10.5px] text-muted">
                            {line.quantity}
                          </td>
                          <td
                            className={`num px-2 py-2.5 text-right text-[10.5px] ${
                              received < line.quantity ? "text-amber" : "text-muted"
                            }`}
                          >
                            {received}
                          </td>
                          <td className="num px-2 py-2.5 text-right text-[10.5px] text-muted">
                            {invoiced}
                          </td>
                          <td className="num px-2 py-2.5 text-right text-[10.5px] text-muted">
                            {formatMoney(line.unitPriceMinor, order.currency)}
                          </td>
                          <td className="num px-2 py-2.5 text-right text-[10.5px] text-ink">
                            {formatMoney(line.quantity * line.unitPriceMinor, order.currency)}
                          </td>
                          <td className="num px-5 py-2.5 text-right text-[10.5px] text-ink">
                            {formatMoney(accepted * line.unitPriceMinor, order.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-3 border-t border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {receipts.map((receipt) => (
                    <span
                      key={receipt.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-raised/60 px-2 py-1 text-[9.5px] text-muted"
                    >
                      <Truck size={10} className="text-blue" />
                      <span className="mono">{receipt.number}</span>
                      <span className="text-subtle">· {receipt.carrier}</span>
                    </span>
                  ))}
                  {receipts.length === 0 ? (
                    <span className="text-[9.5px] text-subtle">No goods receipt yet</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-3 sm:w-64">
                  <Progress value={receivedPct} tone={receivedPct >= 100 ? "emerald" : "amber"} />
                  <span className="num shrink-0 text-[9.5px] text-subtle">
                    {receivedPct.toFixed(0)}% received
                  </span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="flex items-start gap-3 p-4">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
            <PackageCheck size={15} />
          </span>
          <div>
            <p className="text-[12px] font-medium text-ink">Receipts are the quantity authority</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
              Accepted quantity is always min(ordered, received). Over-invoicing is detected
              line-by-line and can never auto-settle.
            </p>
          </div>
        </Card>
        <Card className="flex items-start gap-3 p-4">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue/25 bg-blue/10 text-blue">
            <ShoppingCart size={15} />
          </span>
          <div>
            <p className="text-[12px] font-medium text-ink">Orders are the price authority</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
              Invoiced unit prices are compared to the issued PO, with a policy-controlled
              tolerance — no model judgement involved.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
