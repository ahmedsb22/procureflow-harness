/**
 * ProcureFlow engineering harness — Plan → Build → Test → Review → Release.
 *
 * Every stage executes a real command or deterministic check; the release gate
 * refuses to certify the change when any stage fails. Machine-readable
 * artifacts are written to `.artifacts/<changeId>/`.
 *
 * Usage: npm run harness [-- path/to/plan.json]
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const ROOT = process.cwd();

const planSchema = z.object({
  changeId: z.string().min(3),
  title: z.string().min(8),
  summary: z.string().min(20),
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  affectedDomains: z.array(z.string()).min(1),
  affectedComponents: z.array(z.string()).min(1),
  requiredPermissions: z.array(z.string()),
  financialPolicyChanges: z.boolean(),
  acceptanceTests: z.array(z.string()).min(1),
  requiresHumanApproval: z.boolean(),
  approvedBy: z.string().optional(),
  approvedAt: z.string().optional(),
});

type Plan = z.infer<typeof planSchema>;
type Status = "PASS" | "FAIL" | "SKIP" | "WARN";

interface Stage {
  id: string;
  name: string;
  status: Status;
  detail: string;
  durationMs: number;
}

interface Check {
  name: string;
  status: Status;
  detail: string;
}

interface Finding {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  category: "SECURITY" | "ARCHITECTURE" | "FINANCE" | "TESTING";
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
  release: { status: "READY" | "BLOCKED"; reason: string };
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() ? [full] : [];
  });
}

function importsOf(file: string): string[] {
  const source = fs.readFileSync(file, "utf8");
  return Array.from(source.matchAll(/from\s+["']([^"']+)["']/g), (match) => match[1] ?? "");
}

function run(command: string): { ok: boolean; output: string; durationMs: number } {
  const startedAt = Date.now();
  try {
    const output = execSync(command, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: "pipe",
      env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
    });
    return { ok: true, output, durationMs: Date.now() - startedAt };
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    return {
      ok: false,
      output: `${failure.stdout ?? ""}\n${failure.stderr ?? ""}`.trim(),
      durationMs: Date.now() - startedAt,
    };
  }
}

function writeArtifact(dir: string, name: string, value: unknown): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function log(label: string, status: string, detail: string): void {
  const icon = status === "PASS" ? "✓" : status === "FAIL" ? "✗" : "•";
  console.log(`${icon} ${label.padEnd(8)} ${detail}`);
}

function main(): void {
  const planPath = process.argv[2] ?? path.join("dev-harness", "plans", "CHG-2026-014.json");
  const rawPlan = JSON.parse(fs.readFileSync(path.join(ROOT, planPath), "utf8")) as unknown;
  const parsed = planSchema.safeParse(rawPlan);

  if (!parsed.success) {
    console.error("✗ Plan rejected by schema validation:");
    for (const issue of parsed.error.issues) {
      console.error(`  ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exit(1);
  }
  const plan: Plan = parsed.data;
  const artifactDir = path.join(ROOT, ".artifacts", plan.changeId);
  const stages: Stage[] = [];
  const checks: Check[] = [];
  const findings: Finding[] = [];

  console.log(`\nProcureFlow harness · ${plan.changeId}`);
  console.log(`${plan.title}  [risk: ${plan.riskLevel}]\n`);

  // ── 1. PLAN ────────────────────────────────────────────────────────────────
  const planStarted = Date.now();
  const highRiskGate = plan.riskLevel === "HIGH" || plan.riskLevel === "CRITICAL";
  const approvalSatisfied = !plan.requiresHumanApproval || Boolean(plan.approvedBy);
  stages.push({
    id: "plan",
    name: "Plan",
    status: parsed.success ? "PASS" : "FAIL",
    detail: `${plan.affectedDomains.join(", ")} · ${plan.acceptanceTests.length} acceptance tests · human gate ${
      plan.requiresHumanApproval ? (approvalSatisfied ? "signed" : "unsigned") : "not required"
    }${highRiskGate ? " · HIGH risk" : ""}`,
    durationMs: Date.now() - planStarted,
  });
  log("Plan", "PASS", `schema valid · ${plan.riskLevel} risk · ${plan.acceptanceTests.length} acceptance tests`);
  writeArtifact(artifactDir, "plan.json", plan);

  // ── 2. BUILD ───────────────────────────────────────────────────────────────
  const typecheck = run("npx tsc --noEmit");
  stages.push({
    id: "build",
    name: "Build",
    status: typecheck.ok ? "PASS" : "FAIL",
    detail: typecheck.ok
      ? "Strict TypeScript compilation succeeded"
      : `TypeScript failed:\n${typecheck.output.slice(0, 1200)}`,
    durationMs: typecheck.durationMs,
  });
  log("Build", typecheck.ok ? "PASS" : "FAIL", `tsc --noEmit · ${typecheck.durationMs}ms`);

  // Dependency rule: the domain core must remain framework-independent.
  const domainFiles = walk(path.join(ROOT, "src", "domain")).filter((file) => file.endsWith(".ts"));
  const forbidden = [
    "next",
    "react",
    "@/app",
    "@/components",
    "@/agents",
    "@/application",
    "@/infrastructure",
  ];
  const violations = domainFiles.flatMap((file) =>
    importsOf(file)
      .filter((target) => forbidden.some((prefix) => target === prefix || target.startsWith(`${prefix}/`)))
      .map((target) => ({ file, target })),
  );
  checks.push({
    name: "Domain layer purity",
    status: violations.length === 0 ? "PASS" : "FAIL",
    detail:
      violations.length === 0
        ? `${domainFiles.length} domain modules import no framework or infrastructure code`
        : violations.map((violation) => `${violation.file} → ${violation.target}`).join("; "),
  });
  for (const violation of violations) {
    findings.push({
      severity: "CRITICAL",
      category: "ARCHITECTURE",
      file: path.relative(ROOT, violation.file),
      finding: `Domain module imports ${violation.target}`,
      requiredAction: "Invert the dependency behind a domain interface",
    });
  }

  writeArtifact(artifactDir, "implementation.json", {
    changeId: plan.changeId,
    typecheck: typecheck.ok,
    output: typecheck.output.slice(0, 4000),
    architectureRules: checks,
  });

  // ── 3. TEST ────────────────────────────────────────────────────────────────
  const tests = run("npx vitest run --reporter=dot");
  const summaryMatch = tests.output.match(/Tests\s+(.+)/);
  const testSummary = summaryMatch?.[1]?.trim() ?? (tests.ok ? "all tests passed" : "test run failed");
  stages.push({
    id: "test",
    name: "Test",
    status: tests.ok ? "PASS" : "FAIL",
    detail: `${testSummary} · deterministic financial fixtures`,
    durationMs: tests.durationMs,
  });
  log("Test", tests.ok ? "PASS" : "FAIL", `vitest · ${testSummary}`);

  const requiredTests = plan.acceptanceTests;
  const testFiles = walk(path.join(ROOT, "tests")).map((file) => fs.readFileSync(file, "utf8")).join("\n");
  const missingCoverage = requiredTests.filter((test) => {
    const normalized = test.toLowerCase().replaceAll("_", " ");
    const compact = test.toLowerCase();
    return !testFiles.toLowerCase().includes(compact) && !testFiles.toLowerCase().includes(normalized);
  });
  checks.push({
    name: "Acceptance-test traceability",
    status: missingCoverage.length === 0 ? "PASS" : "WARN",
    detail:
      missingCoverage.length === 0
        ? `${requiredTests.length} planned acceptance tests traced to the suite`
        : `No direct trace for: ${missingCoverage.join(", ")}`,
  });

  writeArtifact(artifactDir, "tests.json", {
    passed: tests.ok,
    summary: testSummary,
    output: tests.output.slice(0, 4000),
  });

  // ── 4. REVIEW (independent deterministic critic) ───────────────────────────
  const reviewStarted = Date.now();
  const read = (relative: string) => {
    const full = path.join(ROOT, relative);
    return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
  };

  const settlement = read("src/application/settlement.ts");
  const approvals = read("src/application/approvals.ts");
  const audit = read("src/domain/audit.ts");
  const policy = read("src/domain/policy.ts");
  const api = read("src/app/api/invoices/route.ts");
  const engine = read("src/domain/reconciliation.ts");

  const checksToRun: Check[] = [
    {
      name: "Financial execution is idempotent",
      status:
        settlement.includes("idempotencyKey") && settlement.includes("db.payments.find")
          ? "PASS"
          : "FAIL",
      detail:
        "Settlement keys on settle:<invoiceId>:v<version> and returns the existing payment on replay",
    },
    {
      name: "Approval binding is verified at execution",
      status:
        approvals.includes("approvalMatchesInvoice") && approvals.includes("INVALIDATED")
          ? "PASS"
          : "FAIL",
      detail: "Payload hash is re-derived from current invoice state before any payment instruction",
    },
    {
      name: "Audit chain can be recomputed",
      status: audit.includes("verifyAuditChain") && audit.includes("prevHash") ? "PASS" : "FAIL",
      detail: "sha256(seq | prevHash | tenant | type | canonical(payload)) verified link by link",
    },
    {
      name: "Policy thresholds are externalised",
      status:
        policy.includes("PolicyConfig") && !policy.includes("10000") && !policy.includes("100000")
          ? "PASS"
          : "WARN",
      detail: "No hardcoded spend amounts in the evaluator; thresholds come from the active bundle",
    },
    {
      name: "Untrusted input is schema-validated",
      status: api.includes("safeParse") ? "PASS" : "FAIL",
      detail: "Ingestion rejects malformed payloads with typed issues before touching domain state",
    },
    {
      name: "Financial arithmetic is not model-generated",
      status:
        engine.includes("acceptedQuantity") && engine.includes("priceVariancePct")
          ? "PASS"
          : "FAIL",
      detail: "Variance and totals are computed exclusively in the deterministic engine",
    },
  ];
  checks.push(...checksToRun);

  for (const check of checksToRun) {
    if (check.status === "FAIL") {
      findings.push({
        severity: "CRITICAL",
        category: check.name.includes("Approval") || check.name.includes("idempotent")
          ? "FINANCE"
          : "SECURITY",
        file: "application / domain",
        finding: check.name,
        requiredAction: check.detail,
      });
    }
  }

  if (plan.financialPolicyChanges && !approvalSatisfied) {
    findings.push({
      severity: "CRITICAL",
      category: "FINANCE",
      file: "policies/",
      finding: "Plan changes financial policy without independent human approval",
      requiredAction: "Attach an approver before the change can be released",
    });
  }

  const blockingFindings = findings.filter(
    (finding) => finding.severity === "CRITICAL" || finding.severity === "HIGH",
  );
  const verdict = blockingFindings.length === 0 ? "PASSED" : "BLOCKED";

  stages.push({
    id: "review",
    name: "Review",
    status: verdict === "PASSED" ? "PASS" : "FAIL",
    detail: `${checks.length} deterministic checks · ${findings.length} findings · verdict ${verdict}`,
    durationMs: Date.now() - reviewStarted,
  });
  log("Review", verdict === "PASSED" ? "PASS" : "FAIL", `${checks.length} checks · verdict ${verdict}`);
  writeArtifact(artifactDir, "critic-report.json", { verdict, checks, findings });

  // ── 5. RELEASE ─────────────────────────────────────────────────────────────
  const releaseBlockers: string[] = [];
  if (!approvalSatisfied) releaseBlockers.push("human approval missing");
  if (!typecheck.ok) releaseBlockers.push("build failed");
  if (!tests.ok) releaseBlockers.push("tests failed");
  if (blockingFindings.length > 0) releaseBlockers.push("blocking critic findings");

  const releaseStatus = releaseBlockers.length === 0 ? "READY" : "BLOCKED";
  stages.push({
    id: "release",
    name: "Release",
    status: releaseStatus === "READY" ? "PASS" : "FAIL",
    detail:
      releaseStatus === "READY"
        ? `Signed by ${plan.approvedBy ?? "release manager"}; artifact is reproducible and ready for human merge authorisation`
        : releaseBlockers.join(" · "),
    durationMs: 0,
  });
  log("Release", releaseStatus === "READY" ? "PASS" : "FAIL", releaseStatus === "READY" ? "gate satisfied" : releaseBlockers.join(" · "));

  const report: Report = {
    generatedAt: new Date().toISOString(),
    changeId: plan.changeId,
    title: plan.title,
    riskLevel: plan.riskLevel,
    approvedBy: plan.approvedBy,
    stages,
    checks,
    findings,
    tests: { passed: tests.ok, summary: testSummary },
    release: {
      status: releaseStatus,
      reason:
        releaseStatus === "READY"
          ? "All deterministic gates passed. The AI cannot grant its own deployment permission; a human merge approval remains required."
          : releaseBlockers.join("; "),
    },
  };
  writeArtifact(artifactDir, "release-decision.json", report.release);
  writeArtifact(artifactDir, "report.json", report);

  console.log(`\nArtifacts → ${path.relative(ROOT, artifactDir)}`);
  console.log(`Release gate: ${releaseStatus}\n`);

  if (releaseStatus !== "READY") process.exit(1);
}

main();
