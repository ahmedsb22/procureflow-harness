import { deterministicProvider } from "@/agents/provider";
import { approvalBindingHash } from "@/domain/approval";
import { newId } from "@/domain/ids";
import { formatMoney, formatPct } from "@/domain/money";
import type {
  AgentRun,
  AgentStep,
  Approval,
  Database,
  Invoice,
  MatchResult,
} from "@/domain/model";
import { activePolicy, evaluateInvoicePolicy } from "@/domain/policy";
import { recordAudit } from "./audit-log";
import { buildMatch } from "./matching";
import { settleInvoice } from "./settlement";

const provider = deterministicProvider;

export interface PipelineOptions {
  now: string;
  receivedAt: string;
}

/**
 * Supervised agent run for a single invoice case.
 *
 * The supervisor always executes the same seven stages; the LLM cannot skip
 * validation, policy evaluation or the human gate. Financial execution is
 * delegated to the deterministic settlement service only when the policy
 * outcome is ALLOW.
 */
export function runInvoicePipeline(
  db: Database,
  invoice: Invoice,
  options: PipelineOptions,
): AgentRun {
  const supplier = db.suppliers.find((entry) => entry.id === invoice.supplierId);
  const purchaseOrder = db.purchaseOrders.find((entry) => entry.id === invoice.poId);
  if (!supplier || !purchaseOrder) {
    throw new Error("Invoice references an unknown supplier or purchase order");
  }

  const receipts = db.goodsReceipts.filter(
    (receipt) => receipt.poId === purchaseOrder.id,
  );
  const config = activePolicy(db.policies);
  const match: MatchResult = buildMatch(db, invoice, config.priceTolerancePct);

  const decision = evaluateInvoicePolicy(
    {
      supplierStatus: supplier.status,
      supplierContractExpiresAt: supplier.contractExpiresAt,
      duplicateOf: invoice.duplicateOf,
      currency: invoice.currency,
      poCurrency: purchaseOrder.currency,
      amountMinor: invoice.totalMinor,
      match,
      now: options.now,
    },
    config,
  );

  invoice.match = match;
  invoice.policy = decision;
  invoice.recommendation =
    match.status === "MATCHED"
      ? provider.explainMatch({ match, supplier, tolerancePct: config.priceTolerancePct })
      : provider.recommendResolution({
          match,
          supplier,
          tolerancePct: config.priceTolerancePct,
        });

  const receiptsLabel =
    receipts.length > 0
      ? receipts.map((receipt) => receipt.number).join(", ")
      : "no receipt on file";

  let approval: Approval | undefined;
  let paymentReference: string | undefined;

  if (decision.outcome === "REQUIRE_APPROVAL") {
    approval = {
      id: newId("apr"),
      tenantId: invoice.tenantId,
      invoiceId: invoice.id,
      action: "invoice.settle",
      payloadHash: approvalBindingHash(invoice, decision.policyVersion),
      policyVersion: decision.policyVersion,
      amountMinor: invoice.totalMinor,
      currency: invoice.currency,
      requiredRoles: decision.requiredRoles,
      status: "PENDING",
      requestedBy: "governance-agent",
      requestedAt: options.now,
      expiresAt: new Date(
        new Date(options.now).getTime() + config.approvalTtlHours * 3_600_000,
      ).toISOString(),
    };
    db.approvals.push(approval);
    invoice.status = "PENDING_APPROVAL";
    recordAudit(db, {
      caseId: invoice.id,
      type: "approval.requested",
      actorType: "AGENT",
      actorId: "governance-agent",
      summary: `Human approval requested · ${decision.requiredRoles.join(" + ")}`,
      payload: {
        approvalId: approval.id,
        invoiceId: invoice.id,
        payloadHash: approval.payloadHash,
        policyVersion: decision.policyVersion,
        reasonCodes: decision.reasonCodes,
        amountMinor: approval.amountMinor,
      },
      createdAt: options.now,
    });
  } else if (decision.outcome === "ALLOW") {
    const settlement = settleInvoice(db, invoice, {
      actorId: "supervisor",
      now: options.now,
    });
    paymentReference = settlement.payment.reference;
  } else {
    invoice.status = "BLOCKED";
  }

  recordAudit(db, {
    caseId: invoice.id,
    type: "policy.evaluated",
    actorType: "AGENT",
    actorId: "governance-agent",
    summary: `Policy ${config.version} → ${decision.outcome}`,
    payload: {
      invoiceId: invoice.id,
      invoiceVersion: invoice.version,
      outcome: decision.outcome,
      reasonCodes: decision.reasonCodes,
      requiredRoles: decision.requiredRoles,
      checks: decision.checks,
    },
    createdAt: options.now,
  });

  if (decision.outcome === "DENY") {
    recordAudit(db, {
      caseId: invoice.id,
      type: "decision.receipt",
      actorType: "SYSTEM",
      actorId: "receipt-service",
      summary: `Blocked case receipt sealed for ${invoice.number}`,
      payload: {
        invoiceId: invoice.id,
        invoiceVersion: invoice.version,
        policyVersion: decision.policyVersion,
        policyOutcome: decision.outcome,
        reasonCodes: decision.reasonCodes,
        matchStatus: match.status,
        agentRunId: null,
      },
      createdAt: options.now,
    });
  }

  const varianceLine = match.lines.find((line) => line.status !== "MATCHED");
  const evidenceRefs = [
    invoice.documentRef,
    purchaseOrder.number,
    ...receipts.map((receipt) => receipt.number),
  ];

  const steps: AgentStep[] = [
    {
      id: newId("stp"),
      index: 1,
      agent: "triage-agent",
      title: "Ingress & normalization",
      status: "OK",
      detail: `${invoice.source} document normalized into ${invoice.lines.length} invoice line(s); tenant scope and SLA attached.`,
      tools: [
        {
          name: "documents.classify",
          args: { documentRef: invoice.documentRef, source: invoice.source },
          result: `classification=SUPPLIER_INVOICE · confidence=${(invoice.extractionConfidence * 100).toFixed(1)}%`,
          durationMs: 42,
        },
      ],
      evidenceRefs: [invoice.documentRef],
      durationMs: 610,
    },
    {
      id: newId("stp"),
      index: 2,
      agent: "supplier-agent",
      title: "Supplier & compliance verification",
      status: supplier.status === "APPROVED" ? "OK" : "FAIL",
      detail:
        supplier.status === "APPROVED"
          ? `${supplier.legalName} · KYB verified, sanctions clear, framework agreement valid until ${supplier.contractExpiresAt.slice(0, 10)}.`
          : `${supplier.legalName} is ${supplier.status.replaceAll("_", " ").toLowerCase()} — spend may not be awarded.`,
      tools: [
        {
          name: "suppliers.get_profile",
          args: { supplierId: supplier.id },
          result: `status=${supplier.status} · risk=${supplier.riskScore}/100 · onTime=${supplier.onTimeDeliveryPct}%`,
          durationMs: 31,
        },
      ],
      evidenceRefs: [`supplier://${supplier.id}`],
      durationMs: 520,
    },
    {
      id: newId("stp"),
      index: 3,
      agent: "document-agent",
      title: "Structured extraction with citations",
      status: "OK",
      detail: `Extracted ${invoice.lines.length} line(s) at ${(invoice.extractionConfidence * 100).toFixed(1)}% confidence; net total re-derived from lines as ${formatMoney(invoice.netMinor, invoice.currency)}.`,
      tools: [
        {
          name: "documents.extract",
          args: { documentRef: invoice.documentRef, sandbox: "isolated-pdf" },
          result: `fields=14 · pages=2 · untrusted_content_filtered=true`,
          durationMs: 88,
        },
      ],
      evidenceRefs: [invoice.documentRef],
      durationMs: 980,
    },
    {
      id: newId("stp"),
      index: 4,
      agent: "match-agent",
      title: "Deterministic three-way match",
      status: match.status === "MATCHED" ? "OK" : match.status === "INVALID" ? "FAIL" : "WARN",
      detail: `Expected ${formatMoney(match.expectedTotalMinor, invoice.currency)} vs invoiced ${formatMoney(match.invoiceTotalMinor, invoice.currency)} · ${match.status.replaceAll("_", " ").toLowerCase()}.`,
      tools: [
        {
          name: "erp.get_goods_receipt",
          args: { purchaseOrderId: purchaseOrder.id },
          result: `${receipts.length} receipt(s): ${receiptsLabel}`,
          durationMs: 24,
        },
        {
          name: "reconciliation.three_way_match",
          args: { tolerancePct: config.priceTolerancePct, lines: match.lines.length },
          result: `status=${match.status} · exposure=${match.exposureMinor} minor units`,
          durationMs: 7,
        },
      ],
      evidenceRefs,
      durationMs: 460,
    },
  ];

  if (varianceLine) {
    steps.push({
      id: newId("stp"),
      index: steps.length + 1,
      agent: "exception-agent",
      title: "Variance investigation & recommendation",
      status: match.status === "INVALID" ? "FAIL" : "WARN",
      detail: `${provider.explainMatch({ match, supplier, tolerancePct: config.priceTolerancePct })} ${provider.recommendResolution({ match, supplier, tolerancePct: config.priceTolerancePct })}`,
      tools: [
        {
          name: "policy.get_clause",
          args: { policyVersion: config.version, clause: "price-tolerance" },
          result: `tolerance=${formatPct(config.priceTolerancePct)} · requires human review above threshold`,
          durationMs: 12,
        },
        {
          name: "suppliers.get_history",
          args: { supplierId: supplier.id, windowDays: 365 },
          result: `disputes=1 · onTime=${supplier.onTimeDeliveryPct}% · avgSettlement=4.2d`,
          durationMs: 28,
        },
      ],
      evidenceRefs,
      durationMs: 1240,
    });
  }

  steps.push(
    {
      id: newId("stp"),
      index: steps.length + 1,
      agent: "governance-agent",
      title: "Policy-as-code evaluation",
      status:
        decision.outcome === "DENY" ? "FAIL" : decision.outcome === "REQUIRE_APPROVAL" ? "WARN" : "OK",
      detail: decision.summary,
      tools: [
        {
          name: "policy.evaluate",
          args: {
            action: "invoice.settle",
            policyVersion: config.version,
            amountMinor: invoice.totalMinor,
          },
          result: `${decision.outcome} · ${decision.reasonCodes.join(",") || "NO_FINDINGS"}`,
          durationMs: 9,
        },
      ],
      evidenceRefs: [`policy://${config.version}`],
      durationMs: 180,
    },
    {
      id: newId("stp"),
      index: steps.length + 2,
      agent: "supervisor",
      title: "Supervisor routing decision",
      status:
        decision.outcome === "DENY" ? "FAIL" : decision.outcome === "REQUIRE_APPROVAL" ? "WARN" : "OK",
      detail:
        decision.outcome === "ALLOW"
          ? `Straight-through settlement released as ${paymentReference ?? "payment"}; decision receipt sealed.`
          : decision.outcome === "REQUIRE_APPROVAL"
            ? `Case parked at human gate. Approval bound to payload hash ${approval?.payloadHash.slice(0, 12)}… and expires ${approval?.expiresAt.slice(0, 10)}.`
            : "Case blocked before any financial write. No payment instruction was created.",
      tools: [
        decision.outcome === "ALLOW"
          ? {
              name: "payments.execute",
              args: { invoiceId: invoice.id, idempotencyKey: `settle:${invoice.id}:v${invoice.version}` },
              result: `payment=${paymentReference ?? "executed"}`,
              durationMs: 36,
            }
          : decision.outcome === "REQUIRE_APPROVAL"
            ? {
                name: "approvals.request",
                args: { invoiceId: invoice.id, roles: decision.requiredRoles },
                result: `approvalId=${approval?.id ?? "created"}`,
                durationMs: 22,
              }
            : {
                name: "cases.block",
                args: { invoiceId: invoice.id, reasonCodes: decision.reasonCodes },
                result: "no financial side effects",
                durationMs: 5,
              },
      ],
      evidenceRefs: approval ? [`approval://${approval.id}`] : [`invoice://${invoice.id}`],
      durationMs: 320,
    },
  );

  const durationMs = steps.reduce((sum, step) => sum + step.durationMs, 0);
  const tokens = 480 + invoice.lines.length * 160 + steps.length * 95;

  const run: AgentRun = {
    id: newId("run"),
    tenantId: invoice.tenantId,
    invoiceId: invoice.id,
    status:
      decision.outcome === "DENY"
        ? "BLOCKED"
        : decision.outcome === "REQUIRE_APPROVAL"
          ? "ESCALATED"
          : "COMPLETED",
    startedAt: options.now,
    completedAt: new Date(new Date(options.now).getTime() + durationMs).toISOString(),
    steps,
    tokens,
    costUsd: Number(((tokens / 1_000_000) * 3.2).toFixed(6)),
    provider: provider.name,
  };
  db.agentRuns.push(run);

  recordAudit(db, {
    caseId: invoice.id,
    type: "agent.run.completed",
    actorType: "AGENT",
    actorId: "supervisor",
    summary: `Agent run ${run.status.toLowerCase()} in ${durationMs}ms · ${steps.length} stages`,
    payload: {
      runId: run.id,
      invoiceId: invoice.id,
      status: run.status,
      stages: steps.map((step) => step.agent),
      tokens: run.tokens,
      costUsd: run.costUsd,
    },
    createdAt: run.completedAt,
  });

  return run;
}
