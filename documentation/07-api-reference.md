# 07 — API Reference

Three surfaces, one domain core:

- **REST API** (FastAPI) — `apps/api`, interactive docs at `/docs`.
- **MCP gateway** (FastAPI) — `apps/mcp_gateway`.
- **A2A peer** (FastAPI) — `pf_platform/a2a/server.py`.

All endpoints are JSON. Errors use `{"error": <message>, "code": <STABLE_CODE>}` with an appropriate HTTP status.

---

## 1. REST API

Base URL (dev): `http://localhost:8000`. Business routes are prefixed `/api/v1`.

### System

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | liveness (`status`, `service`, `environment`, `database`) |
| `GET` | `/` | service metadata + stack |
| `GET` | `/openapi.json` | OpenAPI schema |
| `GET` | `/docs` | Swagger UI |

### Admin / workspace

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/workspace` | full tenant snapshot (camelCase, `schemaVersion`) |
| `POST` | `/api/v1/demo/reset` | reseed demo data |

### Cases & procurement

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/cases` | case queue + KPIs |
| `GET` | `/api/v1/procurement` | suppliers, POs, goods receipts |
| `GET` | `/api/v1/orders` | purchase orders |
| `GET` | `/api/v1/orders/{order_id}` | one PO + its receipts |

### Invoices

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/invoices` | list invoices |
| `GET` | `/api/v1/invoices/{invoice_id}` | one invoice (with match/policy) |
| `POST` | `/api/v1/invoices` | ingest + run pipeline → `201` |

**Ingest body:**

```json
{
  "supplier_id": "sup_helix",
  "po_id": "po_0142",
  "number": "INV-2026-8852",
  "tax_rate_pct": 19,
  "source": "EMAIL",
  "lines": [
    { "po_line_id": "pol_220", "quantity": 200, "unit_price_minor": 5000 },
    { "po_line_id": "pol_sk",  "quantity": 250, "unit_price_minor": 1000 }
  ]
}
```

**Response (`201`):**

```json
{
  "invoiceId": "inv_…",
  "invoiceNumber": "INV-2026-8852",
  "status": "PENDING_APPROVAL",
  "matchStatus": "PRICE_AND_QUANTITY_VARIANCE",
  "policyOutcome": "REQUIRE_APPROVAL",
  "runStatus": "ESCALATED",
  "approvalId": "apr_…"
}
```

### Approvals

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/approvals` | pending/decided approvals + invoice |
| `POST` | `/api/v1/approvals/{approval_id}/decide` | maker-checker decision |

**Decide body:** `{ "decision": "APPROVED" | "REJECTED", "comment": "…" }`

**Response:** `{ approvalId, approvalStatus, invoiceStatus, paymentId, paymentReference }`.
Replaying a decision on a non-pending approval returns `409 APPROVAL_NOT_PENDING`.

### Agents

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/agents` | runs + capability registry |
| `GET` | `/api/v1/agents/{run_id}` | one run with full step trace |

### Audit

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/audit` | event ledger |
| `GET` | `/api/v1/audit/events/{event_id}` | one event |
| `POST` | `/api/v1/audit/verify` | recompute chain → `{ valid, checked, brokenAtSeq, headHash, totalEvents, verifiedAt }` |

### Policies

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/policies` | version history + `activeVersion` |
| `POST` | `/api/v1/policies/simulate` | read-only decision for an invoice at a given amount |

**Simulate body:** `{ "invoice_id": "inv_…", "amount_minor": 30000000 }` → `{ invoiceId, amountMinor, match, decision, readOnly: true }`.

---

## 2. MCP gateway

Base URL (dev): `http://localhost:8787`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/mcp/health` | liveness + tool count |
| `GET` | `/mcp/tools` | capability discovery (name, scopes, JSON Schema) |
| `POST` | `/mcp/call` | invoke a tool |

**Call body:** `{ "tool": "<name>", "arguments": { … } }`

Every `arguments` object **must** include `tenant_id` matching the active tenant, or the call is rejected `403 TENANT_MISMATCH`. Unknown fields are rejected `422 INVALID_ARGUMENTS`.

**Example:**

```json
POST /mcp/call
{ "tool": "get_supplier_profile",
  "arguments": { "tenant_id": "tnt_northwind", "supplier_id": "sup_helix" } }
```

**Write example (idempotent):**

```json
{ "tool": "create_purchase_order_draft",
  "arguments": {
    "tenant_id": "tnt_northwind",
    "supplier_id": "sup_helix",
    "currency": "EUR",
    "idempotency_key": "mcp-draft-001",
    "lines": [{ "sku": "HX-220", "description": "Housing", "quantity": 10, "unit_price_minor": 4500 }]
  } }
```

Repeating the same `idempotency_key` returns the original draft with `"idempotentReplay": true` and writes nothing new.

---

## 3. A2A peer

Base URL (dev): `http://localhost:8790` (`uvicorn pf_platform.a2a.server:app --port 8790`).

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/.well-known/agent.json` | capability card |
| `POST` | `/a2a/message` | task envelope → result envelope |

**Task body:**

```json
{
  "message_id": "m1",
  "correlation_id": "c1",
  "tenant_id": "t1",
  "sender": "procureflow",
  "recipient": "supplier-agent",
  "type": "task",
  "idempotency_key": "k1",
  "payload": { "task": "request_quote",
               "items": [{ "sku": "HX-220", "quantity": 2, "unit_price_minor": 4500 }] },
  "created_at": "2026-01-01T00:00:00Z"
}
```

Returns a `type="result"` envelope. Idempotent on `idempotency_key`; unknown recipient or fields → `422`.

---

## 4. Stable error codes

| Code | HTTP | Meaning |
| --- | --- | --- |
| `UNKNOWN_PO_LINE` | 422 | invoice references a PO line that does not exist |
| `PO_NOT_FOUND` | 404 | purchase order not found |
| `SUPPLIER_NOT_FOUND` | 404 | supplier not found |
| `INVOICE_NOT_FOUND` | 404 | invoice not found |
| `APPROVAL_NOT_PENDING` | 409 | approval already decided / not pending |
| `CURRENCY_NOT_ALLOWED` | 409 | currency not permitted by policy |
| `TENANT_MISMATCH` | 403 | tool tenant scope mismatch |
| `INSUFFICIENT_ROLE` | 403 | role required for a write tool |
| `INVALID_ARGUMENTS` | 422 | schema validation failed |
| `TOOL_NOT_FOUND` | 404 | unknown MCP tool |
| `APPROVAL_BINDING_INVALIDATED` | 409 | transaction changed after approval |

---

## 5. End-to-end call sequence

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant API as REST API
    participant MCP as MCP gateway
    participant A2A as A2A peer
    C->>API: POST /api/v1/invoices
    API-->>C: 201 PENDING_APPROVAL (approvalId)
    C->>API: POST /api/v1/approvals/{id}/decide
    API-->>C: PAID + paymentReference
    C->>MCP: POST /mcp/call (get_purchase_order)
    MCP-->>C: {tool, result}
    C->>A2A: POST /a2a/message (request_quote)
    A2A-->>C: result envelope
```