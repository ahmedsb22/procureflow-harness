import { ingestInvoice } from "@/application/ingest";
import type {
  Analytics,
  Database,
  GoodsReceipt,
  PolicyRecord,
  PurchaseOrder,
  Supplier,
  Tenant,
} from "@/domain/model";

const DAY = 86_400_000;

function iso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function daysFromNow(days: number): string {
  return iso(days * DAY);
}

function hoursAgo(hours: number): string {
  return iso(-hours * 3_600_000);
}

const tenant: Tenant = {
  id: "tnt_northwind",
  name: "Northwind Industrial",
  slug: "northwind",
  baseCurrency: "EUR",
  demoUser: {
    id: "usr_mlaurent",
    name: "Margaux Laurent",
    email: "m.laurent@northwind.example",
    roles: ["FINANCE_MANAGER", "PROCUREMENT_ADMIN"],
  },
};

const suppliers: Supplier[] = [
  {
    id: "sup_helix",
    tenantId: tenant.id,
    legalName: "Helix Precision Components GmbH",
    taxId: "DE811907980",
    country: "DE",
    category: "Precision components",
    status: "APPROVED",
    riskScore: 18,
    onTimeDeliveryPct: 96,
    contractExpiresAt: daysFromNow(330),
    paymentTermsDays: 30,
  },
  {
    id: "sup_apex",
    tenantId: tenant.id,
    legalName: "Apex Machining Ltd",
    taxId: "GB398221745",
    country: "GB",
    category: "Machined parts",
    status: "APPROVED",
    riskScore: 46,
    onTimeDeliveryPct: 91,
    contractExpiresAt: daysFromNow(120),
    paymentTermsDays: 45,
  },
  {
    id: "sup_nordic",
    tenantId: tenant.id,
    legalName: "Nordic Steel Works AB",
    taxId: "SE5567842290",
    country: "SE",
    category: "Raw materials",
    status: "APPROVED",
    riskScore: 31,
    onTimeDeliveryPct: 98,
    contractExpiresAt: daysFromNow(210),
    paymentTermsDays: 30,
  },
  {
    id: "sup_vertex",
    tenantId: tenant.id,
    legalName: "Vertex Logistics GmbH",
    taxId: "DE292847113",
    country: "DE",
    category: "Logistics",
    status: "PENDING_COMPLIANCE",
    riskScore: 72,
    onTimeDeliveryPct: 84,
    contractExpiresAt: daysFromNow(60),
    paymentTermsDays: 21,
  },
];

const purchaseOrders: PurchaseOrder[] = [
  {
    id: "po_0142",
    tenantId: tenant.id,
    number: "PO-2026-0142",
    supplierId: "sup_helix",
    currency: "EUR",
    status: "PARTIALLY_RECEIVED",
    lines: [
      {
        id: "pol_220",
        sku: "HX-220",
        description: "Aluminium housing, anodized",
        quantity: 200,
        unitPriceMinor: 4500,
      },
      {
        id: "pol_sk",
        sku: "HX-SK",
        description: "Seal kit, high-pressure",
        quantity: 250,
        unitPriceMinor: 1200,
      },
    ],
    totalMinor: 1_200_000,
    budgetMinor: 1_500_000,
    version: 2,
    createdAt: daysFromNow(-24),
  },
  {
    id: "po_0149",
    tenantId: tenant.id,
    number: "PO-2026-0149",
    supplierId: "sup_apex",
    currency: "EUR",
    status: "CLOSED",
    lines: [
      {
        id: "pol_ax",
        sku: "AX-90",
        description: "CNC bracket, 6061-T6",
        quantity: 500,
        unitPriceMinor: 1800,
      },
    ],
    totalMinor: 900_000,
    budgetMinor: 950_000,
    version: 1,
    createdAt: daysFromNow(-18),
  },
  {
    id: "po_0151",
    tenantId: tenant.id,
    number: "PO-2026-0151",
    supplierId: "sup_vertex",
    currency: "EUR",
    status: "CLOSED",
    lines: [
      {
        id: "pol_frt",
        sku: "FRT-EU",
        description: "Inbound freight, expedited lane",
        quantity: 1,
        unitPriceMinor: 420_000,
      },
    ],
    totalMinor: 420_000,
    budgetMinor: 450_000,
    version: 1,
    createdAt: daysFromNow(-12),
  },
  {
    id: "po_0155",
    tenantId: tenant.id,
    number: "PO-2026-0155",
    supplierId: "sup_helix",
    currency: "EUR",
    status: "CLOSED",
    lines: [
      {
        id: "pol_gb",
        sku: "HX-GB",
        description: "Precision gearbox, series 7",
        quantity: 10,
        unitPriceMinor: 290_000,
      },
    ],
    totalMinor: 2_900_000,
    budgetMinor: 3_000_000,
    version: 1,
    createdAt: daysFromNow(-9),
  },
  {
    id: "po_0157",
    tenantId: tenant.id,
    number: "PO-2026-0157",
    supplierId: "sup_nordic",
    currency: "EUR",
    status: "PARTIALLY_RECEIVED",
    lines: [
      {
        id: "pol_ns",
        sku: "NS-44",
        description: "Cold-rolled steel coil, 2.5mm",
        quantity: 100,
        unitPriceMinor: 2000,
      },
    ],
    totalMinor: 200_000,
    budgetMinor: 260_000,
    version: 1,
    createdAt: daysFromNow(-16),
  },
];

