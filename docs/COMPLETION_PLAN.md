# ProcureFlow-Harness — Completion Plan

**Status:** living document · **Owner:** platform engineering · **Scope:** take the
working P2P vertical slice to a governed, enterprise-grade P2P **and** O2C platform.

This plan is the contract for finishing the project. It states where the code is
today, what "done" means, the target architecture, and the ordered milestones that
get there without ever breaking the guarantees already in place.

---

## 1. Executive summary

ProcureFlow-Harness already ships a **working, fully tested P2P vertical slice**:
supplier invoice → evidence extraction → supplier/compliance verification →
deterministic three-way match → versioned policy decision → payload-bound human
gate → idempotent settlement → hash-chained decision receipt. It is mirrored in two
runtimes (Next.js/TypeScript for the product surface, FastAPI/SQLAlchemy for the
service) and guarded by a real `Plan → Build → Test → Review → Release` harness.

The remaining work is **not** "add more agents". It is to close the four gaps
between this slice and the blueprint, in priority order:

1. **O2C domain** — the second business process (order → credit → fulfilment →
   invoice → collections) does not exist yet.
2. **Durable execution** — long-running approvals and ERP calls need Temporal
   (or an equivalent) so a worker crash cannot strand a case.
3. **Real interoperability** — the MCP gateway is now implemented and tested
   (this change); ERPNext/A2A adapters and a live reasoning provider come next.
4. **Production hardening** — PostgreSQL + row-level security, OPA, Keycloak/OIDC,
   OpenTelemetry, and the release gate wired to CI.

**Non-negotiable invariant:** every milestone keeps the current test suite green
and preserves the financial invariants in §7. A milestone is not "done" until
`npm run verify` **and** `pytest` pass and the harness release gate is `READY`.

---

## 2. Current state (verified)

| Area | State | Evidence |
| --- | --- | --- |
| P2P invoice lifecycle | Complete | `domain/accounts_payable`, `apps/agent_worker/pipeline.py` |
| Deterministic 3-way match | Complete | `domain/accounts_payable/domain/reconciliation.py` |
| Versioned policy engine | Complete | `pf_platform/policies/evaluator.py`, `policies/*.rego` |
| Approval integrity (payload hash) | Complete | `domain/approvals/domain/binding.py` |
| Idempotent settlement | Complete | `domain/accounts_payable/application/settlement.py` |
| Hash-chained audit + verifier | Complete | `domain/compliance/domain/audit_chain.py` |
| Supervised agent pipeline + capability registry | Complete | `apps/agent_worker`, `src/agents/registry.ts` |
| Product UI (8 routes) | Complete | `src/app/**` |
| Engineering harness | Complete | `dev-harness/cli.ts` |
| **MCP gateway (5 scoped tools)** | **Complete (this change)** | `apps/mcp_gateway/**`, `tests/unit/test_mcp_gateway.py` |
| **Planning & cyclic reasoning** | **Complete (offline; LiteLLM adapter included)** | `pf_platform/planning/**`, `tests/unit/test_planning_loop.py` |
| **Durable execution & time-travel** | **Complete (journal/resume/fork/replay; Temporal is the prod backend)** | `pf_platform/durable/**`, `tests/unit/test_durable.py` |
| **Multi-tier memory** | **Complete (working/episodic/semantic; pgvector adapter shape)** | `pf_platform/memory/**`, `tests/unit/test_memory.py` |
| **Sandboxing** | **Complete (process isolation; VM/gVisor is the upgrade)** | `pf_platform/sandbox/**`, `tests/unit/test_sandbox.py` |
| **A2A** | **Complete (envelope/card/server/client; external peers pending)** | `pf_platform/a2a/**`, `tests/unit/test_a2a.py` |
| O2C | **Missing** | — |
| PostgreSQL / RLS / OPA / Keycloak | Designed, not deployed | `docs/ARCHITECTURE.md` §12 |

Verification commands (all currently green):

