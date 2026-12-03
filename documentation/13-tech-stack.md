# 13 — Technology Stack

Everything used to build ProcureFlow-Harness, grouped by layer, with why it was chosen. Items marked **(prod)** are the deployment targets; the reference build runs without them.

---

## 1. Stack map

```mermaid
flowchart TB
    subgraph Client["Client / Experience"]
        NEXT["Next.js 15 · React 19"]
        TS["TypeScript 5.7"]
        TW["Tailwind CSS 3.4"]
        LUC["lucide-react icons"]
        ZOD["Zod 3 (API contracts)"]
    end
    subgraph Service["Service / API"]
        PY["Python 3.12"]
        FAPI["FastAPI"]
        PYD["Pydantic v2 + pydantic-settings"]
        SQLA["SQLAlchemy 2"]
        ALE["Alembic (prod)"]
    end
    subgraph Agents["Agent Runtime"]
        SUP["Supervisor + specialists (LangGraph-style)"]
        PROV["ReasoningProvider (deterministic | LiteLLM)"]
        MCP["MCP gateway"]
        A2A["A2A envelope + peer"]
        DUR["Durable journal (Temporal prod)"]
        MEM["Hierarchical memory (pgvector prod)"]
        SBX["Process sandbox (gVisor prod)"]
    end
    subgraph Data["Data & Messaging"]
        DB[("SQLite dev | PostgreSQL prod")]
        VEC[("pgvector prod")]
        REDIS["Redis (prod)"]
        MQ["RabbitMQ (prod)"]
        OBJ["S3/MinIO (prod)"]
    end
    subgraph Gov["Governance & Ops"]
        OPA["OPA / Rego (prod)"]
        K8S["Keycloak OIDC (prod)"]
        OTEL["OpenTelemetry"]
        PROM["Prometheus + Grafana (prod)"]
        LF["Langfuse (prod)"]
    end
    Client --> Service --> Agents
    Service --> Data
    Agents --> Data
    Service --> Gov
    Agents --> Gov
```

---

## 2. Languages & runtimes

| Component | Version | Purpose |
| --- | --- | --- |
| Python | 3.12+ | domain, API, agents, MCP, concepts |
| TypeScript | 5.7 | frontend + mirrored domain |
| Node.js | 20+ (22 tested) | Next.js, Vitest, tsx, harness |

## 3. Backend

| Library | Version | Purpose |
| --- | --- | --- |
| FastAPI | 0.115 | REST API, MCP gateway, A2A peer |
| Pydantic | 2.10 | strict domain/DTO validation (`extra=forbid`) |
| pydantic-settings | 2.7 | env-driven config |
| SQLAlchemy | 2.0 | ORM + repositories |
| Alembic | 1.14 | migrations **(prod)** |
| Uvicorn | 0.34 | ASGI server |
| psycopg | 3.2 | PostgreSQL driver **(prod)** |
| temporalio | 1.9 | durable workflows **(prod)** |
| httpx | 0.28 | A2A client / tests |

## 4. Frontend

| Library | Version | Purpose |
| --- | --- | --- |
| Next.js | 15.5 | App Router, server components, route handlers |
| React / React DOM | 19 | UI |
| TypeScript | 5.7 | types |
| Tailwind CSS | 3.4 | styling |
| Zod | 3.24 | request/response contracts |
| lucide-react | 0.469 | icons |
| clsx | 2.1 | class composition |

## 5. Agent concepts (implemented)

| Module | Default | Production target |
| --- | --- | --- |
| `pf_platform/planning` | deterministic ReAct loop | LiteLLM |
| `pf_platform/durable` | journal + resume/fork/replay | Temporal |
| `pf_platform/memory` | in-memory cosine + hashing embeddings | pgvector |
| `pf_platform/sandbox` | `python -I` subprocess + rlimits | gVisor / MicroVM |
| `pf_platform/a2a` | FastAPI peer + strict envelope | external agents |
| `apps/mcp_gateway` | 5 scoped tools | ERPNext / CRM MCP |

## 6. Data & messaging

| Store | Role | When |
| --- | --- | --- |
| SQLite | zero-setup system of record | dev (default) |
| PostgreSQL | system of record + RLS | prod |
| pgvector | semantic retrieval | prod |
| Redis | cache / rate limits (never the ledger) | prod |
| RabbitMQ | async events (outbox) | prod |
| S3 / MinIO | documents & evidence | prod |

## 7. Governance & observability

| Tool | Role | When |
| --- | --- | --- |
| OPA / Rego | external policy decision | prod |
| Keycloak / OIDC | identity | prod |
| OpenTelemetry | traces/metrics/logs | prod |
| Prometheus + Grafana | metrics + dashboards | prod |
| Langfuse | LLM traces + evals | prod |

## 8. Testing & quality

| Tool | Role |
| --- | --- |
| Vitest | TypeScript unit/domain tests |
| pytest | Python unit/integration tests |
| Hypothesis | property-based tests (roadmap) |
| Testcontainers | integration (roadmap) |
| Promptfoo / DeepEval | agent evals (roadmap) |
| Semgrep / Gitleaks / Bandit | security (roadmap) |
| Ruff | Python lint/format |
| tsc | strict type check |

## 9. Delivery & infrastructure

| Tool | Role |
| --- | --- |
| Docker / Docker Compose | local + prod packaging |
| GitHub Actions | CI/CD |
| dev-harness (tsx) | Plan → Release gate |
| hatchling | Python build backend |

---

## 10. What makes the stack coherent

- **One domain, two runtimes.** Python and TypeScript implement the same deterministic rules; the harness enforces parity.
- **Determinism first.** Integer money, offline provider, seeded fixtures — reproducible everywhere.
- **Localised swaps.** Every production dependency (Temporal, pgvector, OPA, LiteLLM) sits behind an interface, so adoption is incremental and low-risk.
- **Zero-setup default.** The reference build needs only Node + Python; no keys, DB server or Docker.