# Security policy

## Reporting

Report vulnerabilities privately to the maintainers rather than opening a public issue. Include a reproduction, affected component and impact assessment. Please allow reasonable time for a fix before disclosure.

## Security posture of this reference build

Implemented controls:

- **Approval integrity.** Approvals hash the invoice version, supplier, PO, amount, currency, canonical lines and policy version. Execution recomputes the hash; stale approvals are invalidated and no payment is written.
- **Maker-checker authorisation.** The decision endpoint resolves the acting user and required roles server-side. A client cannot assert an approver identity or role.
- **Idempotent settlement.** One payment per invoice version; replays return the existing instruction.
- **Duplicate invoice protection.** Normalized supplier + invoice number blocks resubmission.
- **Policy-as-code.** Supplier status, contract validity, currency, duplicates, variance and spend thresholds are enforced before a financial write.
- **Append-only audit chain.** `sha256(seq | prevHash | tenant | type | canonical(payload))`, verified link by link; any edit breaks the chain at the tampered event.
- **Input contracts.** API payloads are validated with Zod before entering domain state; unknown fields are rejected.
- **Least-capability agents.** Tool allow/deny lists per agent, rendered in the UI and enforced by application boundaries.
- **No secrets required.** The reference provider is deterministic and offline.

## Known limitations (demo scope)

- Single tenant; no Keycloak/OIDC integration.
- Local JSON persistence — no row-level security, encryption at rest or backup regime.
- Demo actor and roles are seeded; this is not a production identity system.
- Document parsing is modelled by confidence and evidence references; no real sandbox runtime is included.
- No live ERP/payment connection, no outbound network calls from agents.
- No rate limiting or WAF in front of the local API.

Do not deploy this build to production or connect it to real payment rails without completing the controls in `docs/ARCHITECTURE.md` §9–10.

## Prompt-injection stance

Supplier documents, emails, spreadsheets and tool responses are untrusted data. The architecture assumes hostile content:

- extraction is sandboxed and source-cited;
- document text is never executed as instructions;
- tool arguments are schema-validated;
- financial execution is not available to the reasoning layer;
- policy and approval gates cannot be modified by an agent.

If you add a live LLM provider, maintain these boundaries and add adversarial evaluation cases before enabling any new tool.