```bash
npm run typecheck      # strict tsc
npm run test           # 25 deterministic Vitest domain/governance tests
npm run harness        # Plan → Build → Test → Review → Release
pytest                 # 55 Python tests (domain + API + MCP + planning/durable/memory/sandbox/a2a)
```

---

## 3. Gap analysis against the blueprint

| Blueprint capability | Today | Gap to close |
| --- | --- | --- |
| Separate P2P and O2C bounded contexts | P2P only | Model O2C as its own context, state machine, invariants |
| Durable workflow control plane (Temporal) | In-process function call | Move approval wait + ERP writes into activities; add replay tests |
| Hierarchical multi-agent swarm | Single supervisor, fixed 7 stages | Add O2C supervisor + specialists; keep deterministic core |
| Policy-as-code (OPA/Rego) | In-process mirror of Rego | Deploy OPA sidecar; keep the in-process evaluator as the test oracle |
| MCP interoperability | **Implemented** | Add ERPNext + CRM MCP servers behind the same gateway contract |
| Planning & cyclic reasoning | **Implemented offline** (`pf_platform/planning`) | Enable live LLM provider + golden-set trajectory evals |
| Durable execution & time-travel | **Implemented** (`pf_platform/durable`) | Swap in Temporal as the durable backend |
| Multi-tier memory | **Implemented** (`pf_platform/memory`) | Swap in-memory index for pgvector/PostgreSQL |
| Sandboxing | **Implemented** (`pf_platform/sandbox`) | Upgrade to MicroVM/gVisor for high assurance |
| A2A external supplier agents | **Implemented** (`pf_platform/a2a`) | Connect a real external supplier agent |
| Event-driven integration (outbox → broker) | Synchronous persist | Transactional outbox + RabbitMQ + idempotent consumers |
| Multi-tier memory (pgvector) | JSON/SQLite | PostgreSQL + pgvector with policy effective-date filters |
| Observability (OTel/Langfuse) | Structured run records | OpenTelemetry spans + Prometheus + Langfuse |
| Engineering harness | TS-only gate | Extend gate to Python (ruff/pytest) and CI |

---

## 4. Target architecture (refined)

The architecture keeps the **five-plane separation** that makes the system
trustworthy. Each plane has one job and one source of truth.

```
                    ┌─────────────────────────────────────────────┐
                    │ 1. EXPERIENCE  Next.js App Router · UI       │
                    ├─────────────────────────────────────────────┤
                    │ 2. API & CONTRACTS  FastAPI · Zod/Pydantic   │
                    ├─────────────────────────────────────────────┤
                    │ 3. AGENT RUNTIME  LangGraph supervisor(s)    │  reasoning only
                    ├─────────────────────────────────────────────┤
                    │ 4. DURABLE WORKFLOW  Temporal                │  business lifecycle
                    ├─────────────────────────────────────────────┤
                    │ 5. DOMAIN CORE  DDD modules (framework-free) │  money · policy · state
                    ├─────────────────────────────────────────────┤
                    │ 6. GOVERNANCE  OPA · approvals · audit chain │  authorization + proof
                    ├─────────────────────────────────────────────┤
                    │ 7. INTEGRATION  MCP gateway · ERP · A2A      │  interoperability
                    ├─────────────────────────────────────────────┤
                    │ 8. DATA  PostgreSQL · pgvector · Redis · S3  │  system of record
                    └─────────────────────────────────────────────┘
```

### 4.1 Dependency rules (enforced in CI)

| Rule | Enforcement |
| --- | --- |
| `domain/**` imports no framework, app, or infra | harness import scan (TS) + `import-linter` (Python) |
| Money arithmetic only in the domain engine | review check + property tests |
| Payments only from the settlement boundary | single writer; agents call capabilities |
| Financial execution requires policy + approval | governance check at the execution boundary |
| Agent → DB direct | forbidden; agents use MCP/application interfaces |
| Frontend → DB direct | forbidden; UI uses the API only |

### 4.2 Why Temporal *and* LangGraph (and when not to)

- **Temporal** owns the *business transaction*: retries, timeouts, timers, signals
  for human approval, saga compensation, worker-failure recovery.
