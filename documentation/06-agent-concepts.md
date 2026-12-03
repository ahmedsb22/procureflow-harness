# 06 — Agent Concepts

Every core AI-agent concept is implemented as a real, tested module under `pf_platform/`. Each has a **deterministic offline default** (so demos and tests need no secrets or network) and a **documented production backend**, so the concept is genuine and the swap is localised.

| Concept | Module | Offline default | Production target |
| --- | --- | --- | --- |
| Planning & cyclic reasoning | `pf_platform/planning` | deterministic provider + ReAct loop | LiteLLM (adapter included) |
| Durable execution & time-travel | `pf_platform/durable` | journal + resume/fork/replay | Temporal |
| Multi-tier memory | `pf_platform/memory` | in-memory cosine index | pgvector / PostgreSQL |
| Sandboxing | `pf_platform/sandbox` | `python -I` subprocess | MicroVM / gVisor |
| Agent-to-Agent | `pf_platform/a2a` | FastAPI peer + client | external supplier agents |
| MCP interoperability | `apps/mcp_gateway` | 5 scoped tools | ERPNext / CRM servers |

---

## 1. Planning & cyclic reasoning

`pf_platform/planning/loop.py` runs a ReAct-style cycle:

```
plan → execute tool → observe → replan from observation → …
```

Two hard guards keep it safe: `max_iterations` bounds the cycle (a model can never loop forever), and tool outputs are treated as **data** — the planner must return a schema-valid plan before dispatch.

The provider boundary (`provider.py`) ships:

- `DeterministicReasoningProvider` — offline, reproducible (default).
- `LiteLLMReasoningProvider` — live model; enabled by passing it at the composition root.

```python
from pf_platform.planning.loop import run_cyclic

result = run_cyclic(planner, tools, goal, context, max_iterations=8)
# result.done, result.observations, result.iterations, result.reason
```

Tests: `tests/unit/test_planning_loop.py` (reacts to observation, loop guard, unknown tool, tool failure as data).

## 2. Durable execution & time-travel

`pf_platform/durable/journal.py` provides an append-only journal with:

- **Resume** — completed activities are skipped, so side effects run **once** after a crash.
- **Fork(at_seq)** — branch a new run from any historical point (time-travel).
- **Replay** — deterministically recompute results from the journal.
- **to_dict / from_dict** — persist and restore the journal.

```python
engine = DurableEngine()
engine.execute("run-1", activities)     # crashes mid-way
engine.execute("run-1", activities)     # resumes, no duplicate side effects
forked = engine.fork("run-1", at_seq)   # explore an alternative branch
```

Production: Temporal (Phase 3) behind the same interface.

Tests: `tests/unit/test_durable.py` (resume once, fork/replay, roundtrip).

## 3. Multi-tier memory

`pf_platform/memory/stores.py` implements three tiers with three lifetimes:

| Tier | Data | Lifetime |
| --- | --- | --- |
| Working | current case/task context | workflow |
| Episodic | past supplier interactions | long-term |
| Semantic | policies/contracts (versioned) | versioned |

Embeddings are deterministic (`embeddings.py`, hashing trick) so retrieval is reproducible offline. **Semantic retrieval filters `effective_from <= as_of`** — the agent retrieves the policy applicable *at the transaction date*, never "the most recently uploaded document".

```python
memory = MemoryManager()
memory.recall_episodic("late delivery dispute", tenant_id="t1")
memory.retrieve_policy("price tolerance", tenant_id="t1", as_of="2025-06-01T00:00:00Z")
```

`PgVectorStore` documents the production mapping to Postgres/pgvector (tenant + effective-date filters pushed into SQL).

Tests: `tests/unit/test_memory.py` (determinism, episodic similarity, effective-date, tenant isolation).

## 4. Sandboxing

`pf_platform/sandbox/runner.py` runs untrusted code in a **separate, isolated** interpreter (`python -I`) with a wall-clock timeout, an output cap, and POSIX rlimits (CPU/file-size/fd), non-root, no user site. A runaway snippet cannot hang or exhaust the host process.

```python
result = Sandbox(timeout_s=5).run(code)
# result.ok, result.timed_out, result.stdout, result.truncated
```

Document *text* is only ever treated as data; it is never executed as code by the caller. High-assurance deployments upgrade to a VM/gVisor.

