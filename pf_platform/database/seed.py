"""Deterministic demo fixtures: Northwind Industrial, six invoice cases.

Relative timestamps keep the demo fresh whenever it is provisioned, while every
financial figure — and therefore every decision — stays identical.
"""

from __future__ import annotations

from apps.agent_worker.pipeline import run_invoice_pipeline
from domain.accounts_payable.application.ingestion import (
    IngestInvoiceInput,
    IngestLineInput,
    ingest_invoice,
)
from domain.shared.clock import iso_offset
from domain.shared.model import (
    GoodsReceipt,
    GoodsReceiptLine,
    PolicyConfig,
    PolicyRecord,
    PurchaseOrder,
    PurchaseOrderLine,
    Supplier,
    Tenant,
    Workspace,
)
from pf_platform.database.repositories import WorkspaceRepository

TENANT_ID = "tnt_northwind"


def _active_policy() -> PolicyRecord:
    effective = iso_offset(days=-45)
    return PolicyRecord(
        version="2026.1",
        effective_from=effective,
        authored_by="Group Finance · Policy Office",
        status="ACTIVE",
        change_note=(
            "Raised managerial gate to €25,000, auto-approve cap to €15,000, "
            "kept 2% price tolerance."
        ),
        config=PolicyConfig(
            version="2026.1",
            effective_from=effective,
            auto_approve_cap_minor=1_500_000,
            manager_approval_threshold_minor=2_500_000,
            exec_approval_threshold_minor=25_000_000,
            price_tolerance_pct=2,
            allowed_currencies=["EUR", "USD", "GBP"],
            require_approved_supplier=True,
            require_valid_contract=True,
            duplicate_window_days=180,
            approval_ttl_hours=72,
        ),
    )


def _previous_policy() -> PolicyRecord:
    effective = iso_offset(days=-220)
    return PolicyRecord(
        version="2025.4",
        effective_from=effective,
        authored_by="Group Finance · Policy Office",
        status="SUPERSEDED",
        change_note="Baseline controls for P2P automation pilot.",
        config=PolicyConfig(
            version="2025.4",
            effective_from=effective,
            auto_approve_cap_minor=1_000_000,
            manager_approval_threshold_minor=2_000_000,
            exec_approval_threshold_minor=20_000_000,
            price_tolerance_pct=2,
            allowed_currencies=["EUR", "USD"],
            require_approved_supplier=True,
            require_valid_contract=True,
            duplicate_window_days=180,
            approval_ttl_hours=48,
        ),
    )


def _suppliers() -> list[Supplier]:
    return [
        Supplier(
            id="sup_helix",
            tenant_id=TENANT_ID,
            legal_name="Helix Precision Components GmbH",
            tax_id="DE811907980",
            country="DE",
            category="Precision components",
            status="APPROVED",
            risk_score=18,
            on_time_delivery_pct=96,
            contract_expires_at=iso_offset(days=330),
            payment_terms_days=30,
        ),
        Supplier(
            id="sup_apex",
            tenant_id=TENANT_ID,
            legal_name="Apex Machining Ltd",
            tax_id="GB398221745",
            country="GB",
            category="Machined parts",
            status="APPROVED",
            risk_score=46,
            on_time_delivery_pct=91,
            contract_expires_at=iso_offset(days=120),
            payment_terms_days=45,
        ),
        Supplier(
            id="sup_nordic",
            tenant_id=TENANT_ID,
            legal_name="Nordic Steel Works AB",
            tax_id="SE5567842290",
            country="SE",
            category="Raw materials",
            status="APPROVED",
            risk_score=31,
            on_time_delivery_pct=98,
            contract_expires_at=iso_offset(days=210),
            payment_terms_days=30,
        ),
        Supplier(
            id="sup_vertex",
            tenant_id=TENANT_ID,
            legal_name="Vertex Logistics GmbH",
            tax_id="DE292847113",
            country="DE",
            category="Logistics",
            status="PENDING_COMPLIANCE",
            risk_score=72,
            on_time_delivery_pct=84,
            contract_expires_at=iso_offset(days=60),
            payment_terms_days=21,
        ),
    ]


