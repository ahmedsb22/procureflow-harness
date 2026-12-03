# 02 — Architecture

## 1. Position

ProcureFlow is a **governed automation platform** for enterprise financial operations, not a chatbot. The model is the least-trusted component. Autonomy is delegated only after deterministic validation, policy evaluation and — where required — human authorisation.

The reference slice implements the P2P exception path end to end:

```
Supplier invoice → evidence extraction → supplier verification → 3-way match
→ policy decision → [auto-settle | human gate | deny] → idempotent settlement
→ decision receipt → audit chain
```

O2C (credit checks, allocation, fulfilment, collections) is designed in the bounded-context model and sequenced in [11 — Deployment Roadmap](11-deployment-roadmap.md).

## 2. The five-plane separation

The architecture keeps five things separate that must never be confused. Each plane has one job and one source of truth.

```
┌────────────────────────────────────────────────────────────┐
│ 1. EXPERIENCE      Next.js App Router · server components   │
│ 2. API & CONTRACTS FastAPI · Zod / Pydantic                 │
│ 3. AGENT RUNTIME   LangGraph-style supervisor(s)            │  reasoning only
│ 4. DURABLE WORKFLOW durable journal (Temporal in prod)      │  business lifecycle
│ 5. DOMAIN CORE     DDD modules (framework-free)             │  money · policy · state
│ 6. GOVERNANCE      policy · approvals · audit chain         │  authorization + proof
│ 7. INTEGRATION     MCP gateway · ERP · A2A                  │  interoperability
│ 8. DATA            SQLite/Postgres · memory index · object  │  system of record
└────────────────────────────────────────────────────────────┘
```

| Plane | Responsibility | Source of truth |
| --- | --- | --- |
| Business transaction state | cases, POs, invoices, payments | PostgreSQL (SQLite in dev) |
| AI reasoning state | agent runs, steps, traces | agent run store |
| Authorization/approval state | approvals, policies | approval + policy records |
| Financial system state | payments, ledger | payment ledger |
| Engineering/operational telemetry | traces, metrics, receipts | audit chain + OTel |

## 3. Layers and dependency rules

```
Experience        Next.js App Router · server components · client interactions
API & contracts   Route handlers · Zod request schemas (TS) · Pydantic (Py)
Application       ingest · matching · pipeline · approvals · settlement · simulation · metrics
Domain            money · reconciliation · policy · approval binding · audit chain · model
Infrastructure    JSON/SQLite/Postgres adapter · seed fixtures
```

Enforced rules (checked by `dev-harness/cli.ts` and `import-linter`):

| Rule | Enforcement |
| --- | --- |
| Domain imports no framework/app/infrastructure code | harness scans `src/domain/*.ts` imports; violations are CRITICAL |
| Money arithmetic only in the domain engine | review check on `reconciliation.ts` |
| Payments only from the settlement boundary | single `settleInvoice` writer; agents never do |
| Approvals re-verified at execution | `approvalMatchesInvoice` inside `decideApproval` |
| Untrusted input validated first | Zod `safeParse` / Pydantic before domain state |
| Policy thresholds externalised | no numeric spend constants in `policy.ts` |

The domain core has no `Date.now()` dependency for correctness: timestamps are passed in, which makes the engine deterministic under replay.

## 4. Bounded contexts

| Context | Responsibilities | In this slice |
| --- | --- | --- |
| Identity & Tenancy | users, roles, tenant scope | seeded tenant + demo finance user; role resolution server-side |
| Document Intelligence | parse, extract, cite evidence | evidence references + confidence; sandbox contract |
| Supplier Management | KYB, sanctions, contracts, performance | supplier status, risk, contract expiry, on-time delivery |
| Procurement | requisitions, sourcing, POs, receipts | POs + goods receipts as match ground truth |
| Accounts Payable | invoice intake, 3-way match, settlement | complete |
| Approvals | policy gates, maker-checker, integrity | complete |
| Audit | append-only ledger, receipts, verification | complete |
| Order-to-Cash | orders, credit, allocation, fulfilment, AR | roadmap ([11](11-deployment-roadmap.md)) |
| Integration | ERP/MCP adapters, events | MCP gateway implemented; no live ERP |

## 5. Case state machine (P2P invoice)

```
PROCESSING
   ├─ policy DENY ─────────────► BLOCKED ──► decision receipt
   ├─ policy ALLOW ────────────► PAID ─────► payment + receipt
   └─ policy REQUIRE_APPROVAL ─► PENDING_APPROVAL
                                     │
                  ┌──────────────────┼──────────────────┐
               APPROVED           REJECTED         expired / stale
                  │                  │                  │
                PAID             REJECTED      BLOCKED / EXPIRED
                  │
            payment + receipt
```

Approval state machine: `PENDING → APPROVED | REJECTED | EXPIRED | INVALIDATED`.

## 6. Agent architecture

A single supervisor owns case progression. Specialists execute bounded stages; the model cannot skip validation, policy or the human gate. The sequence is fixed in `src/application/pipeline.ts` (TS) and `apps/agent_worker/pipeline.py` (Py); every stage is recorded.

