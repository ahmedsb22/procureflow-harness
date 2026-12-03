"""Capability registry: which tools each agent may and may not call."""

from __future__ import annotations

CAPABILITIES: list[dict] = [
    {
        "agent": "triage-agent",
        "purpose": "Classify the inbound document and attach tenant scope.",
        "allowedTools": ["documents.classify", "cases.get"],
        "forbiddenTools": ["payments.execute", "approvals.decide"],
    },
    {
        "agent": "supplier-agent",
        "purpose": "Verify KYB, sanctions, contract validity and supplier risk.",
        "allowedTools": ["suppliers.get_profile", "suppliers.get_history"],
        "forbiddenTools": ["payments.execute", "suppliers.update_bank_account"],
    },
    {
        "agent": "document-agent",
        "purpose": "Extract structured fields with page-level citations.",
        "allowedTools": ["documents.extract", "documents.get_page"],
        "forbiddenTools": ["payments.execute", "approvals.decide"],
    },
    {
        "agent": "match-agent",
        "purpose": "Run the deterministic three-way match. No model arithmetic.",
        "allowedTools": ["erp.get_goods_receipt", "reconciliation.three_way_match"],
        "forbiddenTools": ["payments.execute", "reconciliation.override"],
    },
    {
        "agent": "exception-agent",
        "purpose": "Explain variances and draft a resolution recommendation.",
        "allowedTools": ["policy.get_clause", "suppliers.get_history", "documents.get_page"],
        "forbiddenTools": ["payments.execute", "policy.override", "approvals.decide"],
    },
    {
        "agent": "governance-agent",
        "purpose": "Evaluate versioned policy and open a human gate when required.",
        "allowedTools": ["policy.evaluate", "approvals.request"],
        "forbiddenTools": ["payments.execute", "approvals.decide"],
    },
    {
        "agent": "supervisor",
        "purpose": "Route the case and release settlement only on ALLOW.",
        "allowedTools": ["payments.execute", "approvals.request", "cases.block"],
        "forbiddenTools": ["approvals.decide", "policy.override", "audit.delete"],
    },
]


def capability_registry() -> list[dict]:
    return CAPABILITIES