def _purchase_orders() -> list[PurchaseOrder]:
    return [
        PurchaseOrder(
            id="po_0142",
            tenant_id=TENANT_ID,
            number="PO-2026-0142",
            supplier_id="sup_helix",
            currency="EUR",
            status="PARTIALLY_RECEIVED",
            lines=[
                PurchaseOrderLine(
                    id="pol_220",
                    sku="HX-220",
                    description="Aluminium housing, anodized",
                    quantity=200,
                    unit_price_minor=4500,
                ),
                PurchaseOrderLine(
                    id="pol_sk",
                    sku="HX-SK",
                    description="Seal kit, high-pressure",
                    quantity=250,
                    unit_price_minor=1200,
                ),
            ],
            total_minor=1_200_000,
            budget_minor=1_500_000,
            version=2,
            created_at=iso_offset(days=-24),
        ),
        PurchaseOrder(
            id="po_0149",
            tenant_id=TENANT_ID,
            number="PO-2026-0149",
            supplier_id="sup_apex",
            currency="EUR",
            status="CLOSED",
            lines=[
                PurchaseOrderLine(
                    id="pol_ax",
                    sku="AX-90",
                    description="CNC bracket, 6061-T6",
                    quantity=500,
                    unit_price_minor=1800,
                )
            ],
            total_minor=900_000,
            budget_minor=950_000,
            version=1,
            created_at=iso_offset(days=-18),
        ),
        PurchaseOrder(
            id="po_0151",
            tenant_id=TENANT_ID,
            number="PO-2026-0151",
            supplier_id="sup_vertex",
            currency="EUR",
            status="CLOSED",
            lines=[
                PurchaseOrderLine(
                    id="pol_frt",
                    sku="FRT-EU",
                    description="Inbound freight, expedited lane",
                    quantity=1,
                    unit_price_minor=420_000,
                )
            ],
            total_minor=420_000,
            budget_minor=450_000,
            version=1,
            created_at=iso_offset(days=-12),
        ),
        PurchaseOrder(
            id="po_0155",
            tenant_id=TENANT_ID,
            number="PO-2026-0155",
            supplier_id="sup_helix",
            currency="EUR",
            status="CLOSED",
            lines=[
                PurchaseOrderLine(
                    id="pol_gb",
                    sku="HX-GB",
                    description="Precision gearbox, series 7",
                    quantity=10,
                    unit_price_minor=290_000,
                )
            ],
            total_minor=2_900_000,
            budget_minor=3_000_000,
            version=1,
            created_at=iso_offset(days=-9),
        ),
        PurchaseOrder(
            id="po_0157",
            tenant_id=TENANT_ID,
            number="PO-2026-0157",
            supplier_id="sup_nordic",
            currency="EUR",
            status="PARTIALLY_RECEIVED",
            lines=[
                PurchaseOrderLine(
                    id="pol_ns",
                    sku="NS-44",
                    description="Cold-rolled steel coil, 2.5mm",
                    quantity=100,
                    unit_price_minor=2000,
                )
            ],
            total_minor=200_000,
            budget_minor=260_000,
            version=1,
            created_at=iso_offset(days=-16),
        ),
    ]


def _goods_receipts() -> list[GoodsReceipt]:
    return [
        GoodsReceipt(
            id="grn_7781",
            tenant_id=TENANT_ID,
            po_id="po_0142",
            number="GRN-7781",
            carrier="DHL Freight",
            lines=[
                GoodsReceiptLine(po_line_id="pol_220", quantity=180),
                GoodsReceiptLine(po_line_id="pol_sk", quantity=250),
            ],
            received_at=iso_offset(days=-6),
        ),
        GoodsReceipt(
            id="grn_7794",
            tenant_id=TENANT_ID,
            po_id="po_0149",
            number="GRN-7794",
            carrier="DB Schenker",
            lines=[GoodsReceiptLine(po_line_id="pol_ax", quantity=500)],
            received_at=iso_offset(days=-8),
        ),
        GoodsReceipt(
            id="grn_7801",
            tenant_id=TENANT_ID,
            po_id="po_0151",
            number="GRN-7801",
            carrier="Vertex Fleet",
            lines=[GoodsReceiptLine(po_line_id="pol_frt", quantity=1)],
            received_at=iso_offset(days=-5),
        ),
        GoodsReceipt(
            id="grn_7808",
            tenant_id=TENANT_ID,
            po_id="po_0155",
            number="GRN-7808",
            carrier="DHL Freight",
            lines=[GoodsReceiptLine(po_line_id="pol_gb", quantity=10)],
            received_at=iso_offset(days=-4),
        ),
        GoodsReceipt(
            id="grn_7812",
            tenant_id=TENANT_ID,
            po_id="po_0157",
            number="GRN-7812",
            carrier="Nordic Haulage",
            lines=[GoodsReceiptLine(po_line_id="pol_ns", quantity=60)],
            received_at=iso_offset(days=-5),
        ),
    ]