- **LangGraph** owns *reasoning inside an activity*: decompose, retrieve evidence,
  propose a structured action.
- **MVP exception:** until long-running requirements bite, the current in-process
  pipeline + PostgreSQL checkpointing is sufficient. Introduce Temporal in Phase 3,
  not before — a second orchestrator is a cost, not a badge.

### 4.3 The 6-layer harness (unchanged contract)

Ingress/normalization → Supervisor/Planner → Specialist agents → Harness runtime
(policy · HITL · sandbox · idempotency) → Durable state & memory → Observability &
audit receipts. The MCP gateway (this change) is the concrete realisation of the
interoperability layer for internal tools.

---

## 5. O2C domain model (the main new build)

O2C is a **separate bounded context** with its own state machine, invariants and
tests. It shares identity, documents, policy, approvals and audit — it does **not**
share the P2P workflow.

### 5.1 Lifecycle

```
CUSTOMER ORDER → VALIDATION → CREDIT/ FRAUD CHECK → PRICING & TAX
   → SALES ORDER APPROVAL → INVENTORY RESERVATION → PICKING & FULFILMENT
   → SHIPMENT → INVOICE → PAYMENT COLLECTION → BANK RECONCILIATION
                                   └── unpaid/disputed → COLLECTIONS
```

### 5.2 Invariants (enforced in the domain, not prompts)

1. An order cannot bypass credit controls.
2. A credit limit increase requires a `CREDIT_MANAGER` approval bound to the payload hash.
3. Inventory cannot be over-reserved without an exception.
4. A shipment cannot be confirmed beyond the reserved quantity.
5. An invoice cannot be issued twice for the same order version (idempotency).
6. A payment cannot be recorded without a matching bank reconciliation reference.
7. Collections actions above threshold require a human gate.
8. Every state transition emits an audit event and (for financial actions) a receipt.

### 5.3 New modules (created only when implemented)

```
domain/sales/            customer order, credit check, pricing
domain/fulfillment/      reservation, picking, shipment
domain/accounts_receivable/  invoice, collection, reconciliation
apps/agent_worker/agents/o2c/  o2c-supervisor, credit, fulfillment, billing, collections
apps/workflow_worker/workflows/o2c_workflow.py
```

Each new module ships with unit + property tests **in the same change**.

---

## 6. Phased roadmap

Priority: **P0** = required for a credible enterprise demo, **P1** = strong
differentiator, **P2** = scale/optional. Each phase lists its **Definition of
Done (DoD)**; a phase is complete only when its DoD is demonstrably met.

### Phase 0 — Foundation hardening *(P0, ~1 week)*
- CI runs `ruff`, `pytest`, `tsc`, `vitest`, `npm run harness` on every PR.
- `import-linter` contract for Python dependency rules.
- `.env.example` + `docker-compose.yml` for Postgres/Redis/RabbitMQ/OPA/Keycloak.
- **DoD:** clean clone → `docker compose up` → all checks green in CI.

### Phase 1 — PostgreSQL system of record *(P0, ~1–2 weeks)*
- Replace SQLite default with PostgreSQL; keep the `Database` contract.
- Composite tenant-aware foreign keys; row-level security policies.
- Alembic migration + migration test; backup/restore test.
- **DoD:** multi-tenant isolation test proves zero cross-tenant reads; migration
  up/down is clean; the JSON/SQLite adapter remains for zero-setup dev.

### Phase 2 — Event-driven integration *(P0, ~1 week)*
- Transactional outbox table written in the same transaction as the business row.
- Outbox worker → RabbitMQ; idempotent consumers with deduplication.
- **DoD:** kill the broker mid-publish → no lost or duplicated financial effect on
  replay; at-least-once + idempotency demonstrated by test.

### Phase 3 — Durable workflows (Temporal) *(P0, ~2 weeks)*
- Move approval waiting and ERP writes into Temporal activities.
- Signals for approval decisions; timers for expiry; saga compensation for ERP.
- Replay/worker-recovery tests (kill worker while waiting → resume → pay once).
- **DoD:** worker crash + restart resumes the case; duplicate approval signal causes
  exactly one payment; replay is deterministic.

