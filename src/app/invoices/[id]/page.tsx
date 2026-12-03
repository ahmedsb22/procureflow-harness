import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  FileText,
  Lock,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { ApprovalActions } from "@/components/approval-actions";
import { ApprovalBadge, InvoiceStatusBadge, MatchBadge, OutcomeBadge } from "@/components/status";
import {
  Badge,
  Card,
  CardHeader,
  CheckRow,
  InfoRow,
  Money,
  PageHeader,
} from "@/components/ui";
import { formatMoney } from "@/domain/money";
import { getDb } from "@/infrastructure/db";
import {
  formatDateTime,
  humanize,
  relativeTime,
  type Tone,
} from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = await getDb();
  const invoice = db.invoices.find((entry) => entry.id === id);
  if (!invoice) notFound();

  const supplier = db.suppliers.find((entry) => entry.id === invoice.supplierId);
  const purchaseOrder = db.purchaseOrders.find((entry) => entry.id === invoice.poId);
  const receipts = db.goodsReceipts.filter((receipt) => receipt.poId === invoice.poId);
  const run = db.agentRuns
    .filter((entry) => entry.invoiceId === invoice.id)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  const approval = db.approvals
    .filter((entry) => entry.invoiceId === invoice.id)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
  const payment = db.payments.find((entry) => entry.invoiceId === invoice.id);
  const events = db.auditEvents.filter((event) => event.caseId === invoice.id);
  const match = invoice.match;
  const policy = invoice.policy;

  const outcomeTone: Tone =
    invoice.status === "PAID" ? "emerald" : invoice.status === "BLOCKED" ? "rose" : "amber";

  return (
    <>
      <Link
        href="/invoices"
        className="mb-4 inline-flex items-center gap-1.5 text-[11px] text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft size={12} />
        Invoice workspace
      </Link>

      <PageHeader
        eyebrow={`Case ${invoice.id}`}
        title={invoice.number}
        description={`${supplier?.legalName ?? "Unknown supplier"} · ${purchaseOrder?.number ?? "No PO"} · received ${relativeTime(invoice.receivedAt)} via ${invoice.source.toLowerCase()}`}
        actions={
          <>
            <InvoiceStatusBadge status={invoice.status} />
            {approval?.status === "PENDING" ? (
              <Link
                href="/approvals"
                className="focus-ring inline-flex items-center gap-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-1.5 text-[12px] font-medium text-amber"
              >
                Open approval queue <ArrowUpRight size={12} />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-[11px] text-muted">
                <Lock size={11} className="text-accent" />
                Read-only evidence
              </span>
            )}
          </>
        }
      />

      <div
        className={
          invoice.status === "PAID"
            ? "mb-3 flex flex-col gap-2 rounded-xl border border-accent/25 bg-accent/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            : invoice.status === "BLOCKED"
              ? "mb-3 flex flex-col gap-2 rounded-xl border border-rose/25 bg-rose/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              : "mb-3 flex flex-col gap-2 rounded-xl border border-amber/25 bg-amber/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        }
      >
        <div className="flex items-start gap-2.5">
          {invoice.status === "PAID" ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-accent" />
          ) : invoice.status === "BLOCKED" ? (
            <XCircle size={16} className="mt-0.5 shrink-0 text-rose" />
          ) : (
            <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber" />
          )}
          <div>
            <p className="text-[12.5px] font-medium text-ink">
              {invoice.status === "PAID"
                ? `Settled through ${payment?.reference ?? "payment"}`
                : invoice.status === "BLOCKED"
                  ? "Blocked before any financial write"
                  : "Parked at a human decision gate"}
            </p>
            <p className="mt-0.5 max-w-3xl text-[11.5px] leading-relaxed text-muted">
              {policy?.summary ?? "Policy evaluation pending."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
          {policy ? <OutcomeBadge outcome={policy.outcome} /> : null}
          <Badge tone="slate">policy {policy?.policyVersion ?? "—"}</Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Invoice gross",
            value: formatMoney(invoice.totalMinor, invoice.currency),
            hint: `Net ${formatMoney(invoice.netMinor, invoice.currency)} + VAT ${invoice.taxRatePct}%`,
          },
          {
            label: "Accepted value",
            value: match ? formatMoney(match.expectedTotalMinor, invoice.currency) : "—",
            hint: "min(ordered, received) × PO price",
          },
          {
            label: "Exposure",
            value: match
              ? formatMoney(match.exposureMinor, invoice.currency, { sign: true })
              : "—",
            hint: "Signed difference vs accepted value",
            tone: (match?.exposureMinor ?? 0) > 0 ? "text-amber" : "text-ink",
          },
          {
            label: "Extraction confidence",
            value: `${(invoice.extractionConfidence * 100).toFixed(1)}%`,
            hint: `${invoice.documentRef.split("/").pop()} · sandboxed parse`,
          },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="label">{stat.label}</p>
            <p className={`num mt-2 text-[18px] font-semibold tracking-tight ${stat.tone ?? "text-ink"}`}>
              {stat.value}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-subtle">{stat.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <Card>
            <CardHeader
              eyebrow="Deterministic financial engine"
              title="Three-way reconciliation"
              subtitle={`Tolerance ${match?.tolerancePct ?? 0}% · PO ${purchaseOrder?.number ?? "—"} · ${receipts.map((receipt) => receipt.number).join(", ") || "no receipt"}`}
              action={<MatchBadge status={match?.status} />}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left">
                <thead>
                  <tr className="border-b border-line">
                    <th className="table-head px-5 py-2.5">Line</th>
                    <th className="table-head px-2 py-2.5 text-right">Ordered</th>
                    <th className="table-head px-2 py-2.5 text-right">Received</th>
                    <th className="table-head px-2 py-2.5 text-right">Accepted</th>
                    <th className="table-head px-2 py-2.5 text-right">Invoiced</th>
                    <th className="table-head px-2 py-2.5 text-right">PO price</th>
                    <th className="table-head px-2 py-2.5 text-right">Inv. price</th>
                    <th className="table-head px-2 py-2.5 text-right">Δ price</th>
                    <th className="table-head px-2 py-2.5 text-right">Δ qty</th>
                    <th className="table-head px-5 py-2.5">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {match?.lines.map((line) => (
                    <tr key={line.poLineId} className="border-b border-line-soft/70 last:border-0">
                      <td className="px-5 py-3">
                        <p className="mono text-[11px] text-ink">{line.sku}</p>
                        <p className="max-w-[180px] truncate text-[10px] text-subtle">
                          {line.description}
                        </p>
                      </td>
                      <td className="num px-2 py-3 text-right text-[11px] text-muted">
                        {line.poQuantity}
                      </td>
                      <td className="num px-2 py-3 text-right text-[11px] text-muted">
                        {line.receivedQuantity}
                      </td>
                      <td className="num px-2 py-3 text-right text-[11px] font-medium text-ink">
                        {line.acceptedQuantity}
                      </td>
                      <td className="num px-2 py-3 text-right text-[11px] text-ink">
                        {line.invoicedQuantity}
                      </td>
                      <td className="num px-2 py-3 text-right text-[11px] text-muted">
                        {formatMoney(line.poUnitPriceMinor, invoice.currency)}
                      </td>
                      <td className="num px-2 py-3 text-right text-[11px] text-ink">
                        {formatMoney(line.invoiceUnitPriceMinor, invoice.currency)}
                      </td>
                      <td
                        className={`num px-2 py-3 text-right text-[11px] ${
                          Math.abs(line.priceVariancePct) > (match.tolerancePct ?? 0)
                            ? "text-amber"
                            : "text-muted"
                        }`}
                      >
                        {line.priceVariancePct > 0 ? "+" : ""}
                        {line.priceVariancePct.toFixed(2)}%
                      </td>
                      <td
                        className={`num px-2 py-3 text-right text-[11px] ${
                          line.quantityVariance !== 0 ? "text-amber" : "text-muted"
                        }`}
                      >
                        {line.quantityVariance > 0 ? "+" : ""}
                        {line.quantityVariance}
                      </td>
                      <td className="px-5 py-3">
                        <MatchBadge status={line.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-raised/30">
                    <td className="px-5 py-3 text-[10.5px] text-subtle" colSpan={8}>
                      Accepted {formatMoney(match?.expectedTotalMinor ?? 0, invoice.currency)} ·
                      invoiced net {formatMoney(match?.invoiceTotalMinor ?? 0, invoice.currency)}
                    </td>
                    <td
                      className={`num px-2 py-3 text-right text-[11px] font-semibold ${
                        (match?.exposureMinor ?? 0) > 0 ? "text-amber" : "text-accent"
                      }`}
                      colSpan={2}
                    >
                      {formatMoney(match?.exposureMinor ?? 0, invoice.currency, { sign: true })} exposure
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {invoice.recommendation ? (
              <div className="border-t border-line px-5 py-3.5">
                <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                  <Sparkles size={13} className="mt-0.5 shrink-0 text-violet" />
                  <span>
                    <span className="font-medium text-ink">Agent recommendation · </span>
                    {invoice.recommendation}
                  </span>
                </p>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              eyebrow={run ? `Run ${run.id}` : "Agent runtime"}
              title="Supervised execution trace"
              subtitle={
                run
                  ? `${run.steps.length} stages · ${run.tokens} tokens · $${run.costUsd.toFixed(6)} · ${run.provider}`
                  : "No agent run recorded for this case"
              }
              action={
                run ? (
                  <Badge
                    tone={
                      run.status === "COMPLETED"
                        ? "emerald"
                        : run.status === "ESCALATED"
                          ? "amber"
                          : "rose"
                    }
                    dot
                  >
                    {run.status.toLowerCase()}
                  </Badge>
                ) : null
              }
            />
            <ol className="relative px-5 py-4">
              <span className="absolute left-[35px] top-8 bottom-8 w-px bg-line" aria-hidden />
              {run?.steps.map((step) => (
                <li key={step.id} className="relative flex gap-3.5 py-2.5">
                  <span
                    className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold ${
                      step.status === "OK"
                        ? "border-accent/30 bg-accent/10 text-accent"
                        : step.status === "WARN"
                          ? "border-amber/30 bg-amber/10 text-amber"
                          : "border-rose/30 bg-rose/10 text-rose"
                    }`}
                  >
                    {step.index}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[12px] font-medium text-ink">
                        {step.title}
                        <span className="mono ml-2 text-[9.5px] font-normal text-subtle">
                          {step.agent}
                        </span>
                      </p>
                      <span className="num text-[9.5px] text-subtle">{step.durationMs}ms</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{step.detail}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {step.tools.map((tool) => (
                        <span
                          key={tool.name}
                          className="mono rounded border border-line bg-raised/60 px-1.5 py-0.5 text-[9px] text-subtle"
                        >
                          {tool.name}
                        </span>
                      ))}
                      {step.evidenceRefs.map((ref) => (
                        <span
                          key={ref}
                          className="mono truncate rounded border border-line/60 px-1.5 py-0.5 text-[9px] text-subtle/70"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                    <details className="group mt-2">
                      <summary className="cursor-pointer select-none text-[10px] text-subtle hover:text-muted">
                        Tool call payloads ({step.tools.length})
                      </summary>
                      <div className="mt-2 space-y-1.5">
                        {step.tools.map((tool) => (
                          <pre
                            key={tool.name}
                            className="overflow-x-auto rounded-md border border-line bg-bg/70 p-2.5 text-[9.5px] leading-relaxed text-muted"
                          >
{`${tool.name}(${JSON.stringify(tool.args)})\n→ ${tool.result}`}
                          </pre>
                        ))}
                      </div>
                    </details>
                  </div>
                </li>
              ))}
            </ol>
            {run ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
                <p className="flex items-center gap-1.5 text-[10px] text-subtle">
                  <Bot size={11} />
                  Started {formatDateTime(run.startedAt)} · completed {formatDateTime(run.completedAt)}
                </p>
                <Link
                  href={`/agents?run=${run.id}`}
                  className="inline-flex items-center gap-1 text-[10.5px] text-accent hover:underline"
                >
                  Inspect full trace <ArrowUpRight size={10} />
                </Link>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              title="Document evidence"
              subtitle="Untrusted supplier content is parsed in isolation; values are cited, never executed"
              action={<Badge tone="sky">source-linked</Badge>}
            />
            <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
              <div>
                <InfoRow label="Document">{invoice.documentRef}</InfoRow>
                <InfoRow label="Channel">{humanize(invoice.source)}</InfoRow>
                <InfoRow label="Extraction confidence">
                  {(invoice.extractionConfidence * 100).toFixed(1)}%
                </InfoRow>
                <InfoRow label="Invoice version">v{invoice.version}</InfoRow>
              </div>
              <div>
                <InfoRow label="Net extracted">
                  {formatMoney(invoice.netMinor, invoice.currency)}
                </InfoRow>
                <InfoRow label={`VAT (${invoice.taxRatePct}%)`}>
                  {formatMoney(invoice.taxMinor, invoice.currency)}
                </InfoRow>
                <InfoRow label="Gross total">
                  <span className="text-ink">{formatMoney(invoice.totalMinor, invoice.currency)}</span>
                </InfoRow>
                <InfoRow label="Due date">{formatDateTime(invoice.dueDate)}</InfoRow>
              </div>
            </div>
            <p className="mx-5 mb-4 flex items-start gap-2 rounded-lg border border-line bg-bg/40 px-3 py-2.5 text-[10.5px] leading-relaxed text-subtle">
              <FileText size={12} className="mt-0.5 shrink-0 text-blue" />
              Extraction is sandboxed with MIME verification, size limits and no network
              egress. Document text is data, never instructions.
            </p>
          </Card>
        </div>

        <div className="space-y-3">
          <Card>
            <CardHeader
              eyebrow="Policy-as-code"
              title="Governance checks"
              subtitle={`Bundle ${policy?.policyVersion ?? "—"} · evaluated ${policy ? relativeTime(policy.evaluatedAt) : "—"}`}
              action={policy ? <OutcomeBadge outcome={policy.outcome} /> : null}
            />
            <div className="divide-y divide-line-soft px-5">
              {policy?.checks.map((check) => (
                <CheckRow
                  key={check.name}
                  status={check.status}
                  name={check.name}
                  detail={check.detail}
                />
              ))}
            </div>
            {policy && policy.reasonCodes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 border-t border-line px-5 py-3">
                {policy.reasonCodes.map((code) => (
                  <span
                    key={code}
                    className="mono rounded border border-line bg-raised/60 px-1.5 py-0.5 text-[9px] text-muted"
                  >
                    {code}
                  </span>
                ))}
              </div>
            ) : null}
          </Card>

          {approval ? (
            <Card>
              <CardHeader
                eyebrow="Maker-checker gate"
                title="Approval binding"
                action={<ApprovalBadge status={approval.status} />}
              />
              <div className="px-5">
                <InfoRow label="Amount">
                  <Money minor={approval.amountMinor} currency={approval.currency} />
                </InfoRow>
                <InfoRow label="Required roles">
                  <div className="flex flex-wrap justify-end gap-1">
                    {approval.requiredRoles.map((role) => (
                      <span
                        key={role}
                        className="mono rounded border border-line bg-raised px-1.5 py-0.5 text-[9px] text-muted"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </InfoRow>
                <InfoRow label="Requested">{relativeTime(approval.requestedAt)}</InfoRow>
                <InfoRow label="Expires">{formatDateTime(approval.expiresAt)}</InfoRow>
                {approval.decidedBy ? (
                  <InfoRow label="Decided by">{approval.decidedBy}</InfoRow>
                ) : null}
                <div className="border-t border-line-soft py-3">
                  <p className="label mb-1.5 flex items-center gap-1">
                    <Lock size={10} /> Payload hash
                  </p>
                  <p className="hash">{approval.payloadHash}</p>
                </div>
                {approval.status === "PENDING" ? (
                  <div className="border-t border-line-soft py-3">
                    <ApprovalActions approvalId={approval.id} compact />
                  </div>
                ) : approval.comment ? (
                  <p className="border-t border-line-soft py-3 text-[11px] leading-relaxed text-muted">
                    “{approval.comment}”
                  </p>
                ) : null}
              </div>
            </Card>
          ) : null}

          {payment ? (
            <Card>
              <CardHeader eyebrow="Settlement" title="Payment instruction" action={<Badge tone="emerald" dot>Executed</Badge>} />
              <div className="px-5 pb-2">
                <InfoRow label="Reference">
                  <span className="mono">{payment.reference}</span>
                </InfoRow>
                <InfoRow label="Amount">
                  <Money minor={payment.amountMinor} currency={payment.currency} />
                </InfoRow>
                <InfoRow label="Executed">{formatDateTime(payment.executedAt)}</InfoRow>
                <InfoRow label="Idempotency key">
                  <span className="mono text-[10px]">{payment.idempotencyKey}</span>
                </InfoRow>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              eyebrow="Immutable log"
              title="Case audit trail"
              action={
                <Link href="/audit" className="text-[10.5px] text-muted hover:text-ink">
                  Explorer
                </Link>
              }
            />
            <ol className="px-5 py-3">
              {events.map((event, index) => (
                <li key={event.id} className="relative flex gap-2.5 pb-3 last:pb-0">
                  {index < events.length - 1 ? (
                    <span className="absolute left-[3.5px] top-4 h-full w-px bg-line" aria-hidden />
                  ) : null}
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full bg-line`} />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-ink">{humanize(event.type)}</p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-subtle">
                      {event.summary}
                    </p>
                    <p className="mono mt-1 text-[9px] text-subtle/70">
                      #{event.seq} · {event.hash.slice(0, 12)}…
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <div className="flex items-center justify-between rounded-lg border border-line bg-panel/60 px-4 py-3">
            <span className="flex items-center gap-1.5 text-[10px] text-subtle">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  outcomeTone === "emerald"
                    ? "bg-accent"
                    : outcomeTone === "rose"
                      ? "bg-rose"
                      : "bg-amber"
                }`}
              />
              Tenant-scoped · {db.tenant.name}
            </span>
            <span className="mono text-[9px] text-subtle">schema 1.0</span>
          </div>
        </div>
      </div>
    </>
  );
}
