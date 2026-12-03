export interface AgentCapability {
  id: string;
  name: string;
  role: string;
  tier: "REASONING" | "DETERMINISTIC";
  supervisor: string;
  allowedTools: string[];
  forbidden: string[];
  description: string;
}

/**
 * Capability registry — agents request narrow capabilities, never raw ERP
 * credentials. This table is also what the Agent Control Center renders.
 */
export const AGENT_REGISTRY: AgentCapability[] = [
  {
    id: "supervisor",
    name: "Enterprise Supervisor",
    role: "Plan · delegate · monitor",
    tier: "REASONING",
    supervisor: "—",
    allowedTools: ["cases.get_state", "agents.delegate", "approvals.request"],
    forbidden: ["payments.execute", "erp.write", "policy.update"],
    description:
      "Decomposes the case, selects specialists, tracks global state and decides when a human gate is required.",
  },
  {
    id: "triage-agent",
    name: "Ingress & Triage",
    role: "Normalize · classify",
    tier: "REASONING",
    supervisor: "Enterprise Supervisor",
    allowedTools: ["documents.classify", "cases.create", "suppliers.match"],
    forbidden: ["payments.execute", "approvals.decide"],
    description:
      "Normalizes email, EDI and portal documents into the typed invoice contract and attaches tenant/SLA context.",
  },
  {
    id: "supplier-agent",
    name: "Supplier & Compliance",
    role: "KYB · sanctions · contracts",
    tier: "REASONING",
    supervisor: "Enterprise Supervisor",
    allowedTools: ["suppliers.get_profile", "compliance.check"],
    forbidden: ["suppliers.approve", "payments.execute"],
    description:
      "Verifies tax identity, sanctions exposure, insurance and framework-agreement validity before spend is awarded.",
  },
  {
    id: "document-agent",
    name: "Document Intelligence",
    role: "Extract · cite evidence",
    tier: "REASONING",
    supervisor: "Enterprise Supervisor",
    allowedTools: ["documents.extract", "documents.get_evidence"],
    forbidden: ["documents.approve", "erp.write"],
    description:
      "Parses supplier PDFs in an isolated sandbox and returns field-level values with page/source references.",
  },
  {
    id: "match-agent",
    name: "3-Way Match",
    role: "Reconcile · quantify variance",
    tier: "DETERMINISTIC",
    supervisor: "Enterprise Supervisor",
    allowedTools: ["reconciliation.three_way_match", "erp.get_goods_receipt"],
    forbidden: ["invoices.modify", "payments.execute"],
    description:
      "Runs the deterministic PO ↔ receipt ↔ invoice engine. The model never performs financial arithmetic.",
  },
  {
    id: "exception-agent",
    name: "Exception & Dispute",
    role: "Investigate · recommend",
    tier: "REASONING",
    supervisor: "Enterprise Supervisor",
    allowedTools: ["policy.get_clause", "suppliers.get_history", "claims.draft"],
    forbidden: ["credit_notes.issue", "payments.execute"],
    description:
      "Builds an evidence packet for price/quantity variances and drafts a supplier claim or credit-note request.",
  },
  {
    id: "governance-agent",
    name: "Policy & Governance",
    role: "Authorize · escalate",
    tier: "DETERMINISTIC",
    supervisor: "Enterprise Supervisor",
    allowedTools: ["policy.evaluate", "approvals.request"],
    forbidden: ["policy.update", "approvals.decide"],
    description:
      "Evaluates the versioned policy bundle and maps outcomes to HITL gates. Cannot approve its own requests.",
  },
  {
    id: "settlement-service",
    name: "Settlement Service",
    role: "Execute · reconcile",
    tier: "DETERMINISTIC",
    supervisor: "Application layer",
    allowedTools: ["payments.execute", "receipts.seal"],
    forbidden: ["payments.waive_approval"],
    description:
      "The only writer allowed to release funds. Requires a valid approval binding and enforces idempotency keys.",
  },
];
