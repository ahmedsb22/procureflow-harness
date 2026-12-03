"""Maker-checker execution boundary.

The approver identity is recorded, the payload hash is re-derived from current
invoice state, and expired or invalidated approvals can never execute.
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.accounts_payable.application.settlement import settle_invoice
from domain.approvals.domain.binding import approval_is_expired, approval_matches_invoice
from domain.compliance.application.audit_log import record_audit
from domain.shared.errors import ConflictError, NotFoundError
from domain.shared.model import Approval, Invoice, Payment, Workspace


@dataclass(slots=True)
class DecideApprovalResult:
    approval: Approval
    invoice: Invoice
    payment: Payment | None = None


def decide_approval(
    workspace: Workspace,
    approval_id: str,
    *,
    decision: str,
    actor: str,
    comment: str | None = None,
    now: str,
) -> DecideApprovalResult:
    approval = workspace.approval(approval_id)
    if approval is None:
        raise NotFoundError("APPROVAL_NOT_FOUND", "Approval request not found")
    if approval.status != "PENDING":
        raise ConflictError(
            "APPROVAL_NOT_PENDING",
            f"Approval is already {approval.status.lower()}",
        )

    invoice = workspace.invoice(approval.invoice_id)
    if invoice is None:
        raise NotFoundError("INVOICE_NOT_FOUND", "Invoice not found")

    if approval_is_expired(approval, now):
        approval.status = "EXPIRED"
        record_audit(
            workspace,
            case_id=invoice.id,
            type="approval.expired",
            actor_type="SYSTEM",
            actor_id="approval-service",
            summary=f"Approval {approval.id} expired before a decision",
            payload={
                "approvalId": approval.id,
                "invoiceId": invoice.id,
                "expiresAt": approval.expires_at,
            },
            created_at=now,
        )
        raise ConflictError("APPROVAL_EXPIRED", "Approval request has expired")

    if decision == "REJECTED":
        approval.status = "REJECTED"
        approval.decided_by = actor
        approval.decided_at = now
        approval.comment = comment
        invoice.status = "REJECTED"
        record_audit(
            workspace,
            case_id=invoice.id,
            type="approval.rejected",
            actor_type="HUMAN",
            actor_id=actor,
            summary=f"{actor} rejected settlement of {invoice.number}",
            payload={
                "approvalId": approval.id,
                "invoiceId": invoice.id,
                "payloadHash": approval.payload_hash,
                "comment": comment,
                "decision": decision,
            },
            created_at=now,
        )
        return DecideApprovalResult(approval=approval, invoice=invoice)

    if not approval_matches_invoice(approval, invoice):
        approval.status = "INVALIDATED"
        approval.decided_by = actor
        approval.decided_at = now
        approval.invalidated_reason = (
            "Transaction payload changed after the approval was requested"
        )
        invoice.status = "BLOCKED"
        record_audit(
            workspace,
            case_id=invoice.id,
            type="approval.invalidated",
            actor_type="SYSTEM",
            actor_id="approval-service",
            summary=f"Approval {approval.id} invalidated — bound payload no longer matches",
            payload={
                "approvalId": approval.id,
                "invoiceId": invoice.id,
                "invoiceVersion": invoice.version,
                "expectedHash": approval.payload_hash,
                "observedHash": None,
                "reason": approval.invalidated_reason,
            },
            created_at=now,
        )
        raise ConflictError(
            "APPROVAL_BINDING_INVALIDATED",
            "Approval payload is stale. The transaction changed after approval was "
            "requested; a new approval is required.",
        )

    approval.status = "APPROVED"
    approval.decided_by = actor
    approval.decided_at = now
    approval.comment = comment

    record_audit(
        workspace,
        case_id=invoice.id,
        type="approval.approved",
        actor_type="HUMAN",
        actor_id=actor,
        summary=f"{actor} approved settlement of {invoice.number}",
        payload={
            "approvalId": approval.id,
            "invoiceId": invoice.id,
            "payloadHash": approval.payload_hash,
            "amountMinor": approval.amount_minor,
            "comment": comment,
            "decision": decision,
        },
        created_at=now,
    )

    settlement = settle_invoice(
        workspace,
        invoice,
        approval_id=approval.id,
        actor_id=actor,
        now=now,
    )
    return DecideApprovalResult(
        approval=approval, invoice=invoice, payment=settlement.payment
    )
