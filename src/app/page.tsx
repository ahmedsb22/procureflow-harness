import Link from "next/link";
import {
  ArrowUpRight,
  BadgeCheck,
  Bot,
  Clock3,
  Database,
  GitBranch,
  Hourglass,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { computeKpis, pendingExposure } from "@/application/metrics";
import { AreaChart, BarList, Donut } from "@/components/charts";
import { ResetDemo } from "@/components/reset-demo";
import { InvoiceStatusBadge, MatchBadge } from "@/components/status";
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  MetricCard,
  Money,
  PageHeader,
} from "@/components/ui";
import { formatMoney } from "@/domain/money";
import { getDb } from "@/infrastructure/db";
import { relativeTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const db = await getDb();
  const kpis = computeKpis(db);
  const activePolicy = db.policies.find((policy) => policy.status === "ACTIVE");
  const exposure = pendingExposure(db);
  const recent = [...db.invoices]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, 6);
  const runs = [...db.agentRuns]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, 2);

  const supplierById = new Map(db.suppliers.map((supplier) => [supplier.id, supplier]));
  const dispositions = [
    {
      label: "Settled",
      value: db.invoices.filter((invoice) => invoice.status === "PAID").length,
      tone: "emerald" as const,
    },
    {
      label: "Awaiting approval",
      value: db.invoices.filter((invoice) => invoice.status === "PENDING_APPROVAL").length,
      tone: "amber" as const,
    },
    {
      label: "Blocked / rejected",
      value: db.invoices.filter(
        (invoice) => invoice.status === "BLOCKED" || invoice.status === "REJECTED",
      ).length,
      tone: "rose" as const,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Executive overview · December 2026"
        title="Governed autonomy, with a receipt for every decision."
        description="Northwind Industrial runs Procure-to-Pay on ProcureFlow-Harness. Probabilistic agents investigate; deterministic engines calculate; policy gates execute; every financial action is sealed into a verifiable audit chain."
        actions={
          <>
            <ResetDemo />
            <ButtonLink href="/approvals" variant="primary">
              <BadgeCheck size={14} />
              Review queue · {kpis.pendingApprovals}
            </ButtonLink>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Straight-through rate"
          value={`${kpis.stpPct}%`}
          hint={`${kpis.autoSettled} of ${kpis.totalCases} cases settled without touch`}
          delta={{ value: "+4.1 pts vs last month", direction: "up" }}
          spark={db.analytics.trend.map((point) => point.stpPct)}
          icon={<Sparkles size={15} />}
        />
        <MetricCard
          label="Exposure awaiting humans"
          value={
            <Money
              minor={kpis.pendingExposureMinor}
              compact
              className="text-[24px]"
            />
          }
          hint={`${kpis.pendingApprovals} maker-checker gates · ${kpis.blocked} blocked`}
          delta={{ value: "Bound to payload hashes", direction: "flat" }}
          tone="amber"
          icon={<Hourglass size={15} />}
        />
        <MetricCard
          label="Invoice exception rate"
          value={`${kpis.exceptionRate}%`}
          hint={`${kpis.matchRatePct}% exact three-way agreement`}
          delta={{ value: "−5 cases vs November", direction: "down", good: true }}
          spark={db.analytics.trend.map((point) => point.exceptions)}
          tone="violet"
          icon={<ShieldAlert size={15} />}
        />
        <MetricCard
          label="Audit receipt coverage"
          value={`${kpis.auditCoveragePct}%`}
          hint={`${db.payments.length} settlements sealed · chain verified`}
          delta={{ value: `${db.auditEvents.length} immutable events`, direction: "flat" }}
          spark={[42, 51, 58, 66, 74, 82]}
          tone="sky"
          icon={<ShieldCheck size={15} />}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <AreaChart
            id="dashboard-spend"
            data={db.analytics.trend.map((point) => ({
              label: point.month,
              value: point.spendMinor,
              secondary: point.exceptions,
            }))}
            secondaryLabel="Exceptions"
          />
        </Card>

        <Card>
          <CardHeader
            eyebrow="Policy-as-code"
            title="Active guardrails"
            subtitle={`Bundle ${activePolicy?.version ?? "—"} · enforced before every write`}
            action={<Badge tone="emerald" dot>Enforced</Badge>}
          />
          <div className="px-5 py-2">
            {[
              {
                label: "Auto-approve cap",
                value: formatMoney(activePolicy?.config.autoApproveCapMinor ?? 0),
              },
              {
                label: "Manager gate",
                value: formatMoney(activePolicy?.config.managerApprovalThresholdMinor ?? 0),
              },
              {
                label: "Executive gate",
                value: formatMoney(activePolicy?.config.execApprovalThresholdMinor ?? 0),
              },
              {
                label: "Price tolerance",
                value: `${activePolicy?.config.priceTolerancePct ?? 0}%`,
              },
              {
                label: "Duplicate window",
                value: `${activePolicy?.config.duplicateWindowDays ?? 0} days`,
              },
            ].map((row, index) => (
              <div
                key={row.label}
                className={
                  index === 0
                    ? "flex items-center justify-between py-2.5"
                    : "flex items-center justify-between border-t border-line-soft py-2.5"
                }
              >
                <span className="text-[11.5px] text-muted">{row.label}</span>
                <span className="num text-[12px] font-medium text-ink">{row.value}</span>
              </div>
            ))}
          </div>
          <div className="mx-5 mb-5 mt-1 rounded-lg border border-line bg-bg/40 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[10.5px] text-muted">
              <Database size={11} className="text-accent" />
              Thresholds are versioned, tenant-scoped and never hardcoded in agents.
            </p>
            <Link
              href="/policies"
              className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] text-accent hover:underline"
            >
              Open policy registry <ArrowUpRight size={10} />
            </Link>
          </div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Recent cases"
            subtitle="Every invoice is a durable case with a typed state machine"
            action={
              <Link
                href="/invoices"
                className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
              >
                All invoices <ArrowUpRight size={11} />
              </Link>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head px-5 py-2.5">Invoice</th>
                  <th className="table-head px-3 py-2.5">Supplier</th>
                  <th className="table-head px-3 py-2.5">Three-way match</th>
                  <th className="table-head px-3 py-2.5 text-right">Gross</th>
                  <th className="table-head px-3 py-2.5">Status</th>
                  <th className="table-head px-5 py-2.5 text-right">Received</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((invoice) => {
                  const supplier = supplierById.get(invoice.supplierId);
                  return (
                    <tr
                      key={invoice.id}
                      className="group border-b border-line-soft/70 transition-colors last:border-0 hover:bg-raised/40"
                    >
                      <td className="px-5 py-3">
                        <Link href={`/invoices/${invoice.id}`} className="block">
                          <p className="mono text-[11.5px] font-medium text-ink group-hover:text-accent">
                            {invoice.number}
                          </p>
                          <p className="mt-0.5 text-[10px] text-subtle">
                            {invoice.source.toLowerCase()} · v{invoice.version}
                          </p>
                        </Link>
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-3 text-[11.5px] text-muted">
                        {supplier?.legalName ?? "—"}
                      </td>
                      <td className="px-3 py-3">
                        <MatchBadge status={invoice.match?.status} />
                      </td>
                      <td className="num px-3 py-3 text-right text-[11.5px] text-ink">
                        {formatMoney(invoice.totalMinor, invoice.currency)}
                      </td>
                      <td className="px-3 py-3">
                        <InvoiceStatusBadge status={invoice.status} />
                      </td>
                      <td className="px-5 py-3 text-right text-[10.5px] text-subtle">
                        {relativeTime(invoice.receivedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader
            eyebrow="Autonomous runtime"
            title="Agent activity"
            action={
              <Link
                href="/agents"
                className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
              >
                Traces <ArrowUpRight size={11} />
              </Link>
            }
          />
          <div className="divide-y divide-line-soft">
            {runs.map((run) => {
              const invoice = db.invoices.find((entry) => entry.id === run.invoiceId);
              const finalStep = run.steps[run.steps.length - 1];
              return (
                <div key={run.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/agents?run=${run.id}`}
                        className="mono truncate text-[11.5px] font-medium text-ink hover:text-accent"
                      >
                        {invoice?.number ?? run.invoiceId}
                      </Link>
                      <p className="mt-1 flex items-center gap-1.5 text-[10px] text-subtle">
                        <Bot size={10} />
                        {run.steps.length} stages · {run.tokens} tokens
                      </p>
                    </div>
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
                  </div>
                  <div className="mt-2.5 space-y-1">
                    {run.steps.slice(-2).map((step) => (
                      <p
                        key={step.id}
                        className="flex items-center gap-1.5 text-[10.5px] text-muted"
                      >
                        <span
                          className={
                            step.status === "OK"
                              ? "h-1 w-1 rounded-full bg-accent"
                              : step.status === "WARN"
                                ? "h-1 w-1 rounded-full bg-amber"
                                : "h-1 w-1 rounded-full bg-rose"
                          }
                        />
                        <span className="truncate">{step.title}</span>
                      </p>
                    ))}
                  </div>
                  <p className="mt-2 line-clamp-2 text-[10.5px] leading-relaxed text-subtle">
                    {finalStep?.detail}
                  </p>
                  <p className="mt-1.5 flex items-center gap-1 text-[9.5px] text-subtle/70">
                    <Clock3 size={9} />
                    {relativeTime(run.completedAt)} · {run.provider}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            eyebrow="Human-in-the-loop"
            title="Pending decisions"
            subtitle="Approvals are bound to the exact payload — any change invalidates them"
            action={
              <ButtonLink href="/approvals" variant="ghost" className="text-[11px]">
                Approval center <ArrowUpRight size={11} />
              </ButtonLink>
            }
          />
          {exposure.length === 0 ? (
            <p className="px-5 py-8 text-center text-[12px] text-muted">
              No pending approvals. The queue is clear.
            </p>
          ) : (
            <div className="divide-y divide-line-soft">
              {exposure.map((item) => {
                const approval = db.approvals.find((entry) => entry.id === item.approvalId);
                return (
                  <Link
                    key={item.approvalId}
                    href={`/approvals#${item.approvalId}`}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-raised/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={item.supplier.legalName} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-ink">
                          {item.supplier.legalName}
                        </p>
                        <p className="truncate text-[10.5px] text-subtle">
                          {item.invoice.number} · {approval?.requiredRoles.join(" + ")}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <div className="text-right">
                        <p className="num text-[12px] font-medium text-ink">
                          {formatMoney(item.amountMinor, item.invoice.currency)}
                        </p>
                        <p className="text-[9.5px] text-subtle">
                          {approval ? relativeTime(approval.requestedAt) : ""}
                        </p>
                      </div>
                      <GitBranch size={14} className="hidden text-subtle sm:block" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <p className="label mb-4">Case disposition</p>
          <Donut
            segments={dispositions}
            centerLabel="active invoices in tenant"
            centerValue={String(db.invoices.length)}
          />
          <div className="mt-5 border-t border-line-soft pt-4">
            <p className="label mb-3">Spend by category</p>
            <BarList
              items={db.analytics.categorySpend.map((category) => ({
                label: category.name,
                value: category.amountMinor,
              }))}
            />
          </div>
        </Card>
      </div>
    </>
  );
}
