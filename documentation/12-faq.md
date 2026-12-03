# 12 — FAQ & Troubleshooting

## General

**Q: Is this a chatbot?**
No. It is a governed automation platform. The model is the least-trusted component; deterministic engines calculate, policy authorises, humans approve, and an audit chain proves what happened.

**Q: Does it really run without API keys or Docker?**
Yes. The reference build uses an offline deterministic reasoning provider and SQLite/JSON storage. `npm install && npm run dev` is enough for the UI; `uvicorn apps.api.main:app` for the API.

**Q: What is implemented vs planned?**
Implemented: P2P invoice lifecycle, deterministic 3-way match, versioned policy, payload-bound approvals, idempotent settlement, hash-chained audit, MCP gateway, and offline implementations of planning, durable execution, memory, sandbox and A2A. Planned: O2C, Temporal, PostgreSQL/RLS, OPA, Keycloak, live LLM. See [11](11-deployment-roadmap.md).

---

## Setup

**Q: `no such table: tenants` when starting the API.**
The lifespan creates and seeds tables on startup. If you see this, start the app once, or run `pytest` (it provisions a temp DB). Ensure `DATABASE_URL` points to a writable path.

**Q: Port already in use.**
Change the port: `uvicorn apps.api.main:app --port 8001`.

**Q: Windows PowerShell line continuation.**
Use backticks `` ` `` or put the command on one line. Use `& ".venv\Scripts\python.exe"` to call the venv interpreter.

**Q: Which Python/Node versions?**
Python 3.12+, Node 20+ (tested on 22).

---

## Behaviour

**Q: Why is the flagship invoice not paid automatically?**
It has an 11.11% price variance and a quantity variance, so policy returns `REQUIRE_APPROVAL`. A `FINANCE_MANAGER` must approve in the Approval center.

**Q: I approved, but the status is still not PAID.**
Check the invoice version: if the invoice changed after approval, the approval is invalidated (`APPROVAL_BINDING_INVALIDATED`) and a new approval is required.

**Q: Can I pay the same invoice twice?**
No. Settlement is idempotent on `settle:<invoiceId>:v<version>`; a retry returns the existing payment and writes nothing new.

**Q: How do I create a real variance?**
Use the invoice intake dialog and edit line quantities/prices away from the PO/receipt, or POST to `/api/v1/invoices` with different `unit_price_minor`.

**Q: Is the audit chain trustworthy?**
`POST /api/v1/audit/verify` recomputes `sha256(seq | prevHash | tenant | type | canonical(payload))` and reports the first broken sequence. Production anchors the head to WORM storage (roadmap).

---

## MCP

**Q: `TENANT_MISMATCH` from an MCP call.**
Every tool requires `tenant_id` equal to the active tenant (`tnt_northwind`). Fix the argument.

**Q: `INVALID_ARGUMENTS` from an MCP call.**
Schemas are strict (`extra="forbid"`). Remove unknown fields.

**Q: Did my draft PO get created twice?**
No. `create_purchase_order_draft` is idempotent on `idempotency_key`; a repeat returns the original with `"idempotentReplay": true`.

---

## Testing

**Q: How do I run everything?**
`npm run typecheck && npm run test && npm run harness && pytest`.

**Q: A test fails after my change.**
Run the harness for a structured report in `.artifacts/<changeId>/`. Fix the failing gate; do not waive financial/security checks.

---

## Extending

**Q: How do I add a new MCP tool?**
1. Add a strict schema in `apps/mcp_gateway/schemas.py`.
2. Add a handler in `apps/mcp_gateway/tools/`.
3. Register it in `apps/mcp_gateway/registry.py` with scopes and `write`.
4. Add a test in `tests/unit/test_mcp_gateway.py`.

**Q: How do I swap in a live LLM?**
Pass `LiteLLMReasoningProvider(model)` at the composition root instead of the deterministic provider. No orchestration change is required.

**Q: How do I move to PostgreSQL?**
Set `DATABASE_URL` to a Postgres DSN and install the `postgres` extra. The `Database`/repository contract is unchanged; add RLS and composite keys per [11](11-deployment-roadmap.md).

---

## Where to look next

- Short overview: [root README](../README.md)
- Full plan: [`docs/COMPLETION_PLAN.md`](../docs/COMPLETION_PLAN.md)
- Architecture: [02](02-architecture.md)
- API: [07](07-api-reference.md)