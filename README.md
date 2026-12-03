# ProcureFlow Harness

**Governed, auditable agent harness for enterprise Procure-to-Pay and Order-to-Cash operations.**

ProcureFlow is not another "chat with your invoices" demo. It is a working reference for the hard part of enterprise agents: letting probabilistic reasoning investigate a case while **deterministic engines calculate, versioned policy authorises, humans approve, and an append-only audit chain proves what happened**.

The repository ships a complete vertical slice:

- supplier invoice ingestion → extraction evidence → supplier/compliance verification → **three-way match** → policy decision → human gate → idempotent settlement → **signed decision receipt**;
- a full enterprise UI (executive dashboard, invoice workspace, approval center, agent traces, policy registry, audit explorer, engineering harness);
- a self-verifying delivery pipeline (`Plan → Build → Test → Review → Release`) that runs real checks over this codebase.

```bash
npm install
npm run dev          # http://localhost:3000
```

No API keys, database or Docker required. The reference build uses a deterministic offline reasoning provider and a local JSON system-of-record, so every demo is reproducible.

---

## Documentation

Full documentation lives in [`documentation/`](documentation/README.md):

| Guide | What it covers |
| --- | --- |
| [Getting Started](documentation/01-getting-started.md) | run locally, configure, first flow |
| [Architecture](documentation/02-architecture.md) | five-plane separation, layers, state machines |
| [Domain Model](documentation/03-domain-model.md) | entities, value objects, invariants |
| [Financial Engine](documentation/04-financial-engine.md) | the deterministic three-way match |
| [Governance & Security](documentation/05-governance-and-security.md) | policy, approvals, audit, threat model |
| [Agent Concepts](documentation/06-agent-concepts.md) | planning, durable, memory, sandbox, A2A, MCP |
| [API Reference](documentation/07-api-reference.md) | REST, MCP and A2A surfaces |
| [Workflows](documentation/08-workflows.md) | P2P and O2C end to end |
| [Engineering Harness](documentation/09-engineering-harness.md) | Plan → Release pipeline |
| [Testing](documentation/10-testing.md) | suites and strategy |
| [Deployment Roadmap](documentation/11-deployment-roadmap.md) | path to production |
| [Technology Stack](documentation/13-tech-stack.md) | every tool, library and why |
| [FAQ](documentation/12-faq.md) | troubleshooting |

Architecture deep-dive: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · Completion plan: [`docs/COMPLETION_PLAN.md`](docs/COMPLETION_PLAN.md).

---

## The flagship scenario

Seed data reproduces the case that matters in accounts payable:

| PO-2026-0142 | Ordered | Received | Invoiced |
| --- | ---: | ---: | ---: |
| HX-220 aluminium housing @ €45.00 | 200 | 180 | 200 @ €50.00 |
| HX-SK seal kit @ €12.00 | 250 | 250 | 250 @ €10.00 |

The supplier invoices **€12,500 net** against an accepted value of **€11,100**. The platform:

1. ingests the document and records extraction confidence + evidence references;
2. verifies supplier KYB/compliance and the framework agreement;
3. runs the deterministic engine: `accepted = min(ordered, received)`, expected `€11,100`, exposure `€1,400`, price variance `+11.11% / −16.67%`;
4. retrieves the applicable policy clause and drafts a credit-note recommendation;
5. escalates to a **FINANCE_MANAGER** gate with a payload hash bound to invoice v1;
6. refuses to settle until a human decides;
7. on approval, executes **one** payment via an idempotency key and seals a decision receipt into the hash chain.

Open **Invoice workspace → INV-2026-8852**, then **Approval center**.

Then try the integrity demo: open `src/app/api/approvals/[id]/decide/route.ts` behaviour in the UI, or run the test suite — modifying the invoice after approval invalidates the approval (`APPROVAL_BINDING_INVALIDATED`) and writes nothing.

---

## What is actually implemented

### Financial core (deterministic, no LLM arithmetic)

- Integer minor-unit money (`€` stored as cents — never floats).
- Line-level three-way reconciliation: accepted quantity, expected value, price variance %, quantity variance, exposure, tolerance, blockers (`OVER_RECEIPT`, `CURRENCY_MISMATCH`).
- Partial deliveries, split receipts across multiple GRNs, duplicate invoice detection, currency validation.
- Policy-as-code evaluator with structured outcomes (`ALLOW` / `REQUIRE_APPROVAL` / `DENY`), reason codes, required roles and human-readable checks.
- Versioned, tenant-scoped threshold bundles (auto-approve cap, manager/exec gates, tolerance, approval TTL) — no hardcoded amounts in the evaluator.

