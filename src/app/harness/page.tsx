import fs from "node:fs";
import path from "node:path";
import {
  Boxes,
  CheckCircle2,
  FileJson2,
  FlaskConical,
  GitPullRequest,
  Rocket,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

interface Stage {
  id: string;
  name: string;
  status: string;
  detail: string;
  durationMs: number;
}

interface Check {
  name: string;
  status: string;
  detail: string;
}

interface Finding {
  severity: string;
  category: string;
  file: string;
  finding: string;
  requiredAction: string;
}

interface Report {
  generatedAt: string;
  changeId: string;
  title: string;
  riskLevel: string;
  approvedBy?: string;
  stages: Stage[];
  checks: Check[];
  findings: Finding[];
  tests: { passed: boolean; summary: string };
  release: { status: string; reason: string };
}

interface Plan {
  changeId: string;
  title: string;
  summary: string;
  riskLevel: string;
  affectedDomains: string[];
  affectedComponents: string[];
  requiredPermissions: string[];
  financialPolicyChanges: boolean;
  acceptanceTests: string[];
  requiresHumanApproval: boolean;
  approvedBy?: string;
}

function loadReport(): Report | null {
  const root = path.join(process.cwd(), ".artifacts");
  try {
    const candidates = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const file = path.join(root, entry.name, "report.json");
        if (!fs.existsSync(file)) return null;
        return { file, mtime: fs.statSync(file).mtimeMs };
      })
      .filter((entry): entry is { file: string; mtime: number } => entry !== null)
      .sort((a, b) => b.mtime - a.mtime);
    const latest = candidates[0];
    if (!latest) return null;
    return JSON.parse(fs.readFileSync(latest.file, "utf8")) as Report;
  } catch {
    return null;
  }
}

function loadPlan(): Plan | null {
  try {
    const file = path.join(process.cwd(), "dev-harness", "plans", "CHG-2026-014.json");
    return JSON.parse(fs.readFileSync(file, "utf8")) as Plan;
  } catch {
    return null;
  }
}

const STAGE_ICONS = [GitPullRequest, Wrench, FlaskConical, ShieldCheck, Rocket];

