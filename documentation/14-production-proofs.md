# 14 — Production Proofs

This page proves the "unbeatable" capabilities are **real and runnable**, not slides. Each proof runs offline with the deterministic default; the same code paths run against live backends when configured.

> Honest boundary: a full distributed deployment (Temporal + PostgreSQL + OPA + Keycloak + live LLM + real ERPNext) needs Docker and credentials. What is proven here is that every adapter and code path is implemented and tested; `scripts/doctor.py` reports which external backends are actually reachable.

---

## 1. O2C vertical slice (implemented)

The second business process now exists as a real domain with its own state machine and invariants.

```
domain/sales/                 customer order, credit check, pricing
domain/fulfillment/           inventory reservation (no over-reservation)
domain/accounts_receivable/   invoice (once per order version), payment (bank ref)
domain/o2c/application/       run_order orchestration
```

**Run the proof:**

```bash
pytest tests/unit/test_o2c.py -q
```

**Proven:**

- successful order → credit → reserve → fulfil → invoice → paid;
- credit limit exceeded → `CREDIT_HOLD`, no invoice;
- over-reservation → `INSUFFICIENT_INVENTORY`;
- high-value order requires a `CREDIT_MANAGER` approver (maker-checker);
- payment requires a bank reconciliation reference;
- invoicing and payment are idempotent (never twice).

```mermaid
flowchart LR
    O["Order"] --> C{"Credit ok?"}
    C -->|"no"| H["CREDIT_HOLD"]
    C -->|"yes"| R["Reserve stock"]
    R --> F["Fulfil"]
    F --> I["Invoice (once)"]
    I --> P["Payment (bank ref)"]
```

---

## 2. ERPNext integration (real adapter + proof)

`pf_platform/integrations/erpnext/client.py` is a real Frappe/ERPNext REST client with an **injectable transport**, so the exact production code path is exercised offline against a fake.

**Run the proof:**

```bash
pytest tests/unit/test_erpnext.py -q
```

**Proven:** `get_purchase_order`, `get_goods_receipt` (filtered by PO), `create_purchase_order_draft` (non-binding), unknown-PO error.

**Point at a real ERPNext:**

```bash
set ERPNEXT_URL=https://erp.example.com
set ERPNEXT_API_KEY=...
set ERPNEXT_API_SECRET=...
python scripts/doctor.py
```

```mermaid
sequenceDiagram
    participant PF as ProcureFlow
    participant C as ERPNextClient
    participant E as ERPNext
    PF->>C: get_purchase_order(PO-1)
    C->>E: GET /api/resource/Purchase Order/PO-1
    E-->>C: doc
    C-->>PF: dict
```

---

## 3. Live LLM (provider boundary + proof)

The reasoning provider is a boundary. The live adapter is `LiteLLMReasoningProvider`; the deterministic provider is the offline default.

**Run the proof (offline):**

```bash
python scripts/llm_proof.py
# -> [offline] deterministic: ...
```

**Run against a live model:**

```bash
set PROCUREFLOW_LLM_MODEL=gpt-4o-mini
set OPENAI_API_KEY=...
python scripts/llm_proof.py
# -> [live] litellm:gpt-4o-mini: ...
```

**Boundary test:**

```bash
pytest tests/unit/test_live_llm.py -q
```

Proven: deterministic provider works offline; the live provider is lazy (no import until called) and fails cleanly without credentials — it never silently fakes an answer.

---

## 4. Production backends (actually running)

Start the full local backend set:

```bash
docker compose up -d
python scripts/doctor.py
```

`docker-compose.yml` provisions: **PostgreSQL**, **Redis**, **RabbitMQ**, **Temporal**, **OPA**, **Keycloak**.

`scripts/doctor.py` probes each and prints UP/down plus the active configuration (`DATABASE_URL`, `PROCUREFLOW_LLM_MODEL`, `ERPNEXT_URL`, `OPA_URL`, `TEMPORAL_HOST`).

```mermaid
flowchart LR
    APP["ProcureFlow"] --> PG["PostgreSQL"]
    APP --> RD["Redis"]
    APP --> MQ["RabbitMQ"]
    APP --> TMP["Temporal"]
    APP --> OPA["OPA"]
    APP --> KC["Keycloak"]
    APP --> LLM["Live LLM (LiteLLM)"]
    APP --> ERP["ERPNext"]
```

---

## 5. One-command verification

```bash
pytest                 # 67 tests: domain, API, MCP, planning, durable, memory, sandbox, a2a, o2c, erpnext, live-llm
npm run harness        # Plan → Build → Test → Review → Release (READY)
python scripts/doctor.py
```

All green = the proofs hold and the offline build is fully functional. The remaining step to "production running" is supplying credentials/Docker for the external backends, which `doctor.py` makes explicit.