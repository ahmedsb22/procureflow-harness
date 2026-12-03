"""Shared domain model.

Money is always integer minor units (cents). Timestamps are ISO-8601 strings so
the same values round-trip through JSON, SQLite and PostgreSQL without timezone
drift.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

Currency = Literal["EUR", "USD", "GBP"]
SupplierStatus = Literal["APPROVED", "PENDING_COMPLIANCE", "BLOCKED"]
PurchaseOrderStatus = Literal["OPEN", "PARTIALLY_RECEIVED", "CLOSED"]
InvoiceStatus = Literal["PROCESSING", "PENDING_APPROVAL", "PAID", "BLOCKED", "REJECTED"]
InvoiceSource = Literal["EMAIL", "EDI", "PORTAL", "MANUAL"]
MatchStatus = Literal[
    "MATCHED",
    "PRICE_VARIANCE",
    "QUANTITY_VARIANCE",
    "PRICE_AND_QUANTITY_VARIANCE",
    "INVALID",
]
PolicyOutcome = Literal["ALLOW", "REQUIRE_APPROVAL", "DENY"]
ApprovalStatus = Literal["PENDING", "APPROVED", "REJECTED", "INVALIDATED", "EXPIRED"]
ActorType = Literal["AGENT", "HUMAN", "SYSTEM"]
StepStatus = Literal["OK", "WARN", "FAIL"]


@dataclass(slots=True)
class Tenant:
    id: str
    name: str
    slug: str
    base_currency: Currency
    demo_user: dict[str, Any]
    analytics: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class Supplier:
    id: str
    tenant_id: str
    legal_name: str
    tax_id: str
    country: str
    category: str
    status: SupplierStatus
    risk_score: int
    on_time_delivery_pct: int
    contract_expires_at: str
    payment_terms_days: int


@dataclass(slots=True)
class PurchaseOrderLine:
    id: str
    sku: str
    description: str
    quantity: int
    unit_price_minor: int


@dataclass(slots=True)
class PurchaseOrder:
    id: str
    tenant_id: str
    number: str
    supplier_id: str
    currency: Currency
    status: PurchaseOrderStatus
    lines: list[PurchaseOrderLine]
    total_minor: int
    budget_minor: int
    version: int
    created_at: str


@dataclass(slots=True)
class GoodsReceiptLine:
    po_line_id: str
    quantity: int


@dataclass(slots=True)
class GoodsReceipt:
    id: str
    tenant_id: str
    po_id: str
    number: str
    carrier: str
    lines: list[GoodsReceiptLine]
    received_at: str


@dataclass(slots=True)
class InvoiceLine:
    id: str
    po_line_id: str
    description: str
    quantity: int
    unit_price_minor: int


@dataclass(slots=True)
class PolicyCheck:
    name: str
    status: Literal["PASS", "WARN", "FAIL"]
    detail: str


@dataclass(slots=True)
class ReconcileLine:
    po_line_id: str
    sku: str
    description: str
    po_quantity: int
    received_quantity: int
    accepted_quantity: int
    invoiced_quantity: int
    po_unit_price_minor: int
    invoice_unit_price_minor: int
    expected_minor: int
    invoiced_minor: int
    price_variance_pct: float
    quantity_variance: int
    status: MatchStatus


@dataclass(slots=True)
class MatchResult:
    status: MatchStatus
    currency: Currency
    po_currency: Currency
    lines: list[ReconcileLine]
    expected_total_minor: int
    invoice_total_minor: int
    exposure_minor: int
    max_price_variance_pct: float
    quantity_variance_total: int
    tolerance_pct: float
    within_tolerance: bool
    blockers: list[str]


@dataclass(slots=True)
class PolicyDecision:
    outcome: PolicyOutcome
    reason_codes: list[str]
    required_roles: list[str]
    policy_version: str
    summary: str
    checks: list[PolicyCheck]
    evaluated_at: str


@dataclass(slots=True)
class Invoice:
    id: str
    tenant_id: str
    number: str
    supplier_id: str
    po_id: str
    currency: Currency
    lines: list[InvoiceLine]
    net_minor: int
    tax_rate_pct: float
    tax_minor: int
    total_minor: int
    status: InvoiceStatus
    version: int
    source: InvoiceSource
    received_at: str
    due_date: str
    extraction_confidence: float
    document_ref: str
    duplicate_of: str | None = None
    match: MatchResult | None = None
    policy: PolicyDecision | None = None
    recommendation: str | None = None


@dataclass(slots=True)
class Approval:
    id: str
    tenant_id: str
    invoice_id: str
    action: Literal["invoice.settle"]
    payload_hash: str
    policy_version: str
    amount_minor: int
    currency: Currency
    required_roles: list[str]
    status: ApprovalStatus
    requested_by: str
    requested_at: str
    expires_at: str
    decided_by: str | None = None
    decided_at: str | None = None
    comment: str | None = None
    invalidated_reason: str | None = None


@dataclass(slots=True)
class Payment:
    id: str
    tenant_id: str
    invoice_id: str
    amount_minor: int
    currency: Currency
    reference: str
    idempotency_key: str
    status: Literal["EXECUTED"]
    executed_at: str
    approval_id: str | None = None


@dataclass(slots=True)
class AuditEvent:
    id: str
    seq: int
    tenant_id: str
    case_id: str
    type: str
    actor_type: ActorType
    actor_id: str
    summary: str
    payload: dict[str, Any]
    prev_hash: str
    hash: str
    created_at: str


@dataclass(slots=True)
class ToolCall:
    name: str
    args: dict[str, Any]
    result: str
    duration_ms: int


@dataclass(slots=True)
class AgentStep:
    id: str
    index: int
    agent: str
    title: str
    status: StepStatus
    detail: str
    tools: list[ToolCall]
    evidence_refs: list[str]
    duration_ms: int


@dataclass(slots=True)
class AgentRun:
    id: str
    tenant_id: str
    invoice_id: str
    status: Literal["COMPLETED", "ESCALATED", "BLOCKED"]
    started_at: str
    completed_at: str
    steps: list[AgentStep]
    tokens: int
    cost_usd: float
    provider: str


@dataclass(slots=True)
class PolicyConfig:
    version: str
    effective_from: str
    auto_approve_cap_minor: int
    manager_approval_threshold_minor: int
    exec_approval_threshold_minor: int
    price_tolerance_pct: float
    allowed_currencies: list[Currency]
    require_approved_supplier: bool
    require_valid_contract: bool
    duplicate_window_days: int
    approval_ttl_hours: int


@dataclass(slots=True)
class PolicyRecord:
    version: str
    effective_from: str
    authored_by: str
    status: Literal["ACTIVE", "SUPERSEDED"]
    change_note: str
    config: PolicyConfig


@dataclass(slots=True)
class Workspace:
    """A tenant-scoped, fully loaded system-of-record snapshot.

    Application services mutate this object inside a single transaction; the
    repository persists the changed aggregates before commit.
    """

    tenant: Tenant
    suppliers: list[Supplier] = field(default_factory=list)
    purchase_orders: list[PurchaseOrder] = field(default_factory=list)
    goods_receipts: list[GoodsReceipt] = field(default_factory=list)
    invoices: list[Invoice] = field(default_factory=list)
    approvals: list[Approval] = field(default_factory=list)
    payments: list[Payment] = field(default_factory=list)
    audit_events: list[AuditEvent] = field(default_factory=list)
    agent_runs: list[AgentRun] = field(default_factory=list)
    policies: list[PolicyRecord] = field(default_factory=list)

    def active_policy(self) -> PolicyConfig:
        for record in self.policies:
            if record.status == "ACTIVE":
                return record.config
        raise LookupError("No active policy bundle configured")

    def supplier(self, supplier_id: str) -> Supplier | None:
        return next((s for s in self.suppliers if s.id == supplier_id), None)

    def purchase_order(self, po_id: str) -> PurchaseOrder | None:
        return next((p for p in self.purchase_orders if p.id == po_id), None)

    def invoice(self, invoice_id: str) -> Invoice | None:
        return next((i for i in self.invoices if i.id == invoice_id), None)

    def approval(self, approval_id: str) -> Approval | None:
        return next((a for a in self.approvals if a.id == approval_id), None)

    def receipts_for(self, po_id: str) -> list[GoodsReceipt]:
        return [r for r in self.goods_receipts if r.po_id == po_id]
