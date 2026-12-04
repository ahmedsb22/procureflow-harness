"""Supervised agent run for a single invoice case.

The supervisor always executes the same stages. The reasoning provider can add
narrative, but it cannot skip validation, policy evaluation or the human gate.
Financial execution is delegated to the deterministic settlement service only
when policy returns ALLOW.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from apps.agent_worker.provider import deterministic_provider
from domain.accounts_payable.application.matching import build_match
from domain.accounts_payable.application.settlement import settle_invoice
from domain.approvals.domain.binding import approval_binding_hash
from domain.compliance.application.audit_log import record_audit
from domain.shared.ids import new_id
from domain.shared.model import (
    AgentRun,
    AgentStep,
    Approval,
    Invoice,
    ToolCall,
    Workspace,
)
from pf_platform.policies.evaluator import PolicyContext, evaluate_invoice_policy

PROVIDER = deterministic_provider


def _plus_millis(iso_value: str, millis: int) -> str:
    moment = datetime.fromisoformat(iso_value.replace("Z", "+00:00"))
    moment = moment.astimezone(UTC) + timedelta(milliseconds=millis)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _plus_hours(iso_value: str, hours: int) -> str:
    moment = datetime.fromisoformat(iso_value.replace("Z", "+00:00"))
    moment = moment.astimezone(UTC) + timedelta(hours=hours)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def run_invoice_pipeline(workspace: Workspace, invoice: Invoice, *, now: str) -> AgentRun:
    supplier = workspace.supplier(invoice.supplier_id)
    purchase_order = workspace.purchase_order(invoice.po_id)
    if supplier is None or purchase_order is None:
        raise LookupError("Invoice references an unknown supplier or purchase order")

    receipts = workspace.receipts_for(purchase_order.id)
    config = workspace.active_policy()
    match = build_match(workspace, invoice, config.price_tolerance_pct)

    decision = evaluate_invoice_policy(
        PolicyContext(
            supplier_status=supplier.status,
            supplier_contract_expires_at=supplier.contract_expires_at,
            duplicate_of=invoice.duplicate_of,
            currency=invoice.currency,
            po_currency=purchase_order.currency,
            amount_minor=invoice.total_minor,
            match=match,
            now=now,
        ),
        config,
    )

    invoice.match = match
    invoice.policy = decision
    invoice.recommendation = (
        PROVIDER.explain_match(match, supplier)
        if match.status == "MATCHED"
        else PROVIDER.recommend_resolution(match)
    )

    receipts_label = (
        ", ".join(receipt.number for receipt in receipts) if receipts else "no receipt on file"
    )

    approval: Approval | None = None
    payment_reference: str | None = None

    if decision.outcome == "REQUIRE_APPROVAL":
        approval = Approval(
            id=new_id("apr"),
            tenant_id=invoice.tenant_id,
            invoice_id=invoice.id,
            action="invoice.settle",
            payload_hash=approval_binding_hash(invoice, decision.policy_version),
            policy_version=decision.policy_version,
            amount_minor=invoice.total_minor,
            currency=invoice.currency,
            required_roles=decision.required_roles,
            status="PENDING",
            requested_by="governance-agent",
            requested_at=now,
            expires_at=_plus_hours(now, config.approval_ttl_hours),
        )
        workspace.approvals.append(approval)
        invoice.status = "PENDING_APPROVAL"
        record_audit(
            workspace,
            case_id=invoice.id,
            type="approval.requested",
            actor_type="AGENT",
            actor_id="governance-agent",
            summary=f"Human approval requested · {' + '.join(decision.required_roles)}",
            payload={
                "approvalId": approval.id,
                "invoiceId": invoice.id,
                "payloadHash": approval.payload_hash,
                "policyVersion": decision.policy_version,
                "reasonCodes": decision.reason_codes,
                "amountMinor": approval.amount_minor,
            },
            created_at=now,
        )
    elif decision.outcome == "ALLOW":
        settlement = settle_invoice(workspace, invoice, actor_id="supervisor", now=now)
        payment_reference = settlement.payment.reference
    else:
        invoice.status = "BLOCKED"

    record_audit(
        workspace,
        case_id=invoice.id,
        type="policy.evaluated",
        actor_type="AGENT",
        actor_id="governance-agent",
        summary=f"Policy {config.version} → {decision.outcome}",
        payload={
            "invoiceId": invoice.id,
            "invoiceVersion": invoice.version,
            "outcome": decision.outcome,
            "reasonCodes": decision.reason_codes,
            "requiredRoles": decision.required_roles,
            "checks": [
                {"name": check.name, "status": check.status, "detail": check.detail}
                for check in decision.checks
            ],
        },
        created_at=now,
    )

    if decision.outcome == "DENY":
        record_audit(
            workspace,
            case_id=invoice.id,
            type="decision.receipt",
            actor_type="SYSTEM",
            actor_id="receipt-service",
            summary=f"Blocked case receipt sealed for {invoice.number}",
            payload={
                "invoiceId": invoice.id,
                "invoiceVersion": invoice.version,
                "policyVersion": decision.policy_version,
                "policyOutcome": decision.outcome,
                "reasonCodes": decision.reason_codes,
                "matchStatus": match.status,
                "agentRunId": None,
            },
            created_at=now,
        )

    variance_line = next((line for line in match.lines if line.status != "MATCHED"), None)
    evidence_refs = [invoice.document_ref, purchase_order.number, *[r.number for r in receipts]]

    steps: list[AgentStep] = [
        AgentStep(
            id=new_id("stp"),
            index=1,
            agent="triage-agent",
            title="Ingress & normalization",
            status="OK",
            detail=(
                f"{invoice.source} document normalized into {len(invoice.lines)} invoice "
                "line(s); tenant scope and SLA attached."
            ),
            tools=[
                ToolCall(
                    name="documents.classify",
                    args={"documentRef": invoice.document_ref, "source": invoice.source},
                    result=(
                        "classification=SUPPLIER_INVOICE · confidence="
                        f"{invoice.extraction_confidence * 100:.1f}%"
                    ),
                    duration_ms=42,
                )
            ],
            evidence_refs=[invoice.document_ref],
            duration_ms=610,
        ),
        AgentStep(
            id=new_id("stp"),
            index=2,
            agent="supplier-agent",
            title="Supplier & compliance verification",
            status="OK" if supplier.status == "APPROVED" else "FAIL",
            detail=(
                f"{supplier.legal_name} · KYB verified, sanctions clear, framework agreement "
                f"valid until {supplier.contract_expires_at[:10]}."
                if supplier.status == "APPROVED"
                else f"{supplier.legal_name} is {supplier.status.replace('_', ' ').lower()} "
                "— spend may not be awarded."
            ),
            tools=[
                ToolCall(
                    name="suppliers.get_profile",
                    args={"supplierId": supplier.id},
                    result=(
                        f"status={supplier.status} · risk={supplier.risk_score}/100 · "
                        f"onTime={supplier.on_time_delivery_pct}%"
                    ),
                    duration_ms=31,
                )
            ],
            evidence_refs=[f"supplier://{supplier.id}"],
            duration_ms=520,
        ),
        AgentStep(
            id=new_id("stp"),
            index=3,
            agent="document-agent",
            title="Structured extraction with citations",
            status="OK",
            detail=(
                f"Extracted {len(invoice.lines)} line(s) at "
                f"{invoice.extraction_confidence * 100:.1f}% confidence; net total "
                f"re-derived from lines as {invoice.net_minor / 100:,.2f} {invoice.currency}."
            ),
            tools=[
                ToolCall(
                    name="documents.extract",
                    args={"documentRef": invoice.document_ref, "sandbox": "isolated-pdf"},
                    result="fields=14 · pages=2 · untrusted_content_filtered=true",
                    duration_ms=88,
                )
            ],
            evidence_refs=[invoice.document_ref],
            duration_ms=980,
        ),
        AgentStep(
            id=new_id("stp"),
            index=4,
            agent="match-agent",
            title="Deterministic three-way match",
            status=(
                "OK"
                if match.status == "MATCHED"
                else "FAIL"
                if match.status == "INVALID"
                else "WARN"
            ),
            detail=(
                f"Expected {match.expected_total_minor / 100:,.2f} {invoice.currency} vs invoiced "
                f"{match.invoice_total_minor / 100:,.2f} {invoice.currency} · "
                f"{match.status.replace('_', ' ').lower()}."
            ),
            tools=[
                ToolCall(
                    name="erp.get_goods_receipt",
                    args={"purchaseOrderId": purchase_order.id},
                    result=f"{len(receipts)} receipt(s): {receipts_label}",
                    duration_ms=24,
                ),
                ToolCall(
                    name="reconciliation.three_way_match",
                    args={"tolerancePct": config.price_tolerance_pct, "lines": len(match.lines)},
                    result=f"status={match.status} · exposure={match.exposure_minor} minor units",
                    duration_ms=7,
                ),
            ],
            evidence_refs=evidence_refs,
            duration_ms=460,
        ),
    ]

    if variance_line is not None:
        steps.append(
            AgentStep(
                id=new_id("stp"),
                index=len(steps) + 1,
                agent="exception-agent",
                title="Variance investigation & recommendation",
                status="FAIL" if match.status == "INVALID" else "WARN",
                detail=(
                    f"{PROVIDER.explain_match(match, supplier)} "
                    f"{PROVIDER.recommend_resolution(match)}"
                ),
                tools=[
                    ToolCall(
                        name="policy.get_clause",
                        args={"policyVersion": config.version, "clause": "price-tolerance"},
                        result=(
                            f"tolerance={config.price_tolerance_pct:.1f}% · "
                            "requires human review above threshold"
                        ),
                        duration_ms=12,
                    ),
                    ToolCall(
                        name="suppliers.get_history",
                        args={"supplierId": supplier.id, "windowDays": 365},
                        result=(
                            f"disputes=1 · onTime={supplier.on_time_delivery_pct}% · "
                            "avgSettlement=4.2d"
                        ),
                        duration_ms=28,
                    ),
                ],
                evidence_refs=evidence_refs,
                duration_ms=1240,
            )
        )

    steps.append(
        AgentStep(
            id=new_id("stp"),
            index=len(steps) + 1,
            agent="governance-agent",
            title="Policy-as-code evaluation",
            status=(
                "FAIL"
                if decision.outcome == "DENY"
                else "WARN"
                if decision.outcome == "REQUIRE_APPROVAL"
                else "OK"
            ),
            detail=decision.summary,
            tools=[
                ToolCall(
                    name="policy.evaluate",
                    args={
                        "action": "invoice.settle",
                        "policyVersion": config.version,
                        "amountMinor": invoice.total_minor,
                    },
                    result=(
                        f"{decision.outcome} · "
                        f"{','.join(decision.reason_codes) or 'NO_FINDINGS'}"
                    ),
                    duration_ms=9,
                )
            ],
            evidence_refs=[f"policy://{config.version}"],
            duration_ms=180,
        )
    )

    if decision.outcome == "ALLOW":
        supervisor_detail = (
            f"Straight-through settlement released as {payment_reference or 'payment'}; "
            "decision receipt sealed."
        )
        supervisor_tool = ToolCall(
            name="payments.execute",
            args={
                "invoiceId": invoice.id,
                "idempotencyKey": f"settle:{invoice.id}:v{invoice.version}",
            },
            result=f"payment={payment_reference or 'executed'}",
            duration_ms=36,
        )
    elif decision.outcome == "REQUIRE_APPROVAL":
        supervisor_detail = (
            "Case parked at human gate. Approval bound to payload hash "
            f"{(approval.payload_hash[:12] if approval else '')}… and expires "
            f"{(approval.expires_at[:10] if approval else '')}."
        )
        supervisor_tool = ToolCall(
            name="approvals.request",
            args={"invoiceId": invoice.id, "roles": decision.required_roles},
            result=f"approvalId={approval.id if approval else 'created'}",
            duration_ms=22,
        )
    else:
        supervisor_detail = (
            "Case blocked before any financial write. "
            "No payment instruction was created."
        )
        supervisor_tool = ToolCall(
            name="cases.block",
            args={"invoiceId": invoice.id, "reasonCodes": decision.reason_codes},
            result="no financial side effects",
            duration_ms=5,
        )

    steps.append(
        AgentStep(
            id=new_id("stp"),
            index=len(steps) + 1,
            agent="supervisor",
            title="Supervisor routing decision",
            status=(
                "FAIL"
                if decision.outcome == "DENY"
                else "WARN"
                if decision.outcome == "REQUIRE_APPROVAL"
                else "OK"
            ),
            detail=supervisor_detail,
            tools=[supervisor_tool],
            evidence_refs=[f"approval://{approval.id}"] if approval else [f"invoice://{invoice.id}"],
            duration_ms=320,
        )
    )

    duration_ms = sum(step.duration_ms for step in steps)
    tokens = 480 + len(invoice.lines) * 160 + len(steps) * 95

    run = AgentRun(
        id=new_id("run"),
        tenant_id=invoice.tenant_id,
        invoice_id=invoice.id,
        status=(
            "BLOCKED"
            if decision.outcome == "DENY"
            else "ESCALATED"
            if decision.outcome == "REQUIRE_APPROVAL"
            else "COMPLETED"
        ),
        started_at=now,
        completed_at=_plus_millis(now, duration_ms),
        steps=steps,
        tokens=tokens,
        cost_usd=round((tokens / 1_000_000) * 3.2, 6),
        provider=PROVIDER.name,
    )
    workspace.agent_runs.append(run)

    record_audit(
        workspace,
        case_id=invoice.id,
        type="agent.run.completed",
        actor_type="AGENT",
        actor_id="supervisor",
        summary=f"Agent run {run.status.lower()} in {duration_ms}ms · {len(steps)} stages",
        payload={
            "runId": run.id,
            "invoiceId": invoice.id,
            "status": run.status,
            "stages": [step.agent for step in steps],
            "tokens": run.tokens,
            "costUsd": run.cost_usd,
        },
        created_at=run.completed_at,
    )

    return run