const goodsReceipts: GoodsReceipt[] = [
  {
    id: "grn_7781",
    tenantId: tenant.id,
    poId: "po_0142",
    number: "GRN-7781",
    carrier: "DHL Freight",
    lines: [
      { poLineId: "pol_220", quantity: 180 },
      { poLineId: "pol_sk", quantity: 250 },
    ],
    receivedAt: daysFromNow(-6),
  },
  {
    id: "grn_7794",
    tenantId: tenant.id,
    poId: "po_0149",
    number: "GRN-7794",
    carrier: "DB Schenker",
    lines: [{ poLineId: "pol_ax", quantity: 500 }],
    receivedAt: daysFromNow(-8),
  },
  {
    id: "grn_7801",
    tenantId: tenant.id,
    poId: "po_0151",
    number: "GRN-7801",
    carrier: "Vertex Fleet",
    lines: [{ poLineId: "pol_frt", quantity: 1 }],
    receivedAt: daysFromNow(-5),
  },
  {
    id: "grn_7808",
    tenantId: tenant.id,
    poId: "po_0155",
    number: "GRN-7808",
    carrier: "DHL Freight",
    lines: [{ poLineId: "pol_gb", quantity: 10 }],
    receivedAt: daysFromNow(-4),
  },
  {
    id: "grn_7812",
    tenantId: tenant.id,
    poId: "po_0157",
    number: "GRN-7812",
    carrier: "Nordic Haulage",
    lines: [{ poLineId: "pol_ns", quantity: 60 }],
    receivedAt: daysFromNow(-5),
  },
];

const activePolicy: PolicyRecord = {
  version: "2026.1",
  effectiveFrom: daysFromNow(-45),
  authoredBy: "Group Finance · Policy Office",
  status: "ACTIVE",
  changeNote:
    "Raised managerial gate to €25,000, auto-approve cap to €15,000, kept 2% price tolerance.",
  config: {
    version: "2026.1",
    effectiveFrom: daysFromNow(-45),
    autoApproveCapMinor: 1_500_000,
    managerApprovalThresholdMinor: 2_500_000,
    execApprovalThresholdMinor: 25_000_000,
    priceTolerancePct: 2,
    allowedCurrencies: ["EUR", "USD", "GBP"],
    requireApprovedSupplier: true,
    requireValidContract: true,
    duplicateWindowDays: 180,
    approvalTtlHours: 72,
  },
};

const previousPolicy: PolicyRecord = {
  version: "2025.4",
  effectiveFrom: daysFromNow(-220),
  authoredBy: "Group Finance · Policy Office",
  status: "SUPERSEDED",
  changeNote: "Baseline controls for P2P automation pilot.",
  config: {
    version: "2025.4",
    effectiveFrom: daysFromNow(-220),
    autoApproveCapMinor: 1_000_000,
    managerApprovalThresholdMinor: 2_000_000,
    execApprovalThresholdMinor: 20_000_000,
    priceTolerancePct: 2,
    allowedCurrencies: ["EUR", "USD"],
    requireApprovedSupplier: true,
    requireValidContract: true,
    duplicateWindowDays: 180,
    approvalTtlHours: 48,
  },
};

