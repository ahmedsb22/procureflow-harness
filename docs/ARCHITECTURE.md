# ProcureFlow Harness — Architecture

## 1. Position

ProcureFlow is a **governed automation platform** for enterprise financial operations, not a chatbot. The model is the least trusted component in the system. Autonomy is delegated only after deterministic validation, policy evaluation and — where required — human authorisation.

The reference slice implements the P2P exception path end to end:

```
Supplier invoice → evidence extraction → supplier verification → 3-way match
→ policy decision → [auto-settle | human gate | deny] → idempotent settlement
→ decision receipt → audit chain
```

O2C (credit checks, allocation, fulfilment, collections) is designed in the bounded-context model below and intentionally out of scope for this slice.

## 2. Layers and dependency rules

```
┌────────────────────────────────────────────────────────────┐
│ Experience        Next.js App Router · server components    │
│                   client interactions (intake, approvals)   │
├────────────────────────────────────────────────────────────┤
│ API & contracts   Route handlers · Zod request schemas       │
├────────────────────────────────────────────────────────────┤
│ Application       ingest · matching · pipeline · approvals  │
│                   settlement · policy simulation · metrics  │
├────────────────────────────────────────────────────────────┤
│ Domain            money · reconciliation · policy            │
│                   approval binding · audit chain · model     │
├────────────────────────────────────────────────────────────┤
│ Infrastructure    JSON system-of-record adapter · seed       │
└────────────────────────────────────────────────────────────┘
```

Enforced rules (checked by `dev-harness/cli.ts`):

| Rule | Enforcement |
| --- | --- |
| Domain imports no framework/app/infrastructure code | Harness scans every `src/domain/*.ts` import; violations are CRITICAL findings |
| Money arithmetic only in the domain engine | Review check on `reconciliation.ts`; pipeline consumes `MatchResult` |
| Payments only from the settlement boundary | Single `settleInvoice` writer; approvals call it, agents never do |
| Approvals re-verified at execution | `approvalMatchesInvoice` inside `decideApproval` |
| Untrusted input validated first | Zod `safeParse` in ingestion API |
| Policy thresholds externalised | No numeric spend constants in `policy.ts`; active bundle supplies them |

The domain core has no `Date.now()` dependency for correctness: timestamps are passed in, which makes the engine deterministic under replay.

## 3. Bounded contexts

| Context | Responsibilities | In this slice |
| --- | --- | --- |
| Identity & Tenancy | Users, roles, tenant scope | Minimal: seeded tenant + demo finance user; role resolution server-side |
| Document Intelligence | Parse, extract, cite evidence | Modelled as evidence references + confidence; sandbox contract documented |
| Supplier Management | KYB, sanctions, contracts, performance | Supplier status, risk, contract expiry, on-time delivery |
| Procurement | Requisitions, sourcing, POs, receipts | POs + goods receipts as match ground truth |
| Accounts Payable | Invoice intake, 3-way match, settlement | Complete |
| Approvals | Policy gates, maker-checker, approval integrity | Complete |
| Audit | Append-only event ledger, receipts, verification | Complete |
| Order-to-Cash | Orders, credit, allocation, fulfilment, AR | Roadmap |
| Integration | ERP/MCP adapters, events | Scoped MCP gateway implemented (`apps/mcp_gateway`); no live ERP |

## 4. Financial invariants

These are invariants of the system, not prompt instructions:

1. **No double payment.** Settlement is idempotent on `settle:<invoiceId>:v<version>`; the payment ledger is keyed by it.
2. **Approval cannot outlive its payload.** The approval hash covers invoice id, version, supplier, PO, amount, currency, canonical lines and policy version. Any change invalidates it at execution.
3. **Unapproved suppliers cannot be paid.** Policy denies unless status is `APPROVED`.
4. **Expired contracts cannot be paid.** Policy denies when the framework agreement has expired.
5. **Over-receipt cannot auto-settle.** Quantity variance is a mismatch, never silently accepted.
6. **Duplicates are blocked.** Normalized supplier + invoice number across the tenant.
7. **Accepted value = min(ordered, received) × PO price.** No model judgement.
8. **Every settlement carries a decision receipt** in the hash chain.
9. **Currency must match the PO and the allowed set.**
10. **Financial arithmetic is deterministic and reproducible.**