| Stage | Agent | Tier | Output |
| --- | --- | --- | --- |
| 1 | Ingress & Triage | Reasoning | normalized case, source, confidence |
| 2 | Supplier & Compliance | Reasoning | KYB/contract evidence |
| 3 | Document Intelligence | Reasoning | field extraction with citations |
| 4 | 3-Way Match | Deterministic | `MatchResult`, blockers, exposure |
| 5 | Exception & Dispute | Reasoning | explanation + recommended resolution |
| 6 | Policy & Governance | Deterministic | structured policy decision |
| 7 | Supervisor | Reasoning | route: settle / request approval / block |

The reasoning boundary is `ReasoningProvider`. The shipped implementation is deterministic and offline; a production adapter (LiteLLM, PydanticAI) returns the same structured narratives and cannot gain access to settlement.

## 7. Data architecture

Current adapter: SQLite (or JSON) behind a `Database` contract, written atomically. Logical stores in production:

| Concern | Store |
| --- | --- |
| Business entities, approvals, payments | PostgreSQL (system of record) |
| Agent execution snapshots | agent run store |
| Workflow history | durable journal → Temporal |
| Semantic retrieval | pgvector with policy effective-date filters |
| Documents/evidence | S3-compatible object storage |
| Event delivery | transactional outbox → RabbitMQ |
| Cache/rate limits | Redis (never the ledger) |

See [03 — Domain Model](03-domain-model.md) and [04 — Financial Engine](04-financial-engine.md) for the details.

## 8. Observability

Every run records stages, tools, arguments, result summaries, durations, evidence refs, tokens and cost. Every case records policy checks and an append-only event trail. The UI exposes these directly. Production adds OpenTelemetry spans (case → workflow → stage → tool), Prometheus metrics and Langfuse traces.

## 9. Non-goals

- Rebuilding an ERP, an agent framework or a workflow engine.
- Letting an LLM approve, compute or release money.
- Claiming exactly-once delivery.
- Tens of unfinished agents instead of one trustworthy flow.

---

## 10. Visual reference

### 10.1 Component diagram

```mermaid
flowchart LR
    subgraph Experience
        UI["Next.js App Router<br/>server + client components"]
    end
    subgraph API
        REST["FastAPI REST<br/>/api/v1"]
        MCPG["MCP gateway<br/>/mcp/*"]
        A2AS["A2A peer<br/>/a2a/*"]
    end
    subgraph Application
        ING["ingestion"]
        PIPE["supervised pipeline"]
        APPR["approvals"]
        SETT["settlement"]
        SIM["policy simulation"]
    end
    subgraph Domain
        MONEY["money"]
        MATCH["3-way match"]
        POLICY["policy"]
        BIND["approval binding"]
        AUDIT["audit chain"]
    end
    subgraph Platform
        REPO["repositories"]
        MEM["memory"]
        DUR["durable journal"]
        SBX["sandbox"]
    end
    UI --> REST
    REST --> Application
    MCPG --> Application
    A2AS --> Application
    Application --> Domain
    Application --> Platform
    Domain --> REPO
```

### 10.2 Sequence — invoice to settlement

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant API as FastAPI
    participant P as Pipeline
    participant M as Match engine
    participant POL as Policy
    participant H as Human
    participant S as Settlement
    participant A as Audit chain
    C->>API: POST /api/v1/invoices
    API->>P: run pipeline
    P->>M: three_way_match
    M-->>P: MatchResult (variance)
    P->>POL: evaluate
    POL-->>P: REQUIRE_APPROVAL
    P->>A: approval.requested
    P-->>C: 201 PENDING_APPROVAL
    C->>API: POST /approvals/{id}/decide
    API->>H: verify role + payload hash
    H-->>API: APPROVED
    API->>S: settle (idempotent)
    S->>A: decision.receipt
    S-->>C: PAID + paymentReference
```

### 10.3 State — invoice case

```mermaid
stateDiagram-v2
    [*] --> PROCESSING
    PROCESSING --> PAID: ALLOW
    PROCESSING --> BLOCKED: DENY
    PROCESSING --> PENDING_APPROVAL: REQUIRE_APPROVAL
    PENDING_APPROVAL --> PAID: APPROVED
    PENDING_APPROVAL --> REJECTED: REJECTED
    PENDING_APPROVAL --> EXPIRED: TTL exceeded
    PENDING_APPROVAL --> BLOCKED: payload changed
    PAID --> [*]
    BLOCKED --> [*]
    REJECTED --> [*]
    EXPIRED --> [*]
```

### 10.4 Deployment (production target)

```mermaid
flowchart TB
    CDN["Web / CDN"] --> LB["Load balancer / WAF"]
    LB --> FE["Next.js frontend"]
    LB --> API["FastAPI API"]
    API --> PG[("PostgreSQL + pgvector")]
    API --> RD["Redis"]
    API --> MQ["RabbitMQ"]
    API --> OPA["OPA sidecar"]
    API --> TMP["Temporal"]
    TMP --> WK["Workflow worker"]
    WK --> AGW["Agent worker"]
    AGW --> MCPG["MCP gateway"]
    MCPG --> ERP["ERPNext"]
    API --> OTEL["OpenTelemetry Collector"]
    OTEL --> GRAF["Prometheus + Grafana"]
    OTEL --> LF["Langfuse"]
```