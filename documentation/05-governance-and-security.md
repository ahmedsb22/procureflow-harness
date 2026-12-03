# 05 — Governance & Security

This is where the platform becomes credible to enterprise architects. Autonomy is bounded by **deterministic policy**, **payload-bound human approval**, and a **tamper-evident audit chain**.

---

## 1. Policy-as-code

The evaluator is a pure function over a `PolicyContext` + `PolicyConfig`. It returns a structured `PolicyDecision`; execution branches on data, not prompt compliance.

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

**Precedence:**

1. **Hard denials** — supplier not approved, contract expired, currency mismatch, duplicate, invalid match.
2. **Spend thresholds** — auto-approve cap → manager gate → executive gate (dual roles).
3. **Variance above tolerance** — finance manager.
4. Otherwise `ALLOW`.

Thresholds are **externalised** into versioned bundles (`PolicyRecord`), never hardcoded. The interface mirrors an OPA/Rego decision so evaluation can move out of process without changing call sites (`OPA_URL` in config). Policy simulation calls the *same* evaluator in read-only mode — no simulator drift.

Source: `pf_platform/policies/evaluator.py`, `src/domain/policy.ts`.

## 2. Approval integrity (maker-checker)

An approval is bound to a **canonical payload hash** over: invoice id, version, supplier, PO, amount, currency, canonical lines and policy version.

```
Approval Request
  ├─ Transaction ID
  ├─ Transaction Version
  ├─ Canonical Payload Hash
  ├─ Requested Action
  ├─ Amount / Currency
  ├─ Policy Version
  ├─ Approver Identity
  ├─ Approval Timestamp
  └─ Expiration
```

If the invoice, PO, amount, recipient or payment details change, the approval is **invalidated** (`APPROVAL_BINDING_INVALIDATED`) and a new one is required. The decision endpoint resolves the approver **server-side** and verifies role intersection — a client cannot self-assert a role.

Approval state machine: `PENDING → APPROVED | REJECTED | EXPIRED | INVALIDATED`.

Source: `domain/approvals/domain/binding.py`, `domain/approvals/application/decisions.py`.

## 3. Four-eyes approval matrix

| Operation | Proposed approval |
| --- | --- |
| New supplier onboarding | Compliance + authorised approver |
| PO below threshold | policy-dependent |
| PO above threshold | procurement manager |
| High-value payment | finance manager + second approver |
| Credit limit increase | credit manager |
| Invoice variance | finance reviewer |
| Manual ledger adjustment | authorised accountant |

Do **not** hardcode a universal threshold — store thresholds in versioned policies, configurable per tenant, currency, entity and transaction type.

## 4. Audit chain (reconstructable auditability)

Events are chained by `sha256(seq | prevHash | tenant | type | canonical(payload))`. The verifier recomputes the chain and reports the first broken sequence, if any.

Every financial action writes a **decision receipt** covering the invoice hash, match, policy version/outcome, approval, payment and agent run. The `/audit/verify` endpoint returns `{ valid, checked, brokenAtSeq, headHash, ... }`.

Source: `domain/compliance/domain/audit_chain.py`.

## 5. Security & trust boundaries

- **Documents are hostile.** Parsing must be isolated (non-root, read-only FS, no network, size/decompression limits) with MIME verification and source citations. No document instruction is ever executed. The sandbox module ([06](06-agent-concepts.md)) enforces process-level isolation.
- **Model output is untrusted.** Tool arguments are schema-validated; unknown fields are rejected (`extra="forbid"`).
- **Capabilities, not credentials.** Agents call named tools; the gateway enforces tenant, role, budget and approval state independently.
- **Approval identity is server-side.**
- **Tenant isolation** is applied in lookups today and must become row-level security + composite keys in PostgreSQL.
- **Audit receipts** are hash-chained; production anchors the head to external WORM storage.
- **MCP is interoperability, not authorization.** Every MCP tool has its own scope checks.

See [SECURITY.md](../SECURITY.md) for the disclosure and hardening policy.

## 6. Threat model (summary)

| Threat | Mitigation |
| --- | --- |
| Prompt injection via supplier PDF | isolated parsing; no instruction execution; schema-validated tools |
| Approval replay after data change | payload-hash binding re-verified at execution |
| Double payment | idempotent settlement + unique payment key |
| Cross-tenant data access | tenant scoping + PostgreSQL RLS (roadmap) |
| Unauthorized financial write | capability model + policy + human gate |
| Audit tampering | hash chain + external anchoring (roadmap) |
| Tool-argument smuggling | strict schemas, `extra=forbid` |
| Obsolete policy applied | effective-date retrieval ([06](06-agent-concepts.md)) |

## 7. Invariants that must never regress

1. No double payment. 2. Approval cannot outlive payload. 3. Unapproved supplier / expired contract / currency mismatch / duplicate → deny. 4. Over-receipt is a mismatch. 5. Accepted value = min(ordered, received) × price. 6. Every settlement carries a receipt. 7. Integer minor-unit arithmetic. 8. Agents request capabilities. 9. Documents are hostile. 10. Tenant isolation enforced everywhere.

---

## 8. Diagrams

### 8.1 Policy decision (flowchart)

```mermaid
flowchart TD
    A["PolicyContext + PolicyConfig"] --> B{"Hard denial?<br/>unapproved · expired · currency · duplicate · invalid"}
    B -->|"yes"| C["DENY"]
    B -->|"no"| D{"amount > exec threshold?"}
    D -->|"yes"| E["REQUIRE_APPROVAL<br/>dual roles"]
    D -->|"no"| F{"amount > manager threshold?"}
    F -->|"yes"| G["REQUIRE_APPROVAL<br/>manager"]
    F -->|"no"| H{"amount > auto-approve cap?"}
    H -->|"yes"| I["REQUIRE_APPROVAL"]
    H -->|"no"| J{"variance > tolerance?"}
    J -->|"yes"| K["REQUIRE_APPROVAL<br/>finance manager"]
    J -->|"no"| L["ALLOW"]
```

### 8.2 Approval integrity (sequence)

```mermaid
sequenceDiagram
    autonumber
    participant Agent
    participant GW as Governance
    participant H as Human approver
    participant Exec as Execution boundary
    participant Audit
    Agent->>GW: request approval (invoice v1)
    GW->>GW: payload_hash = H(invoice, version, policy)
    GW->>H: evidence packet + editable state
    H-->>GW: APPROVED (role verified server-side)
    Note over Exec: before any write
    Exec->>Exec: recompute payload_hash vs current invoice
    alt hash matches
        Exec->>Audit: payment + decision receipt
    else hash differs
        Exec->>Audit: APPROVAL_BINDING_INVALIDATED (no write)
    end
```

### 8.3 Approval state machine

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> APPROVED: decision=APPROVED
    PENDING --> REJECTED: decision=REJECTED
    PENDING --> EXPIRED: now past expires_at
    PENDING --> INVALIDATED: invoice changed
    APPROVED --> [*]
    REJECTED --> [*]
    EXPIRED --> [*]
    INVALIDATED --> [*]
```

### 8.4 Trust boundaries

```mermaid
flowchart LR
    DOC["Supplier document<br/>(hostile)"] --> SBX["Sandbox<br/>isolated parse"]
    SBX --> VAL["Schema validation<br/>extra=forbid"]
    VAL --> POL["Policy decision"]
    POL -->|"ALLOW"| EXEC["Execution service"]
    POL -->|"REQUIRE_APPROVAL"| HITL["Human gate"]
    POL -->|"DENY"| STOP["Stop / escalate"]
    HITL --> EXEC
    EXEC --> AUD["Audit receipt"]
```