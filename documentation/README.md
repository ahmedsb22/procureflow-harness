# ProcureFlow-Harness Documentation

**Governed, auditable agent harness for enterprise Procure-to-Pay (P2P) and Order-to-Cash (O2C) operations.**

ProcureFlow is not a "chat with your invoices" demo. It is a working reference for the hard part of enterprise agents: letting probabilistic reasoning investigate a case while **deterministic engines calculate, versioned policy authorises, humans approve, and an append-only audit chain proves what happened**.

This documentation set is the complete guide to the system — from running it locally to extending it into production.

---

## How to use this documentation

| If you want to… | Read |
| --- | --- |
| Run the project in 5 minutes | [01 — Getting Started](01-getting-started.md) |
| Understand the big picture | [02 — Architecture](02-architecture.md) |
| Learn the business objects and rules | [03 — Domain Model](03-domain-model.md) |
| Understand the money math | [04 — Financial Engine](04-financial-engine.md) |
| Understand trust, policy and audit | [05 — Governance & Security](05-governance-and-security.md) |
| See how the AI-agent concepts work | [06 — Agent Concepts](06-agent-concepts.md) |
| Call the HTTP / MCP / A2A surfaces | [07 — API Reference](07-api-reference.md) |
| Follow the end-to-end flows | [08 — Workflows](08-workflows.md) |
| Use the self-verifying delivery pipeline | [09 — Engineering Harness](09-engineering-harness.md) |
| Run and extend the test suites | [10 — Testing](10-testing.md) |
| Take it to production | [11 — Deployment Roadmap](11-deployment-roadmap.md) |
| See every tool and why | [13 — Technology Stack](13-tech-stack.md) |
| Prove production backends & O2C | [14 — Production Proofs](14-production-proofs.md) |
| Solve a problem | [12 — FAQ & Troubleshooting](12-faq.md) |

---

## The 30-second version

A supplier emails an invoice for **€12,500**. The purchase order says **€12,000** and the goods receipt confirms only **90%** of the ordered quantity. ProcureFlow:

1. ingests the document and records extraction confidence + evidence references;
2. verifies supplier KYB/compliance and the framework agreement;
3. runs the **deterministic** engine: `accepted = min(ordered, received)` → expected **€11,100**, exposure **€1,400**;
4. retrieves the applicable policy clause and drafts a credit-note recommendation;
5. escalates to a **FINANCE_MANAGER** gate with a payload hash bound to invoice v1;
6. **refuses to settle** until a human decides;
7. on approval, executes **one** payment via an idempotency key and seals a decision receipt into the hash chain.

The model is the least-trusted component in the system.

---

## Documentation principles

- **Every claim is backed by code and tests.** If it is documented, it exists in the repository.
- **Honest about limits.** The reference build is offline and single-tenant; the production backends (PostgreSQL, Temporal, OPA, live LLM) are documented as deployment swaps in [11](11-deployment-roadmap.md).
- **Financial correctness over feature count.** One trustworthy flow beats fifteen unfinished agents.

See the root [README](../README.md) for the short version and [docs/COMPLETION_PLAN.md](../docs/COMPLETION_PLAN.md) for the roadmap.