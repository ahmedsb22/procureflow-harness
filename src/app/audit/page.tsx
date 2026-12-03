import Link from "next/link";
import { Fingerprint, Link2, ScrollText, ShieldCheck } from "lucide-react";
import { VerifyAudit } from "@/components/verify-audit";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { verifyAuditChain } from "@/domain/audit";
import { getDb } from "@/infrastructure/db";
import { formatDateTime, humanize } from "@/lib/format";

export const dynamic = "force-dynamic";

const ACTOR_TONE: Record<string, string> = {
  AGENT: "text-violet",
  HUMAN: "text-accent",
  SYSTEM: "text-blue",
};

export default async function AuditPage() {
  const db = await getDb();
  const verification = verifyAuditChain(db.auditEvents);
  const events = [...db.auditEvents].sort((a, b) => b.seq - a.seq).slice(0, 80);
  const invoiceById = new Map(db.invoices.map((invoice) => [invoice.id, invoice]));
  const head = db.auditEvents.at(-1);
  const receipts = db.auditEvents.filter((event) => event.type === "decision.receipt").length;

  return (
    <>
      <PageHeader
        eyebrow="Observability · tamper evidence"
        title="Audit explorer"
        description="Every consequential event is appended to a hash chain. Recompute the chain at any time: any modified payload, reordered sequence or broken pointer is detected at the exact event that was altered."
        actions={<VerifyAudit />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Chained events", value: String(db.auditEvents.length), hint: "append-only" },
          {
            label: "Chain status",
            value: verification.valid ? "Intact" : "Broken",
            hint: `${verification.checked} recomputed links`,
          },
          { label: "Decision receipts", value: String(receipts), hint: "one per financial action" },
          {
            label: "Head hash",
            value: head ? `${head.hash.slice(0, 10)}…` : "genesis",
            hint: head ? formatDateTime(head.createdAt) : "no events",
          },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="label">{stat.label}</p>
            <p className="num mt-2 truncate text-[19px] font-semibold tracking-tight text-ink">
              {stat.value}
            </p>
            <p className="mt-1 text-[10px] text-subtle">{stat.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            eyebrow="PostgreSQL-shaped event store"
            title="Event ledger"
            subtitle="Newest first · each row includes the payload hash and previous-hash pointer"
            action={
              <span className="inline-flex items-center gap-1.5 text-[10px] text-subtle">
                <Link2 size={11} /> sha256 chain
              </span>
            }
          />
          <div className="max-h-[720px] overflow-auto">
            <table className="w-full min-w-[780px] text-left">
              <thead className="sticky top-0 z-10 bg-panel">
                <tr className="border-b border-line">
                  <th className="table-head px-4 py-2.5">#</th>
                  <th className="table-head px-3 py-2.5">Event</th>
                  <th className="table-head px-3 py-2.5">Case</th>
                  <th className="table-head px-3 py-2.5">Actor</th>
                  <th className="table-head px-3 py-2.5">Hash</th>
                  <th className="table-head px-4 py-2.5 text-right">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const invoice = invoiceById.get(event.caseId);
                  return (
                    <tr key={event.id} className="border-b border-line-soft/60 align-top last:border-0">
                      <td className="num px-4 py-3 text-[10px] text-subtle">{event.seq}</td>
                      <td className="px-3 py-3">
                        <p className="text-[11px] font-medium text-ink">{humanize(event.type)}</p>
                        <p className="mt-0.5 max-w-[280px] text-[10px] leading-relaxed text-subtle">
                          {event.summary}
                        </p>
                        <details className="mt-1.5">
                          <summary className="cursor-pointer text-[9px] text-subtle/80 hover:text-muted">
                            payload
                          </summary>
                          <pre className="mt-1 max-w-[320px] overflow-x-auto rounded border border-line bg-bg/70 p-2 text-[8.5px] leading-relaxed text-muted">
{JSON.stringify(event.payload, null, 2)}
                          </pre>
                        </details>
                      </td>
                      <td className="px-3 py-3">
                        {invoice ? (
                          <Link
                            href={`/invoices/${invoice.id}`}
                            className="mono text-[9.5px] text-muted hover:text-accent"
                          >
                            {invoice.number}
                          </Link>
                        ) : (
                          <span className="mono text-[9.5px] text-subtle">
                            {event.caseId.slice(0, 12)}…
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`text-[9px] font-medium ${ACTOR_TONE[event.actorType]}`}>
                          {event.actorType}
                        </span>
                        <p className="mono mt-0.5 max-w-[130px] truncate text-[9px] text-subtle">
                          {event.actorId}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="mono text-[9px] text-ink">{event.hash.slice(0, 16)}…</p>
                        <p className="mono mt-0.5 text-[8.5px] text-subtle/70">
                          ← {event.prevHash.slice(0, 12)}…
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right text-[9.5px] text-subtle">
                        {formatDateTime(event.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader
              eyebrow="Receipt design"
              title="How tamper evidence works"
              action={<Badge tone={verification.valid ? "emerald" : "rose"} dot>{verification.valid ? "verified" : "broken"}</Badge>}
            />
            <div className="space-y-3 px-5 py-4">
              <div className="rounded-lg border border-line bg-bg/50 p-3">
                <p className="mono text-[9.5px] leading-relaxed text-muted">
                  hash<sub>n</sub> = sha256(
                  <br />
                  &nbsp;&nbsp;seq ‖ prevHash ‖ tenant ‖ type
                  <br />
                  &nbsp;&nbsp;‖ canonical(payload)
                  <br />
                  )
                </p>
              </div>
              <p className="text-[11px] leading-relaxed text-muted">
                The chain is append-only. Recomputing each link proves the ledger was not
                edited after the fact. In production the head hash is periodically anchored
                to an external WORM store or transparency log.
              </p>
              <div className="flex items-center gap-2 rounded-lg border border-accent/20 bg-accent/[0.05] px-3 py-2.5">
                <ShieldCheck size={14} className="shrink-0 text-accent" />
                <p className="text-[10.5px] leading-relaxed text-accent/90">
                  {verification.valid
                    ? "All recomputed hashes match the stored chain."
                    : `Broken at event #${verification.brokenAtSeq ?? "?"}: ${verification.reason ?? "hash mismatch"}`}
                </p>
              </div>
              <div className="border-t border-line-soft pt-3">
                <p className="label mb-2">Decision receipt payload</p>
                <ul className="space-y-1.5 text-[10.5px] text-muted">
                  {[
                    "Invoice + tenant + version",
                    "Canonical invoice hash",
                    "Match status and exposure",
                    "Policy version and outcome",
                    "Approval and payment IDs",
                    "Agent run ID",
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <Fingerprint size={9} className="text-accent/70" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-[11px] text-muted">
              <ScrollText size={12} className="text-violet" />
              Showing the 80 most recent events. Verification always recomputes the entire
              ledger, not just the visible slice.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
