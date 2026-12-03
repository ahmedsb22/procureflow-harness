# 01 — Getting Started

ProcureFlow runs with **zero external services**: no API keys, no database server, no Docker. The reference build uses a deterministic offline reasoning provider and a local SQLite/JSON system-of-record so every demo is reproducible.

---

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 20+ (tested on 22) | Next.js frontend + Vitest |
| Python | 3.12+ | FastAPI service + pytest |
| Git | any | clone |

Optional: Docker (for PostgreSQL/RabbitMQ/OPA later — see [11](11-deployment-roadmap.md)).

---

## Quick start (frontend)

```bash
npm install
npm run dev          # http://localhost:3000
```

Open **Invoice workspace → INV-2026-8852**, then **Approval center**.

---

## Quick start (backend API)

```bash
python -m venv .venv
# Windows:  .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"

uvicorn apps.api.main:app --reload --port 8000
# → http://localhost:8000/docs   (OpenAPI)
```

The API seeds the demo tenant automatically on first start.

---

## Run the MCP gateway

```bash
uvicorn apps.mcp_gateway.server:app --port 8787
# → http://localhost:8787/mcp/tools
```

---

## Verify everything

```bash
npm run typecheck   # strict TypeScript
npm run test        # deterministic Vitest domain/governance suite
npm run harness     # Plan → Build → Test → Review → Release
pytest              # Python domain + API + MCP + agent-concept suites
```

All four must pass. The harness release gate must read `READY`.

---

## Your first end-to-end flow

```mermaid
flowchart LR
    A["1. Dashboard /"] --> B["2. Invoices /invoices"]
    B --> C["3. Workspace /invoices/INV-2026-8852"]
    C --> D["4. Approval center /approvals"]
    D --> E["5. Audit /audit (verify chain)"]
```

1. **Dashboard (`/`)** — see KPIs, spend trend, guardrails, live case queue.
2. **Invoices (`/invoices`)** — open the flagship `INV-2026-8852` (price + quantity variance).
3. **Invoice workspace (`/invoices/[id]`)** — inspect the match table, recommendation, trace, policy checks, approval binding and audit trail.
4. **Approval center (`/approvals`)** — approve as the finance manager (role resolved server-side).
5. **Audit (`/audit`)** — verify the hash chain; the settlement receipt is sealed.

Try the integrity demo: modify the invoice after approval and the approval is invalidated (`APPROVAL_BINDING_INVALIDATED`) — nothing is written.

---

## Default demo credentials & scope

- **Tenant:** `northwind` (Northwind Industrial), base currency EUR.
- **Demo user:** Margaux Laurent — roles `FINANCE_MANAGER`, `PROCUREMENT_ADMIN`.
- **Auth:** disabled by default. Set `PROCUREFLOW_REQUIRE_AUTH=true` and `PROCUREFLOW_API_TOKEN=...` to require a bearer token.

---

## Configuration

All settings are environment variables (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./.data/procureflow.db` | SQLAlchemy URL (swap for PostgreSQL) |
| `PROCUREFLOW_ENV` | `development` | environment label |
| `PROCUREFLOW_REQUIRE_AUTH` | `false` | require service token |
| `PROCUREFLOW_API_TOKEN` | `change-me-in-production` | service token |
| `PROCUREFLOW_CORS_ORIGINS` | `http://localhost:3000,http://localhost:3001` | allowed origins |
| `OPA_URL` | *(empty)* | OPA sidecar (Phase 6) |
| `TEMPORAL_HOST` | `localhost:7233` | Temporal (Phase 3) |

---

## Troubleshooting

- **Port already in use** → change `--port`.
- **`no such table: tenants`** → start the app once (lifespan creates + seeds), or run `pytest` which provisions a temp DB.
- **Windows PowerShell** → use backticks for line continuation, or one-line commands.

More in [12 — FAQ](12-faq.md).