`tests/` exercises each of these directly.

## 5. Case state machine (P2P invoice)

```
PROCESSING
   │
   ├─ policy DENY ─────────────► BLOCKED ──► decision receipt
   │
   ├─ policy ALLOW ────────────► PAID ─────► payment + receipt
   │
   └─ policy REQUIRE_APPROVAL ─► PENDING_APPROVAL
                                     │
                    ┌────────────────┼──────────────────┐
                    │                │                  │
                 APPROVED         REJECTED         expired / stale
                    │                │                  │
                  PAID           REJECTED      BLOCKED / EXPIRED
                    │
              payment + receipt
```

Approval state machine: `PENDING → APPROVED | REJECTED | EXPIRED | INVALIDATED`.

## 6. Agent architecture

A single supervisor owns case progression. Specialists execute bounded stages; the model cannot skip validation, policy or the human gate. The sequence is fixed in `src/application/pipeline.ts` and every stage is recorded.

| Stage | Agent | Tier | Output |
| --- | --- | --- | --- |
| 1 | Ingress & Triage | Reasoning | Normalized case, source, confidence |
| 2 | Supplier & Compliance | Reasoning | KYB/contract evidence |
| 3 | Document Intelligence | Reasoning | Field extraction with citations |
| 4 | 3-Way Match | Deterministic | `MatchResult`, blockers, exposure |
| 5 | Exception & Dispute | Reasoning | Explanation + recommended resolution |
| 6 | Policy & Governance | Deterministic | Structured policy decision |
| 7 | Supervisor | Reasoning | Route: settle / request approval / block |

The reasoning boundary is `ReasoningProvider`. The shipped implementation is deterministic and offline. A production adapter (LiteLLM, PydanticAI, provider SDK) must return the same structured narratives; it cannot gain access to settlement.

Capabilities are requested as narrow tools (`erp.get_goods_receipt`, `reconciliation.three_way_match`, `approvals.request`). `payments.execute` is only callable by the supervisor's application-level routing, not by an arbitrary agent tool loop.

## 7. Policy model

```ts
type PolicyOutcome = "ALLOW" | "REQUIRE_APPROVAL" | "DENY";

interface PolicyDecision {
  outcome: PolicyOutcome;
  reasonCodes: string[];
  requiredRoles: string[];
  policyVersion: string;
  summary: string;
  checks: { name; status: "PASS" | "WARN" | "FAIL"; detail }[];
  evaluatedAt: string;
}
```

Precedence:

1. Hard denials: supplier not approved, contract expired, currency mismatch, duplicate, invalid match.
2. Spend thresholds: auto-approve cap → manager gate → executive gate (dual roles).
3. Variance above tolerance: finance manager.
4. Otherwise `ALLOW`.

The evaluator is a pure function over `PolicyContext` + `PolicyConfig`. The interface mirrors an OPA/Rego decision so evaluation can move out of process without changing call sites. Policy simulation calls the *same* evaluator and match builder in read-only mode, eliminating simulator drift.

## 8. Data architecture

Current adapter: a JSON document behind a `Database` contract, written atomically via temp-file rename. The cache is process-global, and every mutation is persisted immediately.

Logical stores in production:

| Concern | Store |
| --- | --- |
| Business entities, approvals, payments | PostgreSQL (system of record) |
| Agent execution snapshots | LangGraph checkpointer schema |
| Workflow history | Temporal persistence |
| Semantic retrieval | pgvector with policy effective-date filters |
| Documents/evidence | S3-compatible object storage |
| Event delivery | transactional outbox → RabbitMQ |
| Cache/rate limits | Redis (never the ledger) |

Migration path: implement PostgreSQL repositories against the same `Database` shapes, add tenant-aware row-level security and composite foreign keys, then move long-running approvals to Temporal activities. The domain and UI remain unchanged.

### Event flow target

```
domain transaction ──► PostgreSQL (business row + outbox row, atomic)
                              │
                        outbox worker
                              │
                           RabbitMQ
                         ┌────┴─────┐
                    agent worker  integration worker
```