Tests: `tests/unit/test_sandbox.py` (capture, timeout containment, non-zero exit, output cap).

## 5. Agent-to-Agent (A2A)

`pf_platform/a2a/` implements external agent interoperability:

- `A2AMessage` — strict, versioned envelope (`extra="forbid"`).
- `AgentCard` — capability discovery at `/.well-known/agent.json`.
- `server.py` — a demo external supplier agent (idempotent on `idempotency_key`).
- `client.py` — `A2AClient.discover()` / `.send()`.

```python
client = A2AClient("http://supplier.example")
card = client.discover()
result = client.send(A2AMessage(...))   # type="task"
```

A2A is for **external** peers only — internal calls use MCP or application interfaces.

Tests: `tests/unit/test_a2a.py` (card, quote round-trip, dedup, unknown recipient, unknown field).

## 6. MCP interoperability

`apps/mcp_gateway/` exposes five narrow, tenant-isolated tools over the Model Context Protocol:

| Tool | Scope | Write |
| --- | --- | --- |
| `get_purchase_order` | `procurement.read` | no |
| `get_goods_receipt` | `procurement.read` | no |
| `get_supplier_profile` | `supplier.read` | no |
| `create_purchase_order_draft` | `procurement.write` | yes (idempotent) |
| `request_finance_approval` | `approvals.read` | no |

Every tool has a strict schema, explicit tenant scope, role-gated writes, timeouts, idempotency and audit logging. There are deliberately **no** unrestricted tools (`execute_sql`, `run_shell_command`, `release_any_payment`).

See [07 — API Reference](07-api-reference.md) for endpoints and `tests/unit/test_mcp_gateway.py` for coverage.

---

## 7. Diagrams

### 7.1 Cyclic planning loop

```mermaid
flowchart TD
    S["Receive goal"] --> P["Planner.initial_plan"]
    P --> G{"is_done?"}
    G -->|"yes"| DONE["Return result"]
    G -->|"no"| E{"plan empty?"}
    E -->|"yes"| R["replan from observations"]
    E -->|"no"| X["execute next tool"]
    R --> G
    X --> O["append observation"]
    O --> R
    R --> G
    G -->|"budget exhausted"| STOP["budget_exhausted"]
```

### 7.2 Durable execution (resume / fork)

```mermaid
sequenceDiagram
    autonumber
    participant Run
    participant J as Journal
    participant A as Activities
    Run->>J: start a
    Run->>A: a() ok
    Run->>J: complete a
    Run->>A: b() raises
    Note over Run: crash
    Run->>J: resume
    J-->>Run: completed = {a}
    Run->>A: skip a, run b (once)
    Run->>J: fork(at_seq) -> new branch
```

### 7.3 Memory tiers

```mermaid
flowchart LR
    Q["Query + tenant + as_of"] --> V["embed (deterministic)"]
    V --> S["Vector store (cosine)"]
    S --> F{"tier filter"}
    F -->|episodic| E["recall_episodic"]
    F -->|semantic| SEM["effective_from <= as_of"]
    SEM --> POL["applicable policy version"]
```

### 7.4 Sandbox containment

```mermaid
flowchart LR
    CODE["Untrusted code"] --> ISO["python -I subprocess"]
    ISO --> T{"timeout?"}
    T -->|"yes"| KILL["kill process -> timed_out"]
    T -->|"no"| CAP["cap output"]
    CAP --> RES["SandboxResult"]
```

### 7.5 A2A negotiation

```mermaid
sequenceDiagram
    autonumber
    participant PF as ProcureFlow
    participant SA as Supplier agent
    PF->>SA: GET /.well-known/agent.json
    SA-->>PF: AgentCard(capabilities)
    PF->>SA: POST /a2a/message (task, idem key)
    SA->>SA: handle task (dedup by idem key)
    SA-->>PF: A2AMessage(result)
    PF->>PF: validate envelope + payload
```

### 7.6 MCP tool call

```mermaid
sequenceDiagram
    autonumber
    participant C as Caller
    participant G as MCP gateway
    participant D as Domain
    participant A as Audit
    C->>G: POST /mcp/call {tool, arguments}
    G->>G: validate schema (extra=forbid) + tenant
    alt write tool
        G->>G: require role
        G->>D: handler (idempotent)
        D->>A: audit event
    else read tool
        G->>D: handler
    end
    D-->>G: result
    G-->>C: {tool, result}
```