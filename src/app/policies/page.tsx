import Link from "next/link";
import { ArrowUpRight, FileKey2, ScrollText, ShieldCheck } from "lucide-react";
import { PolicySimulator } from "@/components/policy-simulator";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { formatMoney } from "@/domain/money";
import { getDb } from "@/infrastructure/db";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PoliciesPage() {
  const db = await getDb();
  const active = db.policies.find((policy) => policy.status === "ACTIVE");
  const history = [...db.policies].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const supplierById = new Map(db.suppliers.map((supplier) => [supplier.id, supplier]));

  const thresholds = active
    ? [
        { label: "Auto-approve cap", value: formatMoney(active.config.autoApproveCapMinor) },
        { label: "Manager gate", value: formatMoney(active.config.managerApprovalThresholdMinor) },
        { label: "Executive gate", value: formatMoney(active.config.execApprovalThresholdMinor) },
        { label: "Price tolerance", value: `${active.config.priceTolerancePct.toFixed(1)}%` },
        { label: "Duplicate window", value: `${active.config.duplicateWindowDays} days` },
        { label: "Approval TTL", value: `${active.config.approvalTtlHours} hours` },
      ]
    : [];

  return (
    <>
      <PageHeader
        eyebrow="Governance · policy-as-code"
        title="Policy registry"
        description="Spend controls live in versioned, tenant-scoped policy bundles — not in prompts. The evaluator returns structured outcomes, reason codes and required approver roles before any tool can write."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent/10 px-3 py-1.5 text-[11px] text-accent">
            <ShieldCheck size={12} />
            Bundle {active?.version ?? "—"} active
          </span>
        }
      />

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            eyebrow="Active bundle"
            title={`Procurement & payment controls · ${active?.version ?? "—"}`}
            subtitle={`Effective ${active ? formatDate(active.effectiveFrom) : "—"} · authored by ${active?.authoredBy ?? "—"}`}
            action={<Badge tone="emerald" dot>Enforced on every tool call</Badge>}
          />
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3">
            {thresholds.map((threshold) => (
              <div key={threshold.label} className="bg-panel px-4 py-3.5">
                <p className="label">{threshold.label}</p>
                <p className="num mt-1.5 text-[16px] font-semibold text-ink">
                  {threshold.value}
                </p>
              </div>
            ))}
          </div>
          <div className="px-5 py-4">
            <p className="eyebrow mb-2">Enforced invariants</p>
            <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {[
                "An approval cannot execute against modified transaction data",
                "An invoice version can settle at most once (idempotency key)",
                "Duplicate supplier invoice numbers are blocked",
                "A supplier pending compliance cannot receive spend",
                "Financial arithmetic never runs inside the model",
                "Every settlement seals an immutable decision receipt",
              ].map((invariant) => (
                <li key={invariant} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" />
                  {invariant}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg/40 px-3 py-2.5">
              <p className="flex items-start gap-2 text-[10.5px] leading-relaxed text-subtle">
                <FileKey2 size={12} className="mt-0.5 shrink-0 text-blue" />
                The evaluator mirrors the OPA/Rego contract, so moving policy evaluation out
                of process requires no call-site changes.
              </p>
              <span className="mono rounded border border-line bg-raised px-1.5 py-0.5 text-[9px] text-muted">
                policies/*.rego
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            eyebrow="Change safety"
            title="Policy simulator"
            subtitle="Evaluate any case against the active bundle without writing"
            action={<Badge tone="violet">read-only</Badge>}
          />
          <PolicySimulator
            invoices={db.invoices.map((invoice) => ({
              id: invoice.id,
              number: invoice.number,
              supplierName:
                supplierById.get(invoice.supplierId)?.legalName ?? "Unknown supplier",
              currency: invoice.currency,
            }))}
          />
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            eyebrow="Version control"
            title="Bundle history"
            subtitle="Policy changes require an independent reviewer — the agent cannot update its own guardrails"
            action={
              <span className="inline-flex items-center gap-1.5 text-[10px] text-subtle">
                <ScrollText size={11} /> {history.length} versions
              </span>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head px-5 py-2.5">Version</th>
                  <th className="table-head px-3 py-2.5">Status</th>
                  <th className="table-head px-3 py-2.5">Effective</th>
                  <th className="table-head px-3 py-2.5">Authored by</th>
                  <th className="table-head px-5 py-2.5">Change note</th>
                </tr>
              </thead>
              <tbody>
                {history.map((policy) => (
                  <tr key={policy.version} className="border-b border-line-soft/70 last:border-0">
                    <td className="mono px-5 py-3 text-[11px] text-ink">{policy.version}</td>
                    <td className="px-3 py-3">
                      <Badge tone={policy.status === "ACTIVE" ? "emerald" : "slate"} dot>
                        {policy.status.toLowerCase()}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-[10.5px] text-muted">
                      {formatDate(policy.effectiveFrom)}
                    </td>
                    <td className="px-3 py-3 text-[10.5px] text-muted">{policy.authoredBy}</td>
                    <td className="max-w-[340px] px-5 py-3 text-[10.5px] leading-relaxed text-subtle">
                      {policy.changeNote}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <p className="label mb-3">Policy decision contract</p>
          <pre className="overflow-x-auto rounded-lg border border-line bg-bg/60 p-3 text-[9px] leading-relaxed text-muted">
{`{
  "outcome": "REQUIRE_APPROVAL",
  "reasonCodes": [
    "VARIANCE_EXCEEDS_TOLERANCE"
  ],
  "requiredRoles": [
    "FINANCE_MANAGER"
  ],
  "policyVersion": "2026.1"
}`}
          </pre>
          <p className="mt-3 text-[10.5px] leading-relaxed text-subtle">
            Outcomes are <span className="text-ink">ALLOW</span>,{" "}
            <span className="text-ink">REQUIRE_APPROVAL</span> or{" "}
            <span className="text-ink">DENY</span>. Only the settlement service can act on
            ALLOW; escalation creates a bound approval; denial has no financial side effect.
          </p>
          <Link
            href="/harness"
            className="mt-3 inline-flex items-center gap-1 text-[10.5px] text-accent hover:underline"
          >
            Policy changes ship through the engineering harness <ArrowUpRight size={10} />
          </Link>
        </Card>
      </div>
    </>
  );
}
