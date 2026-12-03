"""Repository boundary between the application services and SQL.

The application layer works with plain domain dataclasses. This adapter loads a
tenant-scoped `Workspace` and persists it with merge semantics inside one
transaction. Swapping PostgreSQL in is a connection-string change; replacing the
storage technology entirely means replacing this class only.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import asdict
from typing import Any, TypeVar

from sqlalchemy import delete, inspect, select, text
from sqlalchemy.orm import Session

from domain.shared.model import (
    AgentRun,
    AgentStep,
    Approval,
    AuditEvent,
    GoodsReceipt,
    GoodsReceiptLine,
    Invoice,
    InvoiceLine,
    MatchResult,
    Payment,
    PolicyConfig,
    PolicyCheck,
    PolicyDecision,
    PolicyRecord,
    PurchaseOrder,
    PurchaseOrderLine,
    ReconcileLine,
    Supplier,
    Tenant,
    ToolCall,
    Workspace,
)
from pf_platform.database.models import (
    AgentRunRow,
    ApprovalRow,
    AuditEventRow,
    Base,
    GoodsReceiptRow,
    InvoiceRow,
    PaymentRow,
    PolicyRecordRow,
    PurchaseOrderRow,
    SupplierRow,
    TenantRow,
)

T = TypeVar("T")


def _row_dict(row: Any) -> dict[str, Any]:
    return {column.key: getattr(row, column.key) for column in inspect(row).mapper.column_attrs}


def _merge(session: Session, row_type: Any, payload: dict[str, Any]) -> None:
    session.merge(row_type(**payload))


def _hydrate_match(payload: dict[str, Any] | None) -> MatchResult | None:
    if not payload:
        return None
    lines = [ReconcileLine(**line) for line in payload["lines"]]
    return MatchResult(**{**payload, "lines": lines})


def _hydrate_policy(payload: dict[str, Any] | None) -> PolicyDecision | None:
    if not payload:
        return None
    checks = [PolicyCheck(**check) for check in payload["checks"]]
    return PolicyDecision(**{**payload, "checks": checks})


def _hydrate_invoice(row: InvoiceRow) -> Invoice:
    data = _row_dict(row)
    data["lines"] = [InvoiceLine(**line) for line in data["lines"]]
    data["match"] = _hydrate_match(data["match"])
    data["policy"] = _hydrate_policy(data["policy"])
    return Invoice(**data)


def _hydrate_order(row: PurchaseOrderRow) -> PurchaseOrder:
    data = _row_dict(row)
    data["lines"] = [PurchaseOrderLine(**line) for line in data["lines"]]
    return PurchaseOrder(**data)


def _hydrate_receipt(row: GoodsReceiptRow) -> GoodsReceipt:
    data = _row_dict(row)
    data["lines"] = [GoodsReceiptLine(**line) for line in data["lines"]]
    return GoodsReceipt(**data)


def _hydrate_run(row: AgentRunRow) -> AgentRun:
    data = _row_dict(row)
    data["steps"] = [
        AgentStep(
            **{
                **step,
                "tools": [ToolCall(**tool) for tool in step["tools"]],
            }
        )
        for step in data["steps"]
    ]
    return AgentRun(**data)


def _hydrate_policy_record(row: PolicyRecordRow) -> PolicyRecord:
    data = _row_dict(row)
    data["config"] = PolicyConfig(**data["config"])
    return PolicyRecord(**data)


class WorkspaceRepository:
    def __init__(self, session: Session, tenant_slug: str = "northwind") -> None:
        self.session = session
        self.tenant_slug = tenant_slug

    # ------------------------------------------------------------------ load
    def load(self) -> Workspace:
        tenant_row = self.session.scalar(
            select(TenantRow).where(TenantRow.slug == self.tenant_slug)
        )
        if tenant_row is None:
            raise LookupError(
                f"Tenant '{self.tenant_slug}' is not provisioned. Run the seed command."
            )
        tenant = Tenant(**_row_dict(tenant_row))

        tenant_id = tenant.id
        suppliers = [
            Supplier(**_row_dict(row))
            for row in self.session.scalars(
                select(SupplierRow).where(SupplierRow.tenant_id == tenant_id)
            )
        ]
        orders = [
            _hydrate_order(row)
            for row in self.session.scalars(
                select(PurchaseOrderRow).where(PurchaseOrderRow.tenant_id == tenant_id)
            )
        ]
        receipts = [
            _hydrate_receipt(row)
            for row in self.session.scalars(
                select(GoodsReceiptRow).where(GoodsReceiptRow.tenant_id == tenant_id)
            )
        ]
        invoices = [
            _hydrate_invoice(row)
            for row in self.session.scalars(
                select(InvoiceRow).where(InvoiceRow.tenant_id == tenant_id)
            )
        ]
        approvals = [
            Approval(**_row_dict(row))
            for row in self.session.scalars(
                select(ApprovalRow).where(ApprovalRow.tenant_id == tenant_id)
            )
        ]
        payments = [
            Payment(**_row_dict(row))
            for row in self.session.scalars(
                select(PaymentRow).where(PaymentRow.tenant_id == tenant_id)
            )
        ]
        events = [
            AuditEvent(**_row_dict(row))
            for row in self.session.scalars(
                select(AuditEventRow)
                .where(AuditEventRow.tenant_id == tenant_id)
                .order_by(AuditEventRow.seq)
            )
        ]
        runs = [
            _hydrate_run(row)
            for row in self.session.scalars(
                select(AgentRunRow).where(AgentRunRow.tenant_id == tenant_id)
            )
        ]
        policies = [
            _hydrate_policy_record(row)
            for row in self.session.scalars(
                select(PolicyRecordRow).order_by(PolicyRecordRow.effective_from)
            )
        ]
        return Workspace(
            tenant=tenant,
            suppliers=suppliers,
            purchase_orders=orders,
            goods_receipts=receipts,
            invoices=invoices,
            approvals=approvals,
            payments=payments,
            audit_events=events,
            agent_runs=runs,
            policies=policies,
        )

    # ------------------------------------------------------------------ save
    def save(self, workspace: Workspace) -> None:
        _merge(self.session, TenantRow, asdict(workspace.tenant))
        for supplier in workspace.suppliers:
            _merge(self.session, SupplierRow, asdict(supplier))
        for order in workspace.purchase_orders:
            _merge(self.session, PurchaseOrderRow, asdict(order))
        for receipt in workspace.goods_receipts:
            _merge(self.session, GoodsReceiptRow, asdict(receipt))
        for invoice in workspace.invoices:
            _merge(self.session, InvoiceRow, asdict(invoice))
        for approval in workspace.approvals:
            _merge(self.session, ApprovalRow, asdict(approval))
        for payment in workspace.payments:
            _merge(self.session, PaymentRow, asdict(payment))
        for event in workspace.audit_events:
            _merge(self.session, AuditEventRow, asdict(event))
        for run in workspace.agent_runs:
            _merge(self.session, AgentRunRow, asdict(run))
        for policy in workspace.policies:
            _merge(self.session, PolicyRecordRow, asdict(policy))

    # ------------------------------------------------------------ transaction
    def transact(self, operation: Callable[[Workspace], T]) -> T:
        workspace = self.load()
        result = operation(workspace)
        self.save(workspace)
        self.session.commit()
        return result

    # ------------------------------------------------------------------ admin
    def provision(self, workspace: Workspace) -> None:
        self.save(workspace)
        self.session.commit()

    def wipe(self) -> None:
        for table in reversed(Base.metadata.sorted_tables):
            self.session.execute(delete(table))
        self.session.commit()

    def exists(self) -> bool:
        try:
            value = self.session.scalar(text("SELECT COUNT(*) FROM tenants"))
        except Exception:  # table missing on a fresh database
            return False
        return bool(value)
