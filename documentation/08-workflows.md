# 08 — Workflows

This page follows the two business processes end to end. P2P is implemented in this slice; O2C is specified here and sequenced in [11](11-deployment-roadmap.md).

---

## 1. Procure-to-Pay (P2P) — implemented

### Lifecycle

```
REQUISITION → BUDGET VALIDATION → SUPPLIER SOURCING → QUOTE EVALUATION
→ PO DRAFT → APPROVAL → PO ISSUANCE → GOODS RECEIPT → INVOICE MATCHING
   ├─ MATCH ─────────────► PAYMENT AUTHORIZATION → ERP/PAYMENT → RECONCILIATION
   └─ MISMATCH ──► EXCEPTION MANAGEMENT → HUMAN APPROVAL ─┘
```

### The flagship walkthrough

**Case:** `INV-2026-8852` from Helix Precision Components against `PO-2026-0142`.

1. **Ingress & triage** — the email/PDF is normalised into typed lines; tenant, source and SLA attached; extraction confidence recorded.
2. **Supplier & compliance** — KYB verified, sanctions clear, framework agreement valid.
3. **Document intelligence** — fields extracted with citations; net total re-derived from lines.
4. **Three-way match (deterministic)** — accepted `€11,100` vs invoiced `€12,500`; exposure `€1,400`; status `PRICE_AND_QUANTITY_VARIANCE`.
5. **Exception & dispute** — the provider explains the variance and recommends a credit note; the applicable policy clause is retrieved.
6. **Policy & governance** — `REQUIRE_APPROVAL`, required role `FINANCE_MANAGER`, policy version recorded.
7. **Supervisor** — case parked at the human gate; approval bound to the payload hash; no financial write.

On approval, the settlement boundary executes **one** payment (`settle:<id>:v<version>`), writes a decision receipt, and seals it into the audit chain.

### P2P state machine

```
PROCESSING ─┬─ DENY ─────────────► BLOCKED ──► receipt
            ├─ ALLOW ────────────► PAID ─────► payment + receipt
            └─ REQUIRE_APPROVAL ─► PENDING_APPROVAL
                                   ├─ APPROVED ► PAID
                                   ├─ REJECTED ► REJECTED
                                   └─ expired  ► EXPIRED/BLOCKED
```

### Invariants demonstrated

- Duplicate invoice → `DENY` before any write.
- Non-compliant supplier → `DENY`.
- Over-receipt → mismatch, never auto-settled.
- Approval reused after invoice change → invalidated, nothing written.
- Retried settlement → one payment (idempotency).

---

## 2. Order-to-Cash (O2C) — specified

O2C is a **separate bounded context** with its own state machine and invariants. It shares identity, documents, policy, approvals and audit — not the P2P workflow.

### Lifecycle

```
CUSTOMER ORDER → VALIDATION → CREDIT/FRAUD CHECK → PRICING & TAX
→ SALES ORDER APPROVAL → INVENTORY RESERVATION → PICKING & FULFILMENT
→ SHIPMENT → INVOICE → PAYMENT COLLECTION → BANK RECONCILIATION
                                   └─ unpaid/disputed → COLLECTIONS
```

### Invariants

1. An order cannot bypass credit controls.
2. A credit-limit increase requires a `CREDIT_MANAGER` approval bound to the payload hash.
3. Inventory cannot be over-reserved without an exception.
4. A shipment cannot exceed the reserved quantity.
5. An invoice cannot be issued twice for the same order version.
6. A payment cannot be recorded without a matching bank reconciliation reference.
7. Collections above threshold require a human gate.
8. Every transition emits an audit event; financial actions emit a receipt.

### Planned modules

```
domain/sales/                 customer order, credit check, pricing
domain/fulfillment/           reservation, picking, shipment
domain/accounts_receivable/   invoice, collection, reconciliation
apps/agent_worker/agents/o2c/ o2c-supervisor, credit, fulfillment, billing, collections
apps/workflow_worker/workflows/o2c_workflow.py
```

---

## 3. Failure recovery (both processes)

The durable journal ([06](06-agent-concepts.md)) provides the recovery semantics today; Temporal is the production backend.

```
crash mid-activity ──► resume ──► completed activities skipped ──► side effect runs once
duplicate approval signal ──► idempotency key ──► at most one payment
worker restart while waiting for approval ──► signal delivered ──► workflow resumes
```

See [10 — Testing](10-testing.md) for the recovery test strategy.

---

## 4. Diagrams

### 4.1 P2P lifecycle (flowchart)

```mermaid
flowchart TD
    R["Requisition"] --> B["Budget validation"]
    B --> S["Supplier sourcing"]
    S --> Q["Quote evaluation"]
    Q --> PD["PO draft"]
    PD --> PA{"Approval?"}
    PA -->|"approved"| PI["PO issuance"]
    PI --> GR["Goods receipt"]
    GR --> IM["Invoice matching"]
    IM -->|"MATCH"| PAY["Payment authorization"]
    IM -->|"MISMATCH"| EX["Exception management"]
    EX --> HA["Human approval"]
    HA --> PAY
    PAY --> ERP["ERP / payment adapter"]
    ERP --> REC["Reconciliation"]
```

### 4.2 O2C lifecycle (flowchart)

```mermaid
flowchart TD
    O["Customer order"] --> V["Validation"]
    V --> C["Credit / fraud check"]
    C -->|"fail"| DEC["Decline / hold"]
    C -->|"pass"| PT["Pricing & tax"]
    PT --> SA["Sales order approval"]
    SA --> IR["Inventory reservation"]
    IR --> PF["Picking & fulfilment"]
    PF --> SH["Shipment"]
    SH --> INV["Invoice"]
    INV --> COL["Payment collection"]
    COL --> BR["Bank reconciliation"]
    BR -->|"unpaid / disputed"| CAG["Collections agent"]
```

### 4.3 Recovery (sequence)

```mermaid
sequenceDiagram
    autonumber
    participant W as Worker
    participant J as Journal
    participant A as Activity
    W->>J: start b
    W->>A: b() raises
    Note over W: crash / restart
    W->>J: resume run
    J-->>W: completed set
    W->>A: run remaining once
    W->>J: complete
```