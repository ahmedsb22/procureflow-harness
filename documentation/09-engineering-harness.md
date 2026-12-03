# 09 — Engineering Harness

The repository ships a **self-verifying delivery pipeline** (`dev-harness/`) that runs real checks over the codebase. It is a gate, not a mock.

```bash
npm run harness
```

```
[1. PLAN] → [2. BUILD] → [3. TEST & CHAOS] → [4. SELF-REVIEW] → [5. RELEASE]
    ^                                                              |
    +---------------- (fix & iterate on failure) ------------------+
```

---

## Stage 1 — Plan

Validates a typed `change_plan.json` before any code changes:

```json
{
  "change_id": "CHG-2026-014",
  "title": "Enforce payload-bound approval integrity on settlement",
  "risk_level": "HIGH",
  "affected_domains": ["procurement", "finance"],
  "required_permissions": ["invoice.read", "receipt.read"],
  "financial_policy_changes": false,
  "acceptance_tests": ["approval_reused_after_change", "idempotent_settlement"],
  "requires_human_approval": true
}
```

The plan must pass schema validation and carry human sign-off for HIGH-risk changes. The planner cannot approve its own plan.

## Stage 2 — Build

- Runs strict `tsc --noEmit`.
- Scans `src/domain/**` imports for architecture violations (domain must not import framework/app/infra).

## Stage 3 — Test & chaos

- Runs the deterministic Vitest suite (financial fixtures, approval invalidation, idempotency, tamper detection).
- (Roadmap) property-based tests, contract tests, workflow replay, migration and backup/restore tests.

## Stage 4 — Self-review

An independent deterministic critic checks:

- approval binding re-verified at execution;
- idempotent settlement;
- audit chain recomputation;
- externalised thresholds (no hardcoded amounts);
- input validation before domain state.

Verdict `PASSED` or `BLOCKED` with `CRITICAL`/`HIGH` findings.

## Stage 5 — Release gate

Certifies `READY` only when all gates pass and the plan has human approval. Artifacts are written to `.artifacts/<changeId>/`:

```
.artifacts/CHG-2026-014/
├── plan.json
├── implementation.json
├── unit-tests.xml
├── evaluation.json
├── security-report.json
├── critic-report.json
└── release-decision.json
```

**The AI can prepare a release; it cannot grant itself permission to deploy.**

---

## Extending the harness (roadmap)

| Phase | Addition |
| --- | --- |
| 0 | Run `ruff` + `pytest` + `tsc` + `vitest` + `harness` in CI on every PR |
| 8 | Python parity (ruff/pytest gates); human sign-off enforced for HIGH-risk policy/financial changes; signed, reproducible release artifact |

See [11 — Deployment Roadmap](11-deployment-roadmap.md).

---

## Diagrams

### Pipeline

```mermaid
flowchart LR
    P["1. PLAN<br/>change_plan.json"] --> B["2. BUILD<br/>tsc + import scan"]
    B --> T["3. TEST & CHAOS<br/>vitest + fixtures"]
    T --> R["4. SELF-REVIEW<br/>independent critic"]
    R --> G{"5. RELEASE GATE"}
    G -->|"all pass + human sign-off"| READY["READY"]
    G -->|"fail"| FIX["Fix & iterate"]
    FIX --> P
    R -->|"BLOCKED"| FIX
```

### Artifact flow

```mermaid
flowchart TD
    PLAN["plan.json"] --> BUILD["implementation.json"]
    BUILD --> TEST["unit-tests.xml"]
    TEST --> EVAL["evaluation.json"]
    EVAL --> SEC["security-report.json"]
    SEC --> CRIT["critic-report.json"]
    CRIT --> DEC["release-decision.json"]
```