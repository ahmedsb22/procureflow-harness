"""The only path that writes a payment.

Settlement is idempotent on `settle:<invoiceId>:v<invoiceVersion>`: retries,
duplicate events and worker recovery return the existing payment instead of
moving money twice.
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.approvals.domain.binding import invoice_fingerprint
from domain.compliance.application.audit_log import record_audit
from domain.shared.ids import new_id
from domain.shared.model import Invoice, Payment, Workspace


@dataclass(slots=True)
class SettlementResult:
    payment: Payment
    idempotent_replay: bool


def settle_invoice(
    workspace: Workspace,
    invoice: Invoice,
    *,
    actor_id: str,
    now: str,
    approval_id: str | None = None,
    run_id: str | None = None,
) -> SettlementResult:
    idempotency_key = f"settle:{invoice.id}:v{invoice.version}"
    for payment in workspace.payments:
        if payment.idempotency_key == idempotency_key:
            invoice.status = "PAID"
            return SettlementResult(payment=payment, idempotent_replay=True)

    reference_suffix = invoice.number[4:] if invoice.number.startswith("INV-") else invoice.number
    payment = Payment(
        id=new_id("pay"),
        tenant_id=invoice.tenant_id,
        invoice_id=invoice.id,
        approval_id=approval_id,
        amount_minor=invoice.total_minor,
        currency=invoice.currency,
        reference=f"PAY-{reference_suffix}-{len(workspace.payments) + 1}",
        idempotency_key=idempotency_key,
        status="EXECUTED",
        executed_at=now,
    )
    workspace.payments.append(payment)
    invoice.status = "PAID"

    record_audit(
        workspace,
        case_id=invoice.id,
        type="payment.executed",
        actor_type="SYSTEM",
        actor_id="settlement-service",
        summary=f"Settlement executed · {payment.reference}",
        payload={
            "invoiceId": invoice.id,
            "invoiceNumber": invoice.number,
            "paymentId": payment.id,
            "amountMinor": payment.amount_minor,
            "currency": payment.currency,
            "approvalId": approval_id,
            "idempotencyKey": idempotency_key,
        },
        created_at=now,
    )

    record_audit(
        workspace,
        case_id=invoice.id,
        type="decision.receipt",
        actor_type="SYSTEM",
        actor_id="receipt-service",
        summary=f"Decision receipt sealed for {invoice.number}",
        payload={
            "invoiceId": invoice.id,
            "invoiceVersion": invoice.version,
            "invoiceHash": invoice_fingerprint(invoice),
            "supplierId": invoice.supplier_id,
            "purchaseOrderId": invoice.po_id,
            "matchStatus": invoice.match.status if invoice.match else "UNKNOWN",
            "expectedMinor": invoice.match.expected_total_minor if invoice.match else None,
            "exposureMinor": invoice.match.exposure_minor if invoice.match else None,
            "policyVersion": invoice.policy.policy_version if invoice.policy else None,
            "policyOutcome": invoice.policy.outcome if invoice.policy else None,
            "reasonCodes": invoice.policy.reason_codes if invoice.policy else [],
            "approvalId": approval_id,
            "paymentId": payment.id,
            "agentRunId": run_id,
        },
        created_at=now,
    )

    return SettlementResult(payment=payment, idempotent_replay=False)