const analytics: Analytics = {
  trend: [
    { month: "Jul", spendMinor: 64_500_000, exceptions: 24, stpPct: 61 },
    { month: "Aug", spendMinor: 71_200_000, exceptions: 21, stpPct: 64 },
    { month: "Sep", spendMinor: 68_900_000, exceptions: 26, stpPct: 63 },
    { month: "Oct", spendMinor: 79_400_000, exceptions: 19, stpPct: 69 },
    { month: "Nov", spendMinor: 88_100_000, exceptions: 17, stpPct: 72 },
    { month: "Dec", spendMinor: 92_600_000, exceptions: 14, stpPct: 76 },
  ],
  categorySpend: [
    { name: "Precision components", amountMinor: 52_400_000 },
    { name: "Logistics", amountMinor: 18_200_000 },
    { name: "Raw materials", amountMinor: 14_800_000 },
    { name: "MRO & consumables", amountMinor: 7_300_000 },
  ],
};

export function createSeedDb(): Database {
  const db: Database = {
    schemaVersion: 1,
    tenant,
    suppliers,
    purchaseOrders,
    goodsReceipts,
    invoices: [],
    approvals: [],
    payments: [],
    auditEvents: [],
    agentRuns: [],
    policies: [activePolicy, previousPolicy],
    analytics,
  };

  // 1 — Clean invoice within the auto-approve cap: straight-through settlement.
  ingestInvoice(db, {
    supplierId: "sup_apex",
    poId: "po_0149",
    number: "INV-2026-8834",
    source: "EMAIL",
    taxRatePct: 19,
    receivedAt: hoursAgo(26),
    processedAt: hoursAgo(25.8),
    lines: [{ poLineId: "pol_ax", quantity: 500, unitPriceMinor: 1800 }],
  });

  // 2 — Flagship exception: €12,500 net vs €11,100 accepted, 11.1% price drift.
  ingestInvoice(db, {
    supplierId: "sup_helix",
    poId: "po_0142",
    number: "INV-2026-8852",
    source: "EMAIL",
    taxRatePct: 19,
    receivedAt: hoursAgo(5),
    processedAt: hoursAgo(4.9),
    lines: [
      { poLineId: "pol_220", quantity: 200, unitPriceMinor: 5000 },
      { poLineId: "pol_sk", quantity: 250, unitPriceMinor: 1000 },
    ],
  });

  // 3 — Exact duplicate of invoice #1: blocked before any financial write.
  ingestInvoice(db, {
    supplierId: "sup_apex",
    poId: "po_0149",
    number: "INV-2026-8834",
    source: "EDI",
    taxRatePct: 19,
    receivedAt: hoursAgo(20),
    processedAt: hoursAgo(19.9),
    lines: [{ poLineId: "pol_ax", quantity: 500, unitPriceMinor: 1800 }],
  });

  // 4 — Supplier stuck in compliance: spend locked by policy.
  ingestInvoice(db, {
    supplierId: "sup_vertex",
    poId: "po_0151",
    number: "INV-VX-2291",
    source: "PORTAL",
    taxRatePct: 19,
    receivedAt: hoursAgo(72),
    processedAt: hoursAgo(71.8),
    lines: [{ poLineId: "pol_frt", quantity: 1, unitPriceMinor: 420_000 }],
  });

  // 5 — Clean but above managerial threshold: creator/checker gate.
  ingestInvoice(db, {
    supplierId: "sup_helix",
    poId: "po_0155",
    number: "INV-2026-8861",
    source: "EMAIL",
    taxRatePct: 19,
    receivedAt: hoursAgo(9),
    processedAt: hoursAgo(8.8),
    lines: [{ poLineId: "pol_gb", quantity: 10, unitPriceMinor: 290_000 }],
  });

  // 6 — Partial delivery invoiced for accepted quantity only: clean match.
  ingestInvoice(db, {
    supplierId: "sup_nordic",
    poId: "po_0157",
    number: "INV-NS-44120",
    source: "EDI",
    taxRatePct: 19,
    receivedAt: hoursAgo(96),
    processedAt: hoursAgo(95.5),
    lines: [{ poLineId: "pol_ns", quantity: 60, unitPriceMinor: 2000 }],
  });

  return db;
}
