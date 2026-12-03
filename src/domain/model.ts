/**
 * Domain model for the ProcureFlow harness.
 *
 * These types are the shared language between the domain, application,
 * agent runtime and the HTTP layer. Money is always stored in integer minor
 * units (cents) — never floating point — so financial arithmetic stays exact.
 */

export type Currency = "EUR" | "USD" | "GBP";

export type SupplierStatus = "APPROVED" | "PENDING_COMPLIANCE" | "BLOCKED";

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  baseCurrency: Currency;
  /** Simulated IAM subject for the demo session. */
  demoUser: {
    id: string;
    name: string;
    email: string;
    roles: string[];
  };
}

export interface Supplier {
  id: string;
  tenantId: string;
  legalName: string;
  taxId: string;
  country: string;
  category: string;
  status: SupplierStatus;
  riskScore: number;
  onTimeDeliveryPct: number;
  contractExpiresAt: string;
  paymentTermsDays: number;
}

export interface PurchaseOrderLine {
  id: string;
  sku: string;
  description: string;
  quantity: number;
  unitPriceMinor: number;
}

export type PurchaseOrderStatus = "OPEN" | "PARTIALLY_RECEIVED" | "CLOSED";

export interface PurchaseOrder {
  id: string;
  tenantId: string;
  number: string;
  supplierId: string;
  currency: Currency;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  totalMinor: number;
  budgetMinor: number;
  version: number;
  createdAt: string;
}

export interface GoodsReceiptLine {
  poLineId: string;
  quantity: number;
}

export interface GoodsReceipt {
  id: string;
  tenantId: string;
  poId: string;
  number: string;
  carrier: string;
  lines: GoodsReceiptLine[];
  receivedAt: string;
}

export type InvoiceStatus =
  | "PROCESSING"
  | "PENDING_APPROVAL"
  | "PAID"
  | "BLOCKED"
  | "REJECTED";

export type InvoiceSource = "EMAIL" | "EDI" | "PORTAL" | "MANUAL";

export interface InvoiceLine {
  id: string;
  poLineId: string;
  description: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface Invoice {
  id: string;
  tenantId: string;
  number: string;
  supplierId: string;
  poId: string;
  currency: Currency;
  lines: InvoiceLine[];
  netMinor: number;
  taxRatePct: number;
  taxMinor: number;
  totalMinor: number;
  status: InvoiceStatus;
  version: number;
  source: InvoiceSource;
  receivedAt: string;
  dueDate: string;
  extractionConfidence: number;
  documentRef: string;
  duplicateOf?: string;
  match?: MatchResult;
  policy?: PolicyDecision;
  recommendation?: string;
}

export type LineMatchStatus =
  | "MATCHED"
  | "PRICE_VARIANCE"
  | "QUANTITY_VARIANCE"
  | "PRICE_AND_QUANTITY_VARIANCE"
  | "INVALID";

export type MatchStatus = LineMatchStatus;

export interface ReconcileLineResult {
  poLineId: string;
  sku: string;
  description: string;
  poQuantity: number;
  receivedQuantity: number;
  acceptedQuantity: number;
  invoicedQuantity: number;
  poUnitPriceMinor: number;
  invoiceUnitPriceMinor: number;
  expectedMinor: number;
  invoicedMinor: number;
  priceVariancePct: number;
  quantityVariance: number;
  status: LineMatchStatus;
}

export interface MatchResult {
  status: MatchStatus;
  currency: Currency;
  poCurrency: Currency;
  lines: ReconcileLineResult[];
  expectedTotalMinor: number;
  invoiceTotalMinor: number;
  exposureMinor: number;
  maxPriceVariancePct: number;
  quantityVarianceTotal: number;
  tolerancePct: number;
  withinTolerance: boolean;
  blockers: string[];
}

export type PolicyOutcome = "ALLOW" | "REQUIRE_APPROVAL" | "DENY";

export interface PolicyCheck {
  name: string;
  status: "PASS" | "WARN" | "FAIL";
  detail: string;
}

export interface PolicyDecision {
  outcome: PolicyOutcome;
  reasonCodes: string[];
  requiredRoles: string[];
  policyVersion: string;
  summary: string;
  checks: PolicyCheck[];
  evaluatedAt: string;
}

export interface PolicyConfig {
  version: string;
  effectiveFrom: string;
  autoApproveCapMinor: number;
  managerApprovalThresholdMinor: number;
  execApprovalThresholdMinor: number;
  priceTolerancePct: number;
  allowedCurrencies: Currency[];
  requireApprovedSupplier: boolean;
  requireValidContract: boolean;
  duplicateWindowDays: number;
  approvalTtlHours: number;
}

export interface PolicyRecord {
  version: string;
  effectiveFrom: string;
  authoredBy: string;
  status: "ACTIVE" | "SUPERSEDED";
  changeNote: string;
  config: PolicyConfig;
}

export type ApprovalStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "INVALIDATED"
  | "EXPIRED";

export interface Approval {
  id: string;
  tenantId: string;
  invoiceId: string;
  action: "invoice.settle";
  payloadHash: string;
  policyVersion: string;
  amountMinor: number;
  currency: Currency;
  requiredRoles: string[];
  status: ApprovalStatus;
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  decidedBy?: string;
  decidedAt?: string;
  comment?: string;
  invalidatedReason?: string;
}

export type PaymentStatus = "EXECUTED";

export interface Payment {
  id: string;
  tenantId: string;
  invoiceId: string;
  approvalId?: string;
  amountMinor: number;
  currency: Currency;
  reference: string;
  idempotencyKey: string;
  status: PaymentStatus;
  executedAt: string;
}

export type ActorType = "AGENT" | "HUMAN" | "SYSTEM";

export interface AuditEvent {
  id: string;
  seq: number;
  tenantId: string;
  caseId: string;
  type: string;
  actorType: ActorType;
  actorId: string;
  summary: string;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
  createdAt: string;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  result: string;
  durationMs: number;
}

export type AgentStepStatus = "OK" | "WARN" | "FAIL";

export interface AgentStep {
  id: string;
  index: number;
  agent: string;
  title: string;
  status: AgentStepStatus;
  detail: string;
  tools: ToolCall[];
  evidenceRefs: string[];
  durationMs: number;
}

export interface AgentRun {
  id: string;
  tenantId: string;
  invoiceId: string;
  status: "COMPLETED" | "ESCALATED" | "BLOCKED";
  startedAt: string;
  completedAt: string;
  steps: AgentStep[];
  tokens: number;
  costUsd: number;
  provider: string;
}

export interface TrendPoint {
  month: string;
  spendMinor: number;
  exceptions: number;
  stpPct: number;
}

export interface CategorySpend {
  name: string;
  amountMinor: number;
}

export interface Analytics {
  trend: TrendPoint[];
  categorySpend: CategorySpend[];
}

export interface Database {
  schemaVersion: 1;
  tenant: Tenant;
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  invoices: Invoice[];
  approvals: Approval[];
  payments: Payment[];
  auditEvents: AuditEvent[];
  agentRuns: AgentRun[];
  policies: PolicyRecord[];
  analytics: Analytics;
}
