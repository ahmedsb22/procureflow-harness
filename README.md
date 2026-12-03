# ProcureFlow‑Harness

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Node](https://img.shields.io/badge/Node-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Tests](https://img.shields.io/badge/tests-67%20passing-brightgreen)](#verification)
[![Harness](https://img.shields.io/badge/release%20gate-READY-2ea44f)](#engineering-harness)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**Governed, auditable agent harness for enterprise Procure‑to‑Pay (P2P) and Order‑to‑Cash (O2C).**

ProcureFlow is **not** another “chat with your invoices” demo. It is a working reference for the hard part of enterprise agents: letting probabilistic reasoning investigate a case while **deterministic engines calculate, versioned policy authorises, humans approve, and an append‑only audit chain proves what happened**.

> The model is the least‑trusted component in the system.

---

## Why enterprises adopt it

- **Financial correctness by construction** — integer minor‑unit money, deterministic three‑way match, idempotent settlement. No LLM arithmetic, ever.
- **Trust by design** — payload‑bound maker‑checker approvals, OPA‑style policy, hash‑chained audit receipts, tenant isolation.
- **A harness, not a prompt** — durable execution, hierarchical memory, sandboxing, MCP/A2A interoperability and a self‑verifying `Plan → Build → Test → Review → Release` pipeline.

---

## Architecture

```mermaid
flowchart TD
    U["Enterprise clients<br/>Web · Email · EDI · REST · ERP"] --> GW["API gateway · WAF · IAM"]
    GW --> ING["Ingress & contract normalization"]
    ING --> APP["Application layer<br/>ingest · pipeline · approvals · settlement"]
    APP --> DOM["Domain core (framework-free)<br/>money · 3-way match · policy · approval · audit"]
    APP --> AG["Agent runtime<br/>supervisor + specialists"]
    AG --> MCP["MCP gateway · A2A"]
    DOM --> DATA[("System of record<br/>SQLite / PostgreSQL")]
    APP --> AUD["Audit chain + decision receipts"]
    MCP --> ERP["ERPNext · CRM · Banking"]
    DOM --> POL["Policy engine (OPA mirror)"]
```

### The flagship flow (invoice → governed settlement)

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

Five planes stay strictly separated: **business state · reasoning state · authorization state · financial state · telemetry**.

---

## The flagship scenario

Seed data reproduces the case that matters in accounts payable:

| PO‑2026‑0142 | Ordered | Received | Invoiced |
| --- | ---: | ---: | ---: |
| HX‑220 aluminium housing @ €45.00 | 200 | 180 | 200 @ €50.00 |
| HX‑SK seal kit @ €12.00 | 250 | 250 | 250 @ €10.00 |

The supplier invoices **€12,500 net** against an accepted value of **€11,100**. The platform:

1. ingests the document and records extraction confidence + evidence references;
2. verifies supplier KYB/compliance and the framework agreement;
3. runs the deterministic engine — `accepted = min(ordered, received)` → expected **€11,100**, exposure **€1,400**, price variance **+11.11% / −16.67%**;
4. retrieves the applicable policy clause and drafts a credit‑note recommendation;
5. escalates to a **FINANCE_MANAGER** gate with a payload hash bound to invoice v1;
6. **refuses to settle** until a human decides;
7. on approval, executes **one** payment via an idempotency key and seals a decision receipt into the hash chain.

Open **Invoice workspace → INV‑2026‑8852**, then **Approval center**. Modify the invoice after approval and the approval is invalidated (`APPROVAL_BINDING_INVALIDATED`) — nothing is written.

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

```bash
python -m venv .venv && .venv\Scripts\activate   # Windows
pip install -e ".[dev]"
uvicorn apps.api.main:app --reload --port 8000   # http://localhost:8000/docs
```

**No API keys, database or Docker required.** The reference build uses a deterministic offline reasoning provider and local SQLite/JSON storage, so every demo is reproducible.

---

## What is implemented

| Area | Highlights |
| --- | --- |
| **Financial core** | integer money · line‑level 3‑way match · partial deliveries · duplicate detection · currency blockers |
| **Governance** | payload‑bound approvals · maker‑checker · expiry/invalidation · idempotent settlement · hash‑chained audit + verifier |
| **Agent harness** | supervised 7‑stage pipeline · capability registry · pluggable provider (deterministic \| LiteLLM) |
| **Interoperability** | scoped **MCP gateway** (5 tools) · **A2A** envelope/peer · **ERPNext** adapter |
| **Agent concepts** | planning/cyclic · durable (resume/fork/replay) · memory (episodic/semantic) · sandbox · A2A |
| **O2C** | credit check · reservation · fulfilment · invoicing · collections (deterministic slice) |
| **Product surface** | 9‑route Next.js control room (dashboard, invoices, approvals, agents, policies, audit, harness) |

### AI‑agent concept coverage

| Concept | Where | Status |
| --- | --- | --- |
| Planning & cyclic reasoning | `pf_platform/planning` | ✅ |
| Durable execution & time‑travel | `pf_platform/durable` | ✅ |
| Multi‑tier memory | `pf_platform/memory` | ✅ |
| Sandboxing | `pf_platform/sandbox` | ✅ |
| Agent‑to‑Agent (A2A) | `pf_platform/a2a` | ✅ |
| MCP interoperability | `apps/mcp_gateway` | ✅ |
| Human‑in‑the‑loop · policy · audit | approvals / policies / compliance | ✅ |

---

## Documentation

Full guides live in [`documentation/`](documentation/README.md):

| Guide | Covers |
| --- | --- |
| [Getting Started](documentation/01-getting-started.md) | run, configure, first flow |
| [Architecture](documentation/02-architecture.md) | planes, layers, state machines |
| [Domain Model](documentation/03-domain-model.md) | entities, invariants (UML class + ER) |
| [Financial Engine](documentation/04-financial-engine.md) | the deterministic match |
| [Governance & Security](documentation/05-governance-and-security.md) | policy, approvals, audit, threat model |
| [Agent Concepts](documentation/06-agent-concepts.md) | planning, durable, memory, sandbox, A2A, MCP |
| [API Reference](documentation/07-api-reference.md) | REST · MCP · A2A |
| [Workflows](documentation/08-workflows.md) | P2P and O2C |
| [Engineering Harness](documentation/09-engineering-harness.md) | Plan → Release |
| [Testing](documentation/10-testing.md) | suites and strategy |
| [Deployment Roadmap](documentation/11-deployment-roadmap.md) | path to production |
| [Technology Stack](documentation/13-tech-stack.md) | every tool and why |
| [Production Proofs](documentation/14-production-proofs.md) | O2C · ERPNext · live‑LLM |
| [FAQ](documentation/12-faq.md) | troubleshooting |

Deep dives: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/COMPLETION_PLAN.md`](docs/COMPLETION_PLAN.md).

---

## Tech stack (abridged)

`Next.js 15 · React 19 · TypeScript 5.7 · Tailwind` — product surface
`Python 3.12 · FastAPI · Pydantic v2 · SQLAlchemy 2` — domain + service
`SQLite → PostgreSQL · pgvector · Redis · RabbitMQ` — data
`OPA · Keycloak · OpenTelemetry · Langfuse` — governance & ops
`Temporal · LiteLLM · MCP · A2A · ERPNext` — production backends (interface‑ready)

**Why two languages?** TypeScript is the verbose UI/product surface; Python is the dense framework‑free domain and service. They implement the **same deterministic rules** and the harness enforces parity — a deliberate two‑runtime mirror, not duplication.

---

## Engineering harness

```bash
npm run harness
```

A real gate, not a mock: **Plan** (typed `change_plan.json`) → **Build** (`tsc` + import scan) → **Test** (deterministic Vitest) → **Review** (independent critic) → **Release** (`READY` only if all pass + human sign‑off). Artifacts land in `.artifacts/<changeId>/`. The AI can prepare a release; it cannot grant itself permission to deploy.

---

## Verification

```bash
npm run typecheck   # strict TypeScript
npm run test        # Vitest domain + governance suite
npm run harness     # Plan → Release pipeline
pytest              # 67 Python tests (domain, API, MCP, concepts, O2C, ERPNext, live-LLM)
python scripts/doctor.py   # production backend reachability
```

All green = the offline build is fully functional and every proof holds.

---

## Production readiness

The reference build is **fully functional offline** — zero setup, deterministic, 67 tests and a passing release gate. Every production backend is **interface‑ready** and deployable with `docker compose up -d` + `scripts/doctor.py`; each swap is localised behind an interface, so **no domain rewrite** is required.

| Layer | Reference build (offline) | Production backend |
| --- | --- | --- |
| Identity | seeded demo principal | Keycloak / OIDC |
| Persistence | SQLite / JSON | PostgreSQL + outbox + RLS |
| Reasoning | deterministic cyclic planner | LiteLLM live model |
| Durable execution | journal (resume / fork / replay) | Temporal |
| Memory | in‑memory cosine index | pgvector |
| Isolation | process sandbox | VM / gVisor |
| Interoperability | MCP · A2A · ERPNext adapter | live ERPNext / partner agents |
| Policy | Rego‑mirror evaluator | OPA sidecar |
| Settlement | recorded executed instruction | payment rail / ERP write‑back |

**Quality gates:** strict `tsc` · 80 pytest · 25 Vitest · independent critic · `READY` release gate.

**Also implemented (offline, tested):** OIDC/Keycloak JWT verification · transactional outbox + broker · per-client rate limiting · Prometheus `/metrics` · O2C API + DSO KPI · model routing + golden-set eval runner + injection cases · CI (ruff + pytest + tsc + vitest + harness + gitleaks) · Hypothesis property tests · k6 load script.

See the [Deployment Roadmap](documentation/11-deployment-roadmap.md), [Production Proofs](documentation/14-production-proofs.md) and [`docs/COMPLETION_PLAN.md`](docs/COMPLETION_PLAN.md).

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Good first issues: a new MCP tool, an O2C invariant, or a golden‑set eval.

## License

MIT — see [LICENSE](LICENSE).