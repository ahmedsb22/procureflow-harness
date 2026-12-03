import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Clock3, History, Lock, ShieldCheck } from "lucide-react";
import { ApprovalActions } from "@/components/approval-actions";
import { ApprovalBadge, InvoiceStatusBadge, MatchBadge } from "@/components/status";
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  CheckRow,
  EmptyState,
  Money,
  PageHeader,
} from "@/components/ui";
import { formatMoney } from "@/domain/money";
import { getDb } from "@/infrastructure/db";
import { formatDateTime, humanize, relativeTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const db = await getDb();
  const pending = db.approvals
    .filter((approval) => approval.status === "PENDING")
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  const history = db.approvals
    .filter((approval) => approval.status !== "PENDING")
    .sort((a, b) => (b.decidedAt ?? b.requestedAt).localeCompare(a.decidedAt ?? a.requestedAt));

  const supplierById = new Map(db.suppliers.map((supplier) => [supplier.id, supplier]));
  const invoiceById = new Map(db.invoices.map((invoice) => [invoice.id, invoice]));
  const totalExposure = pending.reduce((sum, approval) => sum + approval.amountMinor, 0);

  return (
    <>
      <PageHeader
        eyebrow="Governance · maker-checker"
        title="Approval center"
        description="Nothing moves money without a human. Each request carries the full evidence packet and is cryptographically bound to the transaction payload reviewed — change the invoice and the approval becomes invalid."
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-[11px] text-muted">
              <ShieldCheck size={12} className="text-accent" />
              Finance manager · {db.tenant.demoUser.name}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber/25 bg-amber/10 px-3 py-1.5 text-[11px] text-amber">
              <Clock3 size={12} />
              {pending.length} pending · {formatMoney(totalExposure, "EUR", { compact: true })}
            </span>
          </>
        }
      />

      <div className="space-y-3">
        {pending.length === 0 ? (
          <Card>
            <EmptyState
              icon={<BadgeCheck size={16} />}
              title="Approval queue is clear"
              description="Every escalated case has been decided. Ingest a high-value or variance invoice to exercise the human gate again."
            />
          </Card>
        ) : (
          pending.map((approval) => {
            const invoice = invoiceById.get(approval.invoiceId);
            const supplier = invoice ? supplierById.get(invoice.supplierId) : undefined;
            const match = invoice?.match;
            const policy = invoice?.policy;
            const mismatched = match?.lines.filter((line) => line.status !== "MATCHED") ?? [];
            return (
              <Card key={approval.id} id={approval.id} className="scroll-mt-24 overflow-hidden">
                <div className="flex flex-col gap-4 border-b border-line px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={supplier?.legalName ?? "Supplier"} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/invoices/${approval.invoiceId}`}
                          className="mono text-[12.5px] font-semibold text-ink hover:text-accent"
                        >
                          {invoice?.number ?? approval.invoiceId}
                        </Link>
                        <ApprovalBadge status={approval.status} />
                        {invoice ? <InvoiceStatusBadge status={invoice.status} /> : null}
                        {match ? <MatchBadge status={match.status} /> : null}
                      </div>
                      <p className="mt-1 truncate text-[11.5px] text-muted">
                        {supplier?.legalName ?? "Unknown supplier"} · {invoice?.currency} ·
                        requested {relativeTime(approval.requestedAt)} by{" "}
                        <span className="text-subtle">{approval.requestedBy}</span>
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {approval.requiredRoles.map((role) => (
                          <span
                            key={role}
                            className="mono rounded border border-amber/25 bg-amber/10 px-1.5 py-0.5 text-[9px] text-amber"
                          >
                            {role}
                          </span>
                        ))}
                        {approval.policyVersion ? (
                          <span className="mono rounded border border-line bg-raised px-1.5 py-0.5 text-[9px] text-subtle">
                            policy {approval.policyVersion}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 lg:text-right">
                    <p className="label">Release amount</p>
                    <p className="num mt-1 text-[24px] font-semibold leading-none tracking-tight text-ink">
                      {formatMoney(approval.amountMinor, approval.currency)}
                    </p>
                    <p className="mt-1.5 text-[10px] text-subtle">
                      expires {formatDateTime(approval.expiresAt)}
                    </p>
                  </div>
                </div>

                <div className="grid gap-0 lg:grid-cols-5">
                  <div className="border-b border-line px-5 py-4 lg:col-span-3 lg:border-b-0 lg:border-r">
                    <p className="eyebrow mb-2">Evidence · line-level variance</p>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[440px] text-left">
                        <thead>
                          <tr className="border-b border-line-soft">
                            <th className="table-head py-2">Line</th>
                            <th className="table-head px-2 py-2 text-right">Accepted</th>
                            <th className="table-head px-2 py-2 text-right">Invoiced</th>
                            <th className="table-head px-2 py-2 text-right">PO price</th>
                            <th className="table-head px-2 py-2 text-right">Inv. price</th>
                            <th className="table-head px-2 py-2 text-right">Variance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(mismatched.length > 0 ? mismatched : (match?.lines ?? [])).map((line) => (
                            <tr key={line.poLineId} className="border-b border-line-soft/60 last:border-0">
                              <td className="py-2">
                                <p className="mono text-[10.5px] text-ink">{line.sku}</p>
                                <p className="max-w-[180px] truncate text-[9.5px] text-subtle">
                                  {line.description}
                                </p>
                              </td>
                              <td className="num px-2 py-2 text-right text-[10.5px] text-muted">
                                {line.acceptedQuantity}
                              </td>
                              <td className="num px-2 py-2 text-right text-[10.5px] text-ink">
                                {line.invoicedQuantity}
                              </td>
                              <td className="num px-2 py-2 text-right text-[10.5px] text-muted">
                                {formatMoney(line.poUnitPriceMinor, approval.currency)}
                              </td>
                              <td className="num px-2 py-2 text-right text-[10.5px] text-ink">
                                {formatMoney(line.invoiceUnitPriceMinor, approval.currency)}
                              </td>
                              <td className="num px-2 py-2 text-right text-[10.5px] text-amber">
                                {line.priceVariancePct > 0 ? "+" : ""}
                                {line.priceVariancePct.toFixed(1)}% ·{" "}
                                {line.quantityVariance > 0 ? "+" : ""}
                                {line.quantityVariance} qty
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {invoice?.recommendation ? (
                      <p className="mt-3 rounded-lg border border-line bg-bg/50 px-3 py-2.5 text-[10.5px] leading-relaxed text-muted">
                        <span className="font-medium text-ink">Agent recommendation · </span>
                        {invoice.recommendation}
                      </p>
                    ) : null}
                    <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
                      {policy?.checks.slice(0, 4).map((check) => (
                        <CheckRow
                          key={check.name}
                          status={check.status}
                          name={check.name}
                          detail={check.detail}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="px-5 py-4 lg:col-span-2">
                    <div className="flex items-center justify-between">
                      <p className="eyebrow">Decision control</p>
                      <span className="flex items-center gap-1 text-[9.5px] text-subtle">
                        <Lock size={10} /> payload-bound
                      </span>
                    </div>
                    <p className="hash mt-2">{approval.payloadHash}</p>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {(policy?.reasonCodes ?? []).map((code) => (
                        <span
                          key={code}
                          className="mono rounded border border-line bg-raised/70 px-1.5 py-0.5 text-[9px] text-muted"
                        >
                          {code}
                        </span>
                      ))}
                    </div>
                    <div className="mt-4">
                      <ApprovalActions
                        approvalId={approval.id}
                        amountLabel={formatMoney(approval.amountMinor, approval.currency)}
                      />
                    </div>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      <Card className="mt-4">
        <CardHeader
          eyebrow="Immutable history"
          title="Decision log"
          subtitle="Approver identity, timestamp and the exact hash reviewed are permanently recorded"
          action={
            <span className="inline-flex items-center gap-1.5 text-[10px] text-subtle">
              <History size={11} /> {history.length} decisions
            </span>
          }
        />
        {history.length === 0 ? (
          <p className="px-5 py-6 text-[11.5px] text-muted">No decisions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head px-5 py-2.5">Invoice</th>
                  <th className="table-head px-3 py-2.5">Supplier</th>
                  <th className="table-head px-3 py-2.5 text-right">Amount</th>
                  <th className="table-head px-3 py-2.5">Required roles</th>
                  <th className="table-head px-3 py-2.5">Status</th>
                  <th className="table-head px-3 py-2.5">Decided by</th>
                  <th className="table-head px-5 py-2.5 text-right">When</th>
                </tr>
              </thead>
              <tbody>
                {history.map((approval) => {
                  const invoice = invoiceById.get(approval.invoiceId);
                  const supplier = invoice ? supplierById.get(invoice.supplierId) : undefined;
                  return (
                    <tr key={approval.id} className="border-b border-line-soft/70 last:border-0">
                      <td className="px-5 py-3">
                        <Link
                          href={`/invoices/${approval.invoiceId}`}
                          className="mono text-[11px] text-ink hover:text-accent"
                        >
                          {invoice?.number ?? approval.invoiceId}
                        </Link>
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-3 text-[11px] text-muted">
                        {supplier?.legalName ?? "—"}
                      </td>
                      <td className="num px-3 py-3 text-right text-[11px] text-ink">
                        {formatMoney(approval.amountMinor, approval.currency)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {approval.requiredRoles.map((role) => (
                            <span
                              key={role}
                              className="mono rounded border border-line bg-raised px-1.5 py-0.5 text-[9px] text-subtle"
                            >
                              {role}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <ApprovalBadge status={approval.status} />
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-3 text-[10.5px] text-muted">
                        {approval.decidedBy ?? "—"}
                      </td>
                      <td className="px-5 py-3 text-right text-[10px] text-subtle">
                        {approval.decidedAt ? formatDateTime(approval.decidedAt) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="mt-3 flex items-center gap-1.5 text-[10px] text-subtle">
        <Badge tone="slate">Demo session</Badge>
        Authorisation is resolved server-side against the signed-in finance-manager role; the
        browser cannot assert an approver identity.
        <Link href="/audit" className="ml-auto inline-flex items-center gap-1 text-accent hover:underline">
          Verify audit chain <ArrowUpRight size={10} />
        </Link>
      </p>
    </>
  );
}