export default function HarnessPage() {
  const report = loadReport();
  const plan = loadPlan();
  const stageStatus = new Map(report?.stages.map((stage) => [stage.id, stage]));
  const stages = ["Plan", "Build", "Test", "Review", "Release"].map((name, index) => {
    const key = name.toLowerCase();
    return {
      name,
      icon: STAGE_ICONS[index] ?? Wrench,
      status: stageStatus.get(key)?.status ?? "IDLE",
      detail: stageStatus.get(key)?.detail ?? "Not executed in this workspace",
      durationMs: stageStatus.get(key)?.durationMs ?? 0,
    };
  });

  return (
    <>
      <PageHeader
        eyebrow="Engineering harness · closed loop"
        title="Self-verifying delivery pipeline"
        description="The repository ships the same rigour it demands from agents. Plan contracts are schema-validated; the build enforces layer boundaries; financial and security checks are deterministic; the release gate cannot be waived by the model."
        actions={
          <>
            <span className="mono inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-[10.5px] text-muted">
              <Terminal size={11} className="text-accent" />
              npm run harness
            </span>
            <Badge tone={report?.release.status === "READY" ? "emerald" : report ? "rose" : "slate"} dot>
              {report ? `release ${report.release.status.toLowerCase()}` : "no run yet"}
            </Badge>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          const pass = stage.status === "PASS";
          const fail = stage.status === "FAIL";
          return (
            <Card
              key={stage.name}
              className={
                pass
                  ? "relative overflow-hidden p-4"
                  : fail
                    ? "relative overflow-hidden border-rose/30 p-4"
                    : "relative overflow-hidden p-4"
              }
            >
              <div className="flex items-center justify-between">
                <span
                  className={
                    pass
                      ? "flex h-7 w-7 items-center justify-center rounded-md border border-accent/25 bg-accent/10 text-accent"
                      : fail
                        ? "flex h-7 w-7 items-center justify-center rounded-md border border-rose/25 bg-rose/10 text-rose"
                        : "flex h-7 w-7 items-center justify-center rounded-md border border-line bg-raised text-subtle"
                  }
                >
                  <Icon size={14} />
                </span>
                <span className="mono text-[9px] text-subtle">0{index + 1}</span>
              </div>
              <p className="mt-3 text-[12px] font-medium text-ink">{stage.name}</p>
              <p className="mt-1 line-clamp-3 text-[9.5px] leading-relaxed text-subtle">
                {stage.detail}
              </p>
              <div className="mt-2.5 flex items-center justify-between">
                <span
                  className={
                    pass
                      ? "text-[9px] font-semibold uppercase tracking-wider text-accent"
                      : fail
                        ? "text-[9px] font-semibold uppercase tracking-wider text-rose"
                        : "text-[9px] font-semibold uppercase tracking-wider text-subtle"
                  }
                >
                  {stage.status === "IDLE" ? "awaiting run" : stage.status}
                </span>
                {stage.durationMs > 0 ? (
                  <span className="num text-[9px] text-subtle">{stage.durationMs}ms</span>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <Card>
            <CardHeader
              eyebrow="Reference change"
              title={plan?.title ?? "No change plan found"}
              subtitle={
                plan
                  ? `${plan.changeId} · ${plan.riskLevel} risk · ${plan.affectedDomains.join(", ")}`
                  : "Add a plan contract under dev-harness/plans"
              }
              action={
                plan ? (
                  <Badge tone={plan.requiresHumanApproval ? "amber" : "slate"}>
                    {plan.requiresHumanApproval ? "human gate" : "no human gate"}
                  </Badge>
                ) : null
              }
            />
            {plan ? (
              <div className="px-5 py-4">
                <p className="text-[11.5px] leading-relaxed text-muted">{plan.summary}</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="label mb-2">Affected components</p>
                    <div className="flex flex-wrap gap-1">
                      {plan.affectedComponents.map((component) => (
                        <span
                          key={component}
                          className="mono rounded border border-line bg-raised/60 px-1.5 py-0.5 text-[9px] text-muted"
                        >
                          {component}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="label mb-2">Required permissions</p>
                    <div className="flex flex-wrap gap-1">
                      {plan.requiredPermissions.map((permission) => (
                        <span
                          key={permission}
                          className="mono rounded border border-line bg-raised/60 px-1.5 py-0.5 text-[9px] text-muted"
                        >
                          {permission}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-4">
                  <p className="label mb-2">Acceptance tests</p>
                  <div className="flex flex-wrap gap-1">
                    {plan.acceptanceTests.map((test) => (
                      <span
                        key={test}
                        className="inline-flex items-center gap-1 rounded border border-accent/20 bg-accent/[0.06] px-1.5 py-0.5 text-[9px] text-accent/90"
                      >
                        <CheckCircle2 size={8} />
                        {test}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                  <p className="text-[10px] text-subtle">
                    Financial policy changes:{" "}
                    <span className={plan.financialPolicyChanges ? "text-amber" : "text-muted"}>
                      {plan.financialPolicyChanges ? "yes" : "none"}
                    </span>
                  </p>
                  <p className="text-[10px] text-subtle">
                    Sign-off:{" "}
                    <span className="text-ink">{plan.approvedBy ?? "pending"}</span>
                  </p>
                </div>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              eyebrow="Independent critic"
              title="Deterministic review checks"
              subtitle={
                report
                  ? `Generated ${new Date(report.generatedAt).toLocaleString("en-GB")} · ${report.checks.length} checks`
                  : "Run the harness to produce a signed report"
              }
              action={
                report ? (
                  <Badge tone={report.findings.length === 0 ? "emerald" : "rose"} dot>
                    {report.findings.length} findings
                  </Badge>
                ) : (
                  <Badge tone="slate">not run</Badge>
                )
              }
            />
            {report ? (
              <ul className="divide-y divide-line-soft">
                {report.checks.map((check) => (
                  <li key={check.name} className="flex items-start gap-3 px-5 py-2.5">
                    {check.status === "PASS" ? (
                      <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-accent" />
                    ) : check.status === "WARN" ? (
                      <ShieldCheck size={13} className="mt-0.5 shrink-0 text-amber" />
                    ) : (
                      <XCircle size={13} className="mt-0.5 shrink-0 text-rose" />
                    )}
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-medium text-ink">{check.name}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-muted">
                        {check.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-5 py-8 text-center">
                <FlaskConical size={20} className="mx-auto text-subtle" />
                <p className="mt-2 text-[11.5px] text-muted">
                  No artifacts yet. Run <span className="mono text-ink">npm run harness</span> to
                  execute typecheck, tests and the deterministic critic.
                </p>
              </div>
            )}
          </Card>

          {report && report.findings.length > 0 ? (
            <Card>
              <CardHeader eyebrow="Critic output" title="Findings" />
              <div className="divide-y divide-line-soft">
                {report.findings.map((finding, index) => (
                  <div key={index} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={finding.severity === "CRITICAL" ? "rose" : "amber"}>
                        {finding.severity}
                      </Badge>
                      <span className="mono text-[9.5px] text-subtle">{finding.file}</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-ink">{finding.finding}</p>
                    <p className="mt-0.5 text-[10.5px] text-muted">{finding.requiredAction}</p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="space-y-3">
          <Card
            className={
              report?.release.status === "READY"
                ? "border-accent/25 bg-accent/[0.04]"
                : report
                  ? "border-rose/25 bg-rose/[0.04]"
                  : ""
            }
          >
            <CardHeader
              eyebrow="Release gate"
              title={
                report
                  ? report.release.status === "READY"
                    ? "Certified for human merge"
                    : "Release blocked"
                  : "Gate contract"
              }
              action={
                report ? (
                  <Rocket
                    size={15}
                    className={report.release.status === "READY" ? "text-accent" : "text-rose"}
                  />
                ) : (
                  <Rocket size={15} className="text-subtle" />
                )
              }
            />
            <div className="px-5 py-4">
              <p className="text-[11px] leading-relaxed text-muted">
                {report?.release.reason ??
                  "A release is allowed only when the plan is approved, the build and tests pass, no blocking findings exist and a human authorises the merge. The AI can prepare a release; it can never grant itself permission to deploy."}
              </p>
              <ul className="mt-3 space-y-1.5">
                {[
                  "Plan schema valid + risk classified",
                  "Strict typecheck and domain boundary scan",
                  "Deterministic financial fixtures",
                  "Approval binding + idempotency verified",
                  "Independent critic has no blocking findings",
                  "Human merge authorisation",
                ].map((gate) => (
                  <li key={gate} className="flex items-start gap-1.5 text-[10px] text-muted">
                    <CheckCircle2 size={10} className="mt-0.5 shrink-0 text-accent/70" />
                    {gate}
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card>
            <CardHeader eyebrow="CLI" title="Harness commands" />
            <div className="space-y-1.5 px-5 py-4">
              {[
                ["npm run harness", "Plan → review → release"],
                ["npm run test", "Deterministic domain suite"],
                ["npm run typecheck", "Strict TS + layer rules"],
                ["npm run build", "Production compilation"],
                ["npm run verify", "All local gates"],
              ].map(([command, description]) => (
                <div key={command} className="rounded-md border border-line bg-bg/50 px-2.5 py-2">
                  <p className="mono text-[9.5px] text-accent/90">{command}</p>
                  <p className="mt-0.5 text-[9px] text-subtle">{description}</p>
                </div>
              ))}
            </div>
            <div className="border-t border-line px-5 py-3">
              <p className="flex items-center gap-1.5 text-[9.5px] text-subtle">
                <FileJson2 size={10} className="text-blue" />
                Artifacts written to .artifacts/&lt;changeId&gt;/
              </p>
            </div>
          </Card>

          <Card className="flex items-start gap-3 p-4">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-violet/25 bg-violet/10 text-violet">
              <Boxes size={15} />
            </span>
            <div>
              <p className="text-[11.5px] font-medium text-ink">Same rigour for the repo</p>
              <p className="mt-1 text-[10px] leading-relaxed text-muted">
                The harness treats the codebase as a product: plans before prompts, tests
                before release, independent review before merge.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
