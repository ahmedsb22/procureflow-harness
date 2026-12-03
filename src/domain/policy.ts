import type {
  Currency,
  MatchResult,
  PolicyCheck,
  PolicyConfig,
  PolicyDecision,
  SupplierStatus,
} from "./model";
import { formatMoney } from "./money";

export interface PolicyContext {
  supplierStatus: SupplierStatus;
  supplierContractExpiresAt: string;
  duplicateOf?: string;
  currency: Currency;
  poCurrency: Currency;
  /** Gross invoice amount in minor units. */
  amountMinor: number;
  match: MatchResult;
  now: string;
}

/**
 * Policy-as-code guardrail. Mirrors the contract an OPA/Rego bundle would
 * expose, so the evaluation call-site does not change when the policy engine
 * is moved out of process.
 *
 * Precedence:
 *   1. Hard denials (supplier, contract, currency, duplicate, invalid match)
 *   2. Spend thresholds (maker-checker roles)
 *   3. Variance / tolerance escalation
 *   4. Otherwise: straight-through settlement within the auto-approve cap
 */
export function evaluateInvoicePolicy(
  context: PolicyContext,
  config: PolicyConfig,
): PolicyDecision {
  const checks: PolicyCheck[] = [];
  const denials: string[] = [];
  const escalations: string[] = [];
  const requiredRoles = new Set<string>();

  const contractExpired =
    new Date(context.supplierContractExpiresAt).getTime() <
    new Date(context.now).getTime();

  checks.push({
    name: "Supplier approval",
    status:
      context.supplierStatus === "APPROVED"
        ? "PASS"
        : context.supplierStatus === "BLOCKED"
          ? "FAIL"
          : config.requireApprovedSupplier
            ? "FAIL"
            : "WARN",
    detail:
      context.supplierStatus === "APPROVED"
        ? "Supplier is approved for spend"
        : `Supplier status is ${context.supplierStatus.replaceAll("_", " ").toLowerCase()}`,
  });
  if (config.requireApprovedSupplier && context.supplierStatus !== "APPROVED") {
    denials.push("SUPPLIER_NOT_APPROVED");
  }

  checks.push({
    name: "Contract validity",
    status: contractExpired ? "FAIL" : "PASS",
    detail: contractExpired
      ? "Framework agreement has expired"
      : `Framework agreement valid until ${context.supplierContractExpiresAt.slice(0, 10)}`,
  });
  if (config.requireValidContract && contractExpired) {
    denials.push("CONTRACT_EXPIRED");
  }

  checks.push({
    name: "Currency alignment",
    status:
      context.currency === context.poCurrency &&
      config.allowedCurrencies.includes(context.currency)
        ? "PASS"
        : "FAIL",
    detail:
      context.currency === context.poCurrency
        ? `${context.currency} matches the purchase order`
        : `Invoice ${context.currency} does not match PO ${context.poCurrency}`,
  });
  if (
    context.currency !== context.poCurrency ||
    !config.allowedCurrencies.includes(context.currency)
  ) {
    denials.push("CURRENCY_MISMATCH");
  }

  checks.push({
    name: "Duplicate invoice",
    status: context.duplicateOf ? "FAIL" : "PASS",
    detail: context.duplicateOf
      ? `Invoice number already registered as ${context.duplicateOf}`
      : `No duplicate found in the ${config.duplicateWindowDays}-day window`,
  });
  if (context.duplicateOf) {
    denials.push("DUPLICATE_INVOICE");
  }

  const matchFail = context.match.status === "INVALID";
  checks.push({
    name: "Three-way match",
    status:
      context.match.status === "MATCHED"
        ? "PASS"
        : matchFail
          ? "FAIL"
          : "WARN",
    detail:
      context.match.status === "MATCHED"
        ? `PO, receipt and invoice agree on ${context.match.lines.length} line(s)`
        : `${context.match.status.replaceAll("_", " ").toLowerCase()} · exposure ${formatMoney(
            context.match.exposureMinor,
            context.currency,
          )}`,
  });
  if (matchFail) {
    denials.push("INVALID_MATCH");
  } else if (context.match.status !== "MATCHED") {
    escalations.push("VARIANCE_EXCEEDS_TOLERANCE");
    requiredRoles.add("FINANCE_MANAGER");
  }

  let thresholdNote = "Within straight-through processing cap";
  if (context.amountMinor > config.execApprovalThresholdMinor) {
    escalations.push("EXEC_APPROVAL_THRESHOLD_EXCEEDED");
    thresholdNote = "Above executive approval threshold";
    requiredRoles.add("FINANCE_MANAGER");
    requiredRoles.add("CFO");
  } else if (context.amountMinor > config.managerApprovalThresholdMinor) {
    escalations.push("MANAGER_APPROVAL_THRESHOLD_EXCEEDED");
    thresholdNote = "Above manager approval threshold";
    requiredRoles.add("FINANCE_MANAGER");
  } else if (context.amountMinor > config.autoApproveCapMinor) {
    escalations.push("AUTO_APPROVE_CAP_EXCEEDED");
    thresholdNote = "Above auto-approve cap";
    requiredRoles.add("FINANCE_MANAGER");
  }

  checks.push({
    name: "Spend threshold",
    status: escalations.some((code) => code.includes("THRESHOLD") || code.includes("CAP"))
      ? "WARN"
      : "PASS",
    detail: `${thresholdNote} · ${formatMoney(context.amountMinor, context.currency)}`,
  });

  const outcome =
    denials.length > 0 ? "DENY" : escalations.length > 0 ? "REQUIRE_APPROVAL" : "ALLOW";

  const reasonCodes = [...denials, ...escalations];

  const summary =
    outcome === "DENY"
      ? `Blocked by ${denials.length} policy guardrail(s): ${denials.join(", ")}.`
      : outcome === "REQUIRE_APPROVAL"
        ? `Human approval required from ${Array.from(requiredRoles).join(" + ")} before settlement.`
        : `Clean match within the auto-approve cap of ${formatMoney(
            config.autoApproveCapMinor,
            context.currency,
          )}. Eligible for straight-through settlement.`;

  return {
    outcome,
    reasonCodes,
    requiredRoles: Array.from(requiredRoles),
    policyVersion: config.version,
    summary,
    checks,
    evaluatedAt: context.now,
  };
}

export function activePolicy(policies: { status: string; config: PolicyConfig }[]): PolicyConfig {
  const active = policies.find((policy) => policy.status === "ACTIVE");
  if (!active) throw new Error("No active policy bundle configured");
  return active.config;
}
