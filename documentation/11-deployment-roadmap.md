# 11 — Deployment Roadmap

The reference build is intentionally zero-setup (SQLite/JSON, offline provider, single tenant). This page is the path to a production deployment. Each phase has a **Definition of Done (DoD)**; a phase is complete only when its DoD is demonstrably met.

> The full, authoritative plan lives in [`docs/COMPLETION_PLAN.md`](../docs/COMPLETION_PLAN.md). This is the deployment-focused summary.

---

## Phase 0 — Foundation hardening *(P0)*

- CI runs `ruff`, `pytest`, `tsc`, `vitest`, `npm run harness` on every PR.
- `import-linter` contract for Python dependency rules.
- `docker-compose.yml` for Postgres/Redis/RabbitMQ/OPA/Keycloak.
- **DoD:** clean clone → `docker compose up` → all checks green in CI.

## Phase 1 — PostgreSQL system of record *(P0)*

- Replace SQLite default with PostgreSQL; keep the `Database` contract.
- Composite tenant-aware foreign keys; **row-level security**.
- Alembic migration + migration test; backup/restore test.
- Swap the in-memory memory index for `PgVectorStore`.
- **DoD:** multi-tenant isolation test proves zero cross-tenant reads; migration up/down clean; SQLite adapter remains for dev.

## Phase 2 — Event-driven integration *(P0)*

- Transactional **outbox** written in the same transaction as the business row.
- Outbox worker → RabbitMQ; idempotent consumers with deduplication.
- **DoD:** kill the broker mid-publish → no lost/duplicated financial effect on replay (at-least-once + idempotency).

## Phase 3 — Durable workflows (Temporal) *(P0)*

- Move approval waiting and ERP writes into Temporal activities behind the `pf_platform/durable` interface.
- Signals for approvals; timers for expiry; saga compensation for ERP.
- **DoD:** worker crash + restart resumes the case; duplicate approval signal → exactly one payment; replay deterministic.

## Phase 4 — O2C vertical slice *(P1)*

- Implement the O2C modules ([08](08-workflows.md)) end to end for one customer/product.
- O2C supervisor + specialists; credit policy; reservation; shipment; invoice; collection; reconciliation.
- O2C UI routes + KPIs (DSO, fulfilment time, collection rate).
- **DoD:** order → credit → fulfil → invoice → reconcile with failure recovery; credit-limit increase blocked without `CREDIT_MANAGER` approval.

## Phase 5 — Live reasoning + evaluations *(P1)*

- Enable `LiteLLMReasoningProvider` (no orchestration change).
- Golden-set trajectory evals (Promptfoo/DeepEval); prompt-injection suite.
- **DoD:** ≥99% tool-call compliance on the controlled suite; injection neutralised; model swap requires no domain change.

## Phase 6 — OPA + Keycloak + observability *(P1)*

- Deploy OPA sidecar; keep the in-process evaluator as the test oracle (no drift).
- Keycloak/OIDC replaces demo principal resolution.
- OpenTelemetry spans (case → workflow → stage → tool), Prometheus, Langfuse.
- **DoD:** OPA and in-process decisions identical; traces reconstruct a case; unauthenticated calls rejected when `REQUIRE_AUTH=true`.

## Phase 7 — ERPNext + A2A + advanced *(P2)*

- ERPNext MCP server (PO/GRN/invoice read, draft PO write) behind narrow tools.
- A2A with a real external supplier agent.
- Policy digital twin, decision replay, capability registry, model routing.
- **DoD:** platform operates on a real ERPNext instance with synthetic data.

## Phase 8 — Harness parity + release *(P1, ongoing)*

- Extend the harness to run Python gates and require human sign-off for HIGH-risk changes.
- Signed, reproducible release artifact; runbooks.
- **DoD:** `procureflow release` refuses to certify when any gate is red.

---

## Production technology stack

| Area | Choice |
| --- | --- |
| Backend | Python 3.12 / FastAPI |
| Agent runtime | LangGraph-style supervisor |
| Durable workflows | Temporal |
| LLM abstraction | LiteLLM |
| Database | PostgreSQL + pgvector |
| Cache | Redis |
| Messaging | RabbitMQ (Kafka later) |
| Policy | OPA |
| Auth | Keycloak / OIDC |
| Interop | MCP / A2A |
| Docs | Docling |
| Observability | OpenTelemetry + Prometheus + Grafana + Langfuse |
| Frontend | Next.js + TypeScript + Tailwind |
| CI/CD | GitHub Actions + Docker |

## Definition of Done (project-level)

- [ ] P2P and O2C both run end to end with failure recovery.
- [ ] PostgreSQL (RLS) is the system of record; zero cross-tenant violations.
- [ ] Temporal resumes crashed workflows and pays at most once.
- [ ] OPA and in-process policy agree; Keycloak gates access.
- [ ] Live reasoning provider passes the golden set and injection suite.
- [ ] OpenTelemetry traces reconstruct any case; audit chain verifies.
- [ ] `npm run verify`, `pytest`, and the harness release gate are green in CI.
- [ ] A signed, reproducible release artifact exists with runbooks.

---

## Diagrams

### Roadmap (Gantt)

```mermaid
gantt
    title ProcureFlow production roadmap
    dateFormat  YYYY-MM-DD
    axisFormat  %b
    section P0
    Foundation hardening     :a1, 2026-01-01, 7d
    PostgreSQL + RLS         :a2, after a1, 14d
    Event-driven outbox      :a3, after a2, 7d
    Temporal durable         :a4, after a3, 14d
    section P1
    O2C vertical slice       :b1, after a4, 28d
    Live reasoning + evals   :b2, after b1, 14d
    OPA + Keycloak + OTel    :b3, after b2, 14d
    Harness parity + release :b4, after b3, 14d
    section P2
    ERPNext + A2A + advanced :c1, after b4, 30d
```

### Production deployment topology

```mermaid
flowchart TB
    U["Clients"] --> WAF["WAF / API gateway"]
    WAF --> FE["Next.js frontend (Vercel/container)"]
    WAF --> API["FastAPI API (N replicas)"]
    API --> PG[("PostgreSQL + pgvector")]
    API --> RDS["Redis"]
    API --> MQ["RabbitMQ"]
    API --> OPA["OPA sidecar"]
    API --> TMP["Temporal cluster"]
    TMP --> WW["Workflow workers"]
    WW --> AW["Agent workers"]
    AW --> MG["MCP gateway"]
    MG --> ERP["ERPNext"]
    API --> COL["OTel Collector"]
    COL --> PROM["Prometheus"]
    COL --> LAM["Langfuse"]
    PROM --> GRAF["Grafana"]
```