### Governance & execution

- Approval payload hash over invoice id, version, supplier, PO, amount, currency, lines and policy version.
- Maker-checker decision endpoint with server-side role resolution (the browser cannot claim a role).
- Approval expiry, rejection, and automatic invalidation when the transaction changes.
- Idempotent settlement (`settle:<invoiceId>:v<version>`) — retries and duplicate events cannot double-pay.
- Hash-chained audit events (`sha256(seq | prevHash | tenant | type | canonical(payload))`) with a live verifier.
- Decision receipts covering the invoice hash, match, policy version/outcome, approval, payment and agent run.

### Agent harness

- Supervised pipeline: Triage → Supplier & Compliance → Document Intelligence → Three-way Match → Exception → Governance → Supervisor.
- Typed stages with tool calls, durations, evidence references, token/cost accounting and run status (`COMPLETED` / `ESCALATED` / `BLOCKED`).
- Capability registry: allowed and forbidden tools per agent, rendered in the Agent Control Center.
- Pluggable reasoning provider boundary (`src/agents/provider.ts`). The reference provider is deterministic and offline; a LiteLLM adapter can be registered without touching orchestration or guardrails.
- **Scoped MCP gateway** (`apps/mcp_gateway`): a standalone FastAPI app exposing five narrow tools (`get_purchase_order`, `get_goods_receipt`, `get_supplier_profile`, `create_purchase_order_draft`, `request_finance_approval`) with strict `extra="forbid"` schemas, explicit tenant scope, role-gated idempotent writes and audit logging. No unrestricted tools; the handlers reuse the same domain services as the REST API.
- Agent activity is observable; financial execution is not in the reasoning loop.

### Product surface

| Route | Purpose |
| --- | --- |
| `/` | Executive KPIs, spend trend, guardrails, live case queue, agent activity |
| `/procurement` | POs, goods receipts, accepted value, supplier readiness |
| `/invoices` | Filterable case queue + invoice ingestion dialog (editable lines to create real variances) |
| `/invoices/[id]` | Full case workspace: match table, recommendation, trace, policy checks, approval binding, audit trail |
| `/approvals` | Evidence packet + maker-checker decision, immutable decision log |
| `/agents` | Run index, full stage trace with tool payloads, capability registry |
| `/policies` | Active bundle, invariants, version history, read-only policy simulator |
| `/audit` | Event ledger, payload inspection, one-click chain verification |
| `/harness` | Plan → Build → Test → Review → Release artifacts and release gate |

The UI is server-rendered React (Next.js App Router) with zero charting dependencies — all charts are hand-built SVG. Designed as a dark enterprise control room: dense, calm, keyboard-friendly and readable under load.

---

## AI agent concept coverage

| Concept | Implementation | Status |
| --- | --- | --- |
| Planning & cyclic reasoning | `pf_platform/planning` — ReAct loop, replan-on-observation, loop guard, provider boundary (deterministic + LiteLLM) | Implemented |
| Durable execution & time-travel | `pf_platform/durable` — journal, checkpoint/resume, fork, replay | Implemented |
| Multi-tier memory | `pf_platform/memory` — working/episodic/semantic, effective-date retrieval, pgvector adapter shape | Implemented |
| Sandboxing | `pf_platform/sandbox` — process isolation, timeout, output cap, rlimits | Implemented |
| Agent-to-Agent (A2A) | `pf_platform/a2a` — envelope, agent card, server + client, idempotency | Implemented |
| Human-in-the-loop | approvals domain + UI | Implemented |
| Policy guardrails | `pf_platform/policies` (Rego mirror) | Implemented |
| Auditability | hash-chained events + verifier | Implemented |
| MCP interoperability | `apps/mcp_gateway` (5 scoped tools) | Implemented |

Production backends (Temporal, pgvector/PostgreSQL, live LLM, VM isolation) are the deployment targets documented in `docs/COMPLETION_PLAN.md`; the interfaces are in place so each swap is localised.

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

The five planes — business state, reasoning state, authorization state, financial state and telemetry — stay strictly separated:

```
Ingress / UI / API (Next.js route handlers + Zod contracts)
        │
Application layer (ingestion · supervised agent pipeline · approvals · settlement)
        │
Domain core (money · three-way match · policy · approval binding · audit chain)   ← framework-free
        │
Infrastructure (JSON system-of-record adapter · seed fixtures)
```

Hard rules enforced by the harness:

