import Link from "next/link";
import {
  Activity,
  Bot,
  Cpu,
  Gauge,
  Layers,
  Lock,
  Terminal,
} from "lucide-react";
import { AGENT_REGISTRY } from "@/agents/registry";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { getDb } from "@/infrastructure/db";
import { formatDateTime, relativeTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string }>;
}) {
  const params = await searchParams;
  const db = await getDb();
  const runs = [...db.agentRuns].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const selected = runs.find((run) => run.id === params.run) ?? runs[0];
  const invoice = selected
    ? db.invoices.find((entry) => entry.id === selected.invoiceId)
    : undefined;

  const totalTokens = runs.reduce((sum, run) => sum + run.tokens, 0);
  const totalCost = runs.reduce((sum, run) => sum + run.costUsd, 0);
  const totalStages = runs.reduce((sum, run) => sum + run.steps.length, 0);

  return (
    <>
      <PageHeader
        eyebrow="Agent runtime · observability"
        title="Agent control center"
        description="Every case run is a supervised, fully traced sequence of typed stages. Agents request narrow capabilities; the supervisor enforces stage order; financial execution stays outside the reasoning loop."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-[11px] text-muted">
            <Activity size={12} className="text-accent" />
            {runs.length} runs · {totalStages} stages traced
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Traced runs", value: String(runs.length), hint: "durable case executions" },
          { label: "Model tokens", value: totalTokens.toLocaleString("en-US"), hint: "simulated provider usage" },
          { label: "Inference cost", value: `$${totalCost.toFixed(4)}`, hint: "no hidden retries" },
          {
            label: "Blocked before write",
            value: String(runs.filter((run) => run.status === "BLOCKED").length),
            hint: "guardrails stopped the case",
          },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="label">{stat.label}</p>
            <p className="num mt-2 text-[20px] font-semibold tracking-tight text-ink">{stat.value}</p>
            <p className="mt-1 text-[10px] text-subtle">{stat.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-1">
          <CardHeader
            eyebrow="Recent executions"
            title="Run index"
            action={<Badge tone="sky">live</Badge>}
          />
          <ul className="divide-y divide-line-soft">
            {runs.map((run) => {
              const caseInvoice = db.invoices.find((entry) => entry.id === run.invoiceId);
              const active = run.id === selected?.id;
              return (
                <li key={run.id}>
                  <Link
                    href={`/agents?run=${run.id}`}
                    className={
                      active
                        ? "block border-l-2 border-accent bg-raised/60 px-4 py-3"
                        : "block border-l-2 border-transparent px-4 py-3 transition-colors hover:bg-raised/40"
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono truncate text-[11px] font-medium text-ink">
                        {caseInvoice?.number ?? run.invoiceId}
                      </span>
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
                    <p className="mt-1 text-[10px] text-subtle">
                      {run.steps.length} stages · {run.tokens} tokens ·{" "}
                      {relativeTime(run.completedAt)}
                    </p>
                    <p className="mono mt-1 truncate text-[9px] text-subtle/70">{run.id}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="space-y-3 xl:col-span-2">
          {selected ? (
            <Card>
              <CardHeader
                eyebrow={`Run ${selected.id}`}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {invoice?.number ?? selected.invoiceId}
                    <Badge
                      tone={
                        selected.status === "COMPLETED"
                          ? "emerald"
                          : selected.status === "ESCALATED"
                            ? "amber"
                            : "rose"
                      }
                      dot
                    >
                      {selected.status.toLowerCase()}
                    </Badge>
                  </span>
                }
                subtitle={`${selected.steps.length} stages · ${selected.tokens} tokens · $${selected.costUsd.toFixed(6)} · provider ${selected.provider}`}
                action={
                  invoice ? (
                    <Link
                      href={`/invoices/${invoice.id}`}
                      className="text-[10.5px] text-accent hover:underline"
                    >
                      Open case
                    </Link>
                  ) : null
                }
              />
              <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-4">
                {[
                  { label: "Started", value: formatDateTime(selected.startedAt), icon: Gauge },
                  { label: "Completed", value: formatDateTime(selected.completedAt), icon: Activity },
                  { label: "Provider", value: selected.provider, icon: Cpu },
                  { label: "Stages", value: `${selected.steps.length} typed`, icon: Layers },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="bg-panel px-4 py-3">
                      <p className="flex items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-subtle">
                        <Icon size={9} /> {item.label}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-ink">{item.value}</p>
                    </div>
                  );
                })}
              </div>

              <ol className="relative px-5 py-4">
                <span className="absolute left-[34px] top-7 bottom-7 w-px bg-line" aria-hidden />
                {selected.steps.map((step) => (
                  <li key={step.id} className="relative flex gap-3.5 py-3">
                    <span
                      className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold ${
                        step.status === "OK"
                          ? "border-accent/30 bg-[#0C1A16] text-accent"
                          : step.status === "WARN"
                            ? "border-amber/30 bg-[#1C170B] text-amber"
                            : "border-rose/30 bg-[#1C0F12] text-rose"
                      }`}
                    >
                      {step.index}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[12px] font-medium text-ink">
                          {step.title}
                          <span className="mono ml-2 rounded bg-raised px-1 py-0.5 text-[9px] font-normal text-muted">
                            {step.agent}
                          </span>
                        </p>
                        <span className="num text-[9.5px] text-subtle">
                          {step.durationMs}ms · {step.tools.length} tool call
                          {step.tools.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{step.detail}</p>
                      {step.tools.length > 0 ? (
                        <div className="mt-2 space-y-1">
                          {step.tools.map((tool) => (
                            <div
                              key={tool.name}
                              className="rounded-md border border-line bg-bg/60 px-2.5 py-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="mono text-[9.5px] text-blue">{tool.name}</span>
                                <span className="num text-[9px] text-subtle">{tool.durationMs}ms</span>
                              </div>
                              <p className="mono mt-1 break-all text-[9px] leading-relaxed text-subtle">
                                {JSON.stringify(tool.args)}
                              </p>
                              <p className="mono mt-1 text-[9px] text-muted">→ {tool.result}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {step.evidenceRefs.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {step.evidenceRefs.map((ref) => (
                            <span
                              key={ref}
                              className="mono rounded border border-line/60 px-1.5 py-0.5 text-[8.5px] text-subtle/80"
                            >
                              {ref}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          ) : (
            <Card className="p-10 text-center text-[12px] text-muted">No agent runs recorded.</Card>
          )}

          <Card>
            <CardHeader
              eyebrow="Capability registry"
              title="Least-privilege tool contracts"
              subtitle="Agents request named capabilities — never raw ERP credentials"
              action={<Badge tone="violet">8 agents</Badge>}
            />
            <div className="grid gap-px bg-line sm:grid-cols-2">
              {AGENT_REGISTRY.map((agent) => (
                <div key={agent.id} className="bg-panel p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md border border-line bg-raised text-accent">
                        <Bot size={12} />
                      </span>
                      <div>
                        <p className="text-[11.5px] font-medium text-ink">{agent.name}</p>
                        <p className="text-[9px] text-subtle">{agent.role}</p>
                      </div>
                    </div>
                    <span
                      className={
                        agent.tier === "DETERMINISTIC"
                          ? "rounded border border-blue/25 bg-blue/10 px-1.5 py-0.5 text-[8.5px] font-medium text-blue"
                          : "rounded border border-violet/25 bg-violet/10 px-1.5 py-0.5 text-[8.5px] font-medium text-violet"
                      }
                    >
                      {agent.tier.toLowerCase()}
                    </span>
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-muted">{agent.description}</p>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {agent.allowedTools.map((tool) => (
                        <span
                          key={tool}
                          className="mono rounded border border-accent/20 bg-accent/[0.06] px-1.5 py-0.5 text-[8.5px] text-accent/90"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {agent.forbidden.map((tool) => (
                        <span
                          key={tool}
                          className="mono rounded border border-line bg-bg/50 px-1.5 py-0.5 text-[8.5px] text-subtle line-through"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
              <p className="flex items-center gap-1.5 text-[10px] text-subtle">
                <Lock size={10} className="text-accent" />
                Denied capabilities are enforced by the tool gateway, not by prompt text.
              </p>
              <p className="flex items-center gap-1.5 text-[10px] text-subtle">
                <Terminal size={10} />
                registry version 1.0
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
