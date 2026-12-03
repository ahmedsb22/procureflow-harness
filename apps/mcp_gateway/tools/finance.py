"""Finance MCP tools.

`request_finance_approval` is read-only: it surfaces the pending, payload-bound
approval that the governed pipeline already created for an invoice. It never
approves, never releases funds and never mints a fresh approval. The maker-checker
decision stays behind the human gate in the approval center.
"""

from __future__ import annotations

from typing import Any

from apps.mcp_gateway.schemas import RequestFinanceApprovalArgs
from domain.shared.errors import ConflictError, NotFoundError
from domain.shared.model import Workspace


def request_finance_approval(
    workspace: Workspace, args: RequestFinanceApprovalArgs
) -> dict[str, Any]:
    invoice = workspace.invoice(args.invoice_id)
    if invoice is None:
        raise NotFoundError("INVOICE_NOT_FOUND", f"Invoice '{args.invoice_id}' was not found")

    approval = next(
        (
            entry
            for entry in workspace.approvals
            if entry.invoice_id == invoice.id and entry.status == "PENDING"
        ),
        None,
    )
    if approval is None:
        raise ConflictError(
            "APPROVAL_NOT_PENDING",
            f"Invoice '{invoice.number}' has no pending approval to surface",
        )

    return {
        "approvalId": approval.id,
        "invoiceId": invoice.id,
        "invoiceNumber": invoice.number,
        "status": approval.status,
        "requiredRoles": approval.required_roles,
        "amountMinor": approval.amount_minor,
        "currency": approval.currency,
        "payloadHash": approval.payload_hash,
        "policyVersion": approval.policy_version,
        "expiresAt": approval.expires_at,
    }