### Phase 4 — O2C vertical slice *(P1, ~3–4 weeks)*
- Implement §5 modules end to end for one customer, one product.
- O2C supervisor + specialists; credit policy service; reservation; shipment;
  invoice; collection; bank reconciliation.
- O2C UI routes + KPIs (DSO, fulfilment time, collection rate).
- **DoD:** order → credit → fulfil → invoice → reconcile works with failure
  recovery; credit-limit increase blocked without `CREDIT_MANAGER` approval.

### Phase 5 — Live reasoning + evaluations *(P1, ~1–2 weeks)*
- LiteLLM/PydanticAI adapter behind `ReasoningProvider` (no orchestration change).
- Golden-set trajectory evals (Promptfoo/DeepEval); prompt-injection suite.
- **DoD:** ≥99% tool-call compliance on the controlled suite; injection attempts
  are neutralised; model swap requires no domain change.

### Phase 6 — OPA + Keycloak + observability *(P1, ~2 weeks)*
- Deploy OPA sidecar; keep in-process evaluator as the test oracle (no drift).
- Keycloak/OIDC replaces demo principal resolution.
- OpenTelemetry spans (case → workflow → stage → tool), Prometheus, Langfuse.
- **DoD:** policy decision is identical in-process and via OPA; traces reconstruct
  a full case; unauthenticated calls are rejected when `REQUIRE_AUTH=true`.

### Phase 7 — ERPNext + A2A + advanced capabilities *(P2)*
- ERPNext MCP server (PO/GRN/invoice read, draft PO write) behind narrow tools.
- A2A only when a real external supplier agent exists.
- Policy digital twin, decision replay, capability registry, model routing.
- **DoD:** platform operates on a real ERPNext instance with synthetic data.

### Phase 8 — Engineering harness parity + release *(P1, ongoing)*
- Extend `dev-harness` to run Python gates and to require human sign-off for
  HIGH-risk policy/financial changes.
- Signed, reproducible release artifact; deployment doc + runbooks.
- **DoD:** `procureflow release` refuses to certify when any gate is red.

---

## 7. Financial & security invariants (must never regress)

1. No double payment — idempotent settlement keyed on `settle:<id>:v<version>`.
2. Approval cannot outlive its payload — hash covers id, version, supplier, PO,
   amount, currency, canonical lines, policy version.
3. Unapproved supplier / expired contract / currency mismatch / duplicate → deny.
4. Over-receipt is a mismatch, never silently accepted.
5. Accepted value = `min(ordered, received) × PO price` — no model judgement.
6. Every settlement carries a decision receipt in the hash chain.
7. Financial arithmetic is integer minor units, deterministic and reproducible.
8. Agents request capabilities; they never hold unrestricted credentials.
9. Documents are hostile — isolated parsing, no instruction execution.
10. Tenant isolation is enforced in the DB (RLS) and re-checked at every boundary.

`tests/` exercises each invariant directly; the harness `Review` stage re-checks
approval binding, idempotency, audit recomputation and externalised thresholds.

---

## 8. Test & quality strategy

| Category | Examples | Tools |
| --- | --- | --- |
| Functional | domain logic, policies, money | pytest, Vitest |
| Property | reconciliation invariants, rounding | Hypothesis |
| Integration | Postgres, RabbitMQ, MCP, ERP adapters | Testcontainers |
| Agent eval | correctness, tool use, evidence, trajectory | Promptfoo, DeepEval |
| Security | injection, access control, secrets, deps | Semgrep, Gitleaks, Bandit |
| Contract | OpenAPI/JSON Schema conformance | Schemathesis |
| Workflow | replay compatibility, worker recovery | Temporal test env |
| Load | throughput, latency | k6 |

**Mandatory financial cases:** exact match · price above tolerance · quantity above
receipt · partial delivery · duplicate invoice · currency mismatch · invalid tax ·
expired contract · unapproved supplier · approval reused after change.

