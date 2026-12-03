# 10 — Testing

The project is verified by **two mirrored suites** (TypeScript and Python) plus the engineering harness. Financial and authorization invariants use **deterministic assertions**, never LLM-as-a-judge.

---

## 1. Commands

```bash
npm run typecheck   # strict TypeScript (tsc --noEmit)
npm run test        # Vitest domain + governance suite
npm run harness     # Plan → Build → Test → Review → Release
pytest              # Python domain + API + MCP + agent-concept suites
```

All must pass; the harness release gate must read `READY`.

---

## 2. Test inventory

### TypeScript (Vitest) — `tests/*.test.ts`

| File | Covers |
| --- | --- |
| `reconciliation.test.ts` | exact match, price/quantity variance, partial delivery, over-receipt, currency blockers |
| `policy.test.ts` | hard denials, thresholds, variance, reason codes, required roles |
| `approval.test.ts` | payload-hash binding, invalidation on change, expiry, maker-checker |
| `audit.test.ts` | chain recomputation, tamper detection |

### Python (pytest) — `tests/unit`, `tests/integration`

| File | Covers |
| --- | --- |
| `test_reconciliation.py` | deterministic engine fixtures |
| `test_policy.py` | structured policy decisions |
| `test_approval_binding.py` | approval invalidation |
| `test_audit_chain.py` | hash-chain verification |
| `test_mcp_gateway.py` | tool discovery, tenant isolation, idempotency, currency policy, approval read |
| `test_planning_loop.py` | cyclic replan, loop guard, unknown tool, tool failure as data |
| `test_durable.py` | resume-once, fork/replay, journal roundtrip |
| `test_memory.py` | deterministic embeddings, episodic similarity, effective-date, tenant isolation |
| `test_sandbox.py` | output capture, timeout containment, non-zero exit, output cap |
| `test_a2a.py` | card discovery, quote round-trip, dedup, unknown recipient/field |
| `test_api.py` (integration) | health, workspace snapshot, ingest, variance→approval→settle-once, duplicate block, audit verify, policy simulation (read-only), reset |

---

## 3. Mandatory financial cases

- Exact invoice/PO/GRN match.
- Invoice price above tolerance.
- Invoice quantity above received quantity.
- Partial delivery.
- Duplicate invoice submission.
- Different invoice and PO currencies.
- Invalid tax calculation.
- Expired supplier contract.
- Unapproved supplier.
- Approval reused after a transaction change.

## 4. Mandatory agent-security cases

- Malicious instructions inside a PDF.
- Tool output containing prompt injection.
- Unauthorized cross-tenant data retrieval.
- Attempted unauthorized payment.
- Agent attempts to modify policy.
- Tool arguments contain unexpected fields.
- LLM returns invalid JSON.
- Retrieval returns an obsolete policy.
- Agent loops indefinitely.
- Model provider timeout.

## 5. Test strategy (roadmap)

| Category | Examples | Tools |
| --- | --- | --- |
| Functional | domain logic, policies, money | pytest, Vitest |
| Property | reconciliation invariants, rounding | Hypothesis |
| Integration | Postgres, RabbitMQ, MCP, ERP adapters | Testcontainers |
| Agent eval | correctness, tool use, evidence, trajectory | Promptfoo, DeepEval |
| Security | injection, access control, secrets, deps | Semgrep, Gitleaks, Bandit |
| Contract | OpenAPI / JSON Schema conformance | Schemathesis |
| Workflow | replay compatibility, worker recovery | Temporal test env |
| Load | throughput, latency | k6 |

## 6. Adding a test

1. Put domain tests in `tests/unit/` (Py) or `tests/` (TS).
2. Use deterministic inputs and assert exact values.
3. For financial invariants, assert on integer minor units.
4. Run the full suite and the harness before proposing a release.

---

## 7. Test pyramid

```mermaid
flowchart TD
    E2E["E2E / workflow replay<br/>(few, slow)"]
    INT["Integration<br/>Postgres · RabbitMQ · MCP · ERP"]
    UNIT["Unit / domain<br/>(many, fast, deterministic)"]
    PROP["Property-based<br/>Hypothesis"]
    SEC["Security / eval<br/>Semgrep · Promptfoo"]
    UNIT --> INT
    PROP --> UNIT
    INT --> E2E
    SEC --> E2E
```

### Failure → fix loop

```mermaid
flowchart LR
    RUN["Run suite"] --> Q{"green?"}
    Q -->|"yes"| REL["Release gate"]
    Q -->|"no"| ART["Read .artifacts report"]
    ART --> FIX["Fix code/test"]
    FIX --> RUN
```