- `src/domain/**` imports no framework, application or infrastructure code.
- Financial calculations exist only in `src/domain/reconciliation.ts`.
- Only `src/application/settlement.ts` writes a payment.
- Approvals are re-verified against current invoice state inside the execution boundary.
- API input is schema-validated before it touches domain state.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for bounded contexts, state machines, invariants, data model, the production migration path (Temporal, PostgreSQL, OPA, MCP) and the threat model.

---

## Engineering harness

```bash
npm run harness
```

The command is a real gate, not a mock:

1. **Plan** — validates a typed `change_plan.json` (risk, affected domains, permissions, acceptance tests, human sign-off).
2. **Build** — runs strict `tsc --noEmit` and scans domain imports for architecture violations.
3. **Test** — runs the deterministic Vitest suite (financial fixtures, approval invalidation, idempotency, tamper detection).
4. **Review** — independent deterministic critic checks approval binding, idempotency, audit recomputation, externalised thresholds and input validation.
5. **Release** — certifies `READY` only when all gates pass and the plan has human approval. Artifacts are written to `.artifacts/<changeId>/`.

The AI can prepare a release; it cannot grant itself permission to deploy.

---

## Verification

```bash
npm run typecheck   # strict TypeScript
npm run test        # deterministic domain + governance suite
npm run harness     # full Plan → Release pipeline
npm run build       # production build
```

---

## Design decisions

| Decision | Why |
| --- | --- |
| Integer minor units, `Decimal`-equivalent discipline | Financial totals must never drift through floating point. |
| Deterministic match before any model call | An LLM may *explain* a variance; it may never compute one. |
| Policy returns structured decisions | Execution logic branches on data, not prompt compliance. |
| Approval bound to a payload hash + invoice version | Prevents the classic "approved yesterday, modified today" exploit. |
| Idempotency key per settlement | At-least-once delivery becomes effectively-once financial execution. |
| Audit chain in the domain | Tamper evidence is a product feature, not logging. |
| JSON repo with an explicit `Database` contract | Zero-setup demo; PostgreSQL repositories can replace it without touching application/domain code. |
| Offline deterministic provider | Reproducible demos, tests and evaluations without secrets. |

---

## Repository layout

```
src/                   Next.js product surface (UI + TypeScript domain/application core)
tests/                 financial, policy, approval and audit invariant suites (Vitest)
dev-harness/           plan contracts + Plan → Release CLI
docs/                  architecture, completion plan, security posture, contribution guide

apps/api/              FastAPI service (REST) over the same domain core
apps/agent_worker/     supervised agent pipeline (Python mirror)
apps/mcp_gateway/      scoped MCP tool gateway (5 tools, tenant-isolated)
apps/workflow_worker/  Temporal workflows/activities (scaffolded)
domain/                framework-free Python domain (accounts_payable, approvals, compliance)
pf_platform/           database, security, policies, observability adapters
```

---

## Honest limitations

This is a reference implementation, not a certified production ERP:

- Single tenant; demo identity resolved from seed data (no Keycloak/OIDC).
- Local JSON/SQLite persistence instead of PostgreSQL + outbox.
- Reasoning is a real **cyclic planner loop** (`pf_platform/planning`) with a pluggable provider; the shipped provider is deterministic/offline. A live `LiteLLMReasoningProvider` is included but not exercised without credentials.
- Durable execution is implemented as an **append-only journal with checkpoint/resume, fork (time-travel) and deterministic replay** (`pf_platform/durable`). Temporal is the production backend (not deployed); the interface is stable so the swap is localised.
- Memory is **hierarchical (working + episodic + semantic)** with deterministic embeddings and effective-date policy retrieval (`pf_platform/memory`). The default vector store is in-memory; a `PgVectorStore` adapter documents the pgvector mapping (PostgreSQL not deployed).
- Sandboxing is **real process isolation** (`pf_platform/sandbox`): separate `python -I` interpreter, wall-clock timeout, output cap, POSIX rlimits. A VM/gVisor is the high-assurance upgrade.
- A2A is implemented (`pf_platform/a2a`): strict envelope, capability card, FastAPI peer + client, idempotent message handling. ERPNext MCP server is not yet wired.
- OPA adapter is designed for but not deployed; the policy evaluator mirrors the OPA contract.
- Order-to-Cash is modelled in the architecture and roadmap (`docs/COMPLETION_PLAN.md`), not yet implemented in this slice.
- No real payment rail or ERP write-back; settlement is recorded as an executed instruction.

See [`docs/COMPLETION_PLAN.md`](docs/COMPLETION_PLAN.md) for the full plan to close these gaps (O2C, Temporal, PostgreSQL/RLS, OPA, live provider) with per-phase definitions of done.

Everything claimed above is covered by the code and tests in this repository.

---

## License

MIT — see [LICENSE](LICENSE).