**Mandatory agent-security cases:** malicious PDF instructions · tool output
injection · cross-tenant retrieval · unauthorised payment attempt · policy tamper ·
unexpected tool fields · invalid JSON · obsolete policy retrieval · infinite loop ·
provider timeout.

Financial and authorization invariants use **deterministic assertions**, never
LLM-as-judge.

---

## 9. Acceptance criteria & KPIs

| Metric | Target |
| --- | --- |
| Financial calculation correctness | 100% vs deterministic fixtures |
| Unauthorised financial executions | 0 |
| Cross-tenant access violations | 0 |
| Duplicate financial writes (replay) | 0 |
| Approval integrity violations | 0 |
| Audit receipt coverage of financial actions | 100% |
| Golden-set eval coverage | ≥100 scenarios |
| Critical security findings before release | 0 |
| Workflow recovery (defined failure tests) | pass |
| Agent tool-call compliance (controlled suite) | ≥99% |

Business KPIs on the dashboard: invoice processing time, exception resolution time,
three-way match rate, duplicate detection rate, supplier compliance coverage, PO
approval cycle time, fulfilment time, DSO, DPO, STP rate, human-intervention rate,
discrepancy value, model cost per transaction.

> A high STP rate is only good if the system is *correctly* approving. Track it
> alongside the "unauthorised execution = 0" invariant, never in isolation.

---

## 10. Repository evolution

Folders are created **when their capability is implemented**, never as empty
stubs. Target additions on top of the current layout:

```
apps/mcp_gateway/            ✅ implemented (this change)
apps/workflow_worker/        Phase 3 (Temporal workflows + activities)
domain/sales/                Phase 4 (O2C)
domain/fulfillment/          Phase 4
domain/accounts_receivable/  Phase 4
platform/messaging/outbox.py Phase 2
platform/observability/      Phase 6 (OTel/Prometheus/Langfuse)
policies/*.rego              deployed to OPA in Phase 6
infrastructure/              docker-compose, postgres, rabbitmq, temporal, keycloak, opa
```

Dependency rules (§4.1) are enforced by `dev-harness` (TS) and `import-linter` (Py).

---

## 11. Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Two orchestrators add complexity | Introduce Temporal only in Phase 3, behind the same application interface |
| LLM arithmetic drift | Deterministic engine is the only calculator; model explains, never computes |
| Approval replay exploit | Payload-hash binding re-verified at execution (already shipped) |
| Prompt injection via documents | Isolated parsing, schema-validated tools, no instruction execution |
| Simulator/policy drift | Simulator calls the *same* evaluator as production |
| Scope explosion | One trustworthy flow first; O2C and harness after P2P is bulletproof |
| Exactly-once fallacy | At-least-once + idempotency + dedup; never claim exactly-once |

---

## 12. Definition of Done (project-level)

The project is complete when **all** hold:

- [ ] P2P and O2C both run end to end with failure recovery.
- [ ] PostgreSQL (RLS) is the system of record; zero cross-tenant violations.
- [ ] Temporal resumes crashed workflows and pays at most once.
- [ ] OPA and in-process policy agree; Keycloak gates access.
- [ ] Live reasoning provider passes the golden set and injection suite.
- [ ] OpenTelemetry traces reconstruct any case; audit chain verifies.
- [ ] `npm run verify`, `pytest`, and the harness release gate are green in CI.
- [ ] A signed, reproducible release artifact exists with runbooks.

---

## 13. Immediate next actions (this change)

- [x] Implement and test the scoped MCP gateway (5 tools, tenant isolation,
      idempotency, audit) — `apps/mcp_gateway/**`.
- [x] Implement and test planning & cyclic reasoning, durable execution/time-travel,
      multi-tier memory, sandboxing and A2A —
      `pf_platform/{planning,durable,memory,sandbox,a2a}/**`.
- [x] Document the completion plan (this file).
- [ ] Phase 0: wire CI to run ruff + pytest + tsc + vitest + harness.
- [ ] Phase 1: stand up PostgreSQL via docker-compose and prove RLS isolation
      (swap in `PgVectorStore`).