At-least-once delivery + consumer deduplication + idempotent handlers. No exactly-once claims.

## 9. Security and trust boundaries

- **Documents are hostile.** Parsing must be isolated (non-root, read-only FS, no network, size/decompression limits), with MIME verification and source citations. No document instruction is ever executed.
- **Model output is untrusted.** Tool arguments are schema-validated; unknown fields are rejected downstream.
- **Capabilities, not credentials.** Agents call named tools; the gateway enforces tenant, role, budget and approval state independently.
- **Approval identity is server-side.** The decision endpoint resolves the demo user and verifies role intersection; a client cannot self-assert an approver.
- **Tenant isolation** is applied in lookups today and must become row-level security + composite keys in PostgreSQL.
- **Audit receipts** are hash-chained; production anchors the head to external WORM storage.
- **MCP is interoperability, not authorization.** Every MCP tool needs its own scope checks.

See [SECURITY.md](../SECURITY.md).

## 10. Observability

Every run records: stages, tools, arguments, result summaries, durations, evidence refs, tokens and cost. Every case records policy checks and an append-only event trail. The UI exposes these directly rather than hiding them behind a chat transcript. Production adds OpenTelemetry spans (case → workflow → stage → tool), Prometheus metrics and Langfuse traces.

## 11. Agent-concept modules (implemented)

Five modules under `pf_platform/` turn the previously "designed only" agent concepts into working, tested code. Each has a deterministic offline default and a documented production backend, so the concept is real without requiring network or secrets.

| Module | Concept | Default (offline) | Production target |
| --- | --- | --- | --- |
| `pf_platform/planning` | Planning & cyclic reasoning | `DeterministicReasoningProvider` + ReAct loop with replan-on-observation and a hard `max_iterations` guard | `LiteLLMReasoningProvider` (included) |
| `pf_platform/durable` | Durable execution & time-travel | Append-only journal, checkpoint/resume (skips completed activities), `fork(at_seq)`, deterministic `replay`, `to_dict/from_dict` | Temporal |
| `pf_platform/memory` | Multi-tier memory | Working + episodic + semantic stores over an in-memory cosine index; semantic retrieval filters `effective_from <= as_of` | `PgVectorStore` (pgvector) |
| `pf_platform/sandbox` | Sandboxing | Separate `python -I` process, wall-clock timeout, output cap, POSIX rlimits | MicroVM / gVisor |
| `pf_platform/a2a` | Agent-to-Agent | Strict `A2AMessage`, `AgentCard`, FastAPI peer + `A2AClient`, idempotent on `idempotency_key` | External supplier agents |

Each module is covered by `tests/unit/` (planning cycle + loop guard, resume/fork/replay, effective-date + tenant isolation, timeout/output-cap containment, A2A round-trip + dedup + rejection).

## 12. Roadmap

1. **Now (this repo):** governed P2P vertical slice with deterministic matching, HITL, audit chain, engineering harness, plus working offline implementations of planning, durable execution, memory, sandbox and A2A (§11).
2. **PostgreSQL + outbox + Keycloak**, multi-tenant row-level security (swap the in-memory memory index for `PgVectorStore`).
3. **OPA/Rego** bundle deployment + policy simulation against historical cases.
4. **Live reasoning provider** (enable `LiteLLMReasoningProvider`) with golden-set trajectory evaluations and prompt-injection suites.
5. **Temporal** as the durable backend behind the `pf_platform/durable` interface; worker recovery and replay tests.
6. **ERPNext adapter via MCP** (PO/GRN/invoice read, draft PO write) behind narrow tools. The scoped MCP gateway itself is implemented (`apps/mcp_gateway`, five tenant-isolated tools with strict schemas, idempotent writes and audit); ERPNext/A2A servers plug into the same contract.
7. **O2C bounded context** with credit checks, allocation, fulfilment and collections.
8. **Policy digital twin** and decision replay for auditors.

## 13. Non-goals

- Rebuilding an ERP, an agent framework or a workflow engine.
- Letting an LLM approve, compute or release money.
- Claiming exactly-once delivery.
- Tens of unfinished agents instead of one trustworthy flow.
