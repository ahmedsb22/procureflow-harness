# Contributing

## Setup

```bash
npm install
npm run dev
```

Node 20+ is required. No database or API keys are needed for the reference slice.

## Before opening a PR

```bash
npm run typecheck
npm run test
npm run harness
npm run build
```

`npm run harness` validates the change against a typed plan contract and runs the deterministic critic. A change that touches financial policy or execution must add an approved plan under `dev-harness/plans/` and must not weaken a gate to pass.

## Architecture rules

1. **Domain stays pure.** `src/domain/**` may import only relative domain modules and Node's `crypto`. No `next`, `react`, application, infrastructure or UI imports.
2. **Money is integer minor units.** Never introduce floating-point totals, `parseFloat` arithmetic on money, or locale-dependent rounding in the engine.
3. **The model never computes financial values.** Explanations and recommendations are fine; variance, totals and accepted quantities belong to the deterministic engine.
4. **Only the settlement service writes payments.** Agents request capabilities; they do not call `settleInvoice`.
5. **Approvals remain payload-bound.** If you add a field that affects a financial outcome, add it to `approvalBindingHash` and cover the invalidation case.
6. **Every financial action gets an audit event.** If you add a write path, add a receipt.
7. **Validate untrusted input at the boundary.** Zod schemas on API routes; no raw body passed into domain code.

## Tests

- Financial fixtures: `tests/reconciliation.test.ts`
- Policy outcomes: `tests/policy.test.ts`
- Approval binding, idempotency, duplicate protection: `tests/approval.test.ts`
- Audit chain and coverage: `tests/audit.test.ts`

Name tests with acceptance IDs from the relevant change plan so the harness traceability check stays green (`approval_invalidated_on_payload_change`, `settlement_idempotency`, …).

## Style

- TypeScript strict mode is on, including `noUncheckedIndexedAccess`.
- Prefer server components; add `"use client"` only for interaction.
- Reuse the primitives in `src/components/ui.tsx` and tokens in `tailwind.config.ts`.
- Keep copy precise and operational. No marketing filler inside the product.

## Security

Do not open a public issue for a vulnerability. See [SECURITY.md](SECURITY.md).