def _analytics() -> dict:
    return {
        "trend": [
            {"month": "Jul", "spendMinor": 64_500_000, "exceptions": 24, "stpPct": 61},
            {"month": "Aug", "spendMinor": 71_200_000, "exceptions": 21, "stpPct": 64},
            {"month": "Sep", "spendMinor": 68_900_000, "exceptions": 26, "stpPct": 63},
            {"month": "Oct", "spendMinor": 79_400_000, "exceptions": 19, "stpPct": 69},
            {"month": "Nov", "spendMinor": 88_100_000, "exceptions": 17, "stpPct": 72},
            {"month": "Dec", "spendMinor": 92_600_000, "exceptions": 14, "stpPct": 76},
        ],
        "categorySpend": [
            {"name": "Precision components", "amountMinor": 52_400_000},
            {"name": "Logistics", "amountMinor": 18_200_000},
            {"name": "Raw materials", "amountMinor": 14_800_000},
            {"name": "MRO & consumables", "amountMinor": 7_300_000},
        ],
    }


def _cases() -> list[IngestInvoiceInput]:
    return [
        # 1 — Clean invoice within the auto-approve cap: straight-through settlement.
        IngestInvoiceInput(
            supplier_id="sup_apex",
            po_id="po_0149",
            number="INV-2026-8834",
            source="EMAIL",
            tax_rate_pct=19,
            received_at=iso_offset(hours=-26),
            processed_at=iso_offset(hours=-25.8),
            lines=[IngestLineInput(po_line_id="pol_ax", quantity=500, unit_price_minor=1800)],
        ),
        # 2 — Flagship: €12,500 net vs €11,100 accepted, 11.11% price drift.
        IngestInvoiceInput(
            supplier_id="sup_helix",
            po_id="po_0142",
            number="INV-2026-8852",
            source="EMAIL",
            tax_rate_pct=19,
            received_at=iso_offset(hours=-5),
            processed_at=iso_offset(hours=-4.9),
            lines=[
                IngestLineInput(po_line_id="pol_220", quantity=200, unit_price_minor=5000),
                IngestLineInput(po_line_id="pol_sk", quantity=250, unit_price_minor=1000),
            ],
        ),
        # 3 — Exact duplicate: blocked before any financial write.
        IngestInvoiceInput(
            supplier_id="sup_apex",
            po_id="po_0149",
            number="INV-2026-8834",
            source="EDI",
            tax_rate_pct=19,
            received_at=iso_offset(hours=-20),
            processed_at=iso_offset(hours=-19.9),
            lines=[IngestLineInput(po_line_id="pol_ax", quantity=500, unit_price_minor=1800)],
        ),
        # 4 — Supplier stuck in compliance: spend locked by policy.
        IngestInvoiceInput(
            supplier_id="sup_vertex",
            po_id="po_0151",
            number="INV-VX-2291",
            source="PORTAL",
            tax_rate_pct=19,
            received_at=iso_offset(hours=-72),
            processed_at=iso_offset(hours=-71.8),
            lines=[IngestLineInput(po_line_id="pol_frt", quantity=1, unit_price_minor=420_000)],
        ),
        # 5 — Clean but above managerial threshold: creator/checker gate.
        IngestInvoiceInput(
            supplier_id="sup_helix",
            po_id="po_0155",
            number="INV-2026-8861",
            source="EMAIL",
            tax_rate_pct=19,
            received_at=iso_offset(hours=-9),
            processed_at=iso_offset(hours=-8.8),
            lines=[IngestLineInput(po_line_id="pol_gb", quantity=10, unit_price_minor=290_000)],
        ),
        # 6 — Partial delivery invoiced for accepted quantity only: clean match.
        IngestInvoiceInput(
            supplier_id="sup_nordic",
            po_id="po_0157",
            number="INV-NS-44120",
            source="EDI",
            tax_rate_pct=19,
            received_at=iso_offset(hours=-96),
            processed_at=iso_offset(hours=-95.5),
            lines=[IngestLineInput(po_line_id="pol_ns", quantity=60, unit_price_minor=2000)],
        ),
    ]


def build_seed_workspace() -> Workspace:
    workspace = Workspace(
        tenant=Tenant(
            id=TENANT_ID,
            name="Northwind Industrial",
            slug="northwind",
            base_currency="EUR",
            demo_user={
                "id": "usr_mlaurent",
                "name": "Margaux Laurent",
                "email": "m.laurent@northwind.example",
                "roles": ["FINANCE_MANAGER", "PROCUREMENT_ADMIN"],
            },
            analytics=_analytics(),
        ),
        suppliers=_suppliers(),
        purchase_orders=_purchase_orders(),
        goods_receipts=_goods_receipts(),
        policies=[_active_policy(), _previous_policy()],
    )

    for case in _cases():
        invoice = ingest_invoice(workspace, case)
        run_invoice_pipeline(workspace, invoice, now=case.processed_at or invoice.received_at)
    return workspace


def seed(repository: WorkspaceRepository) -> Workspace:
    workspace = build_seed_workspace()
    repository.wipe()
    repository.provision(workspace)
    return workspace
