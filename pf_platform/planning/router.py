"""Model routing: pick a provider tier per task, or none for deterministic work.

Routing is a deployment concern, not a domain one: the same planner loop runs
regardless of which provider is selected. Reconciliation is always `none` — no
model touches the money math.
"""

from __future__ import annotations

from pf_platform.planning.provider import ReasoningProvider


class ModelRouter:
    TASK_TIERS = {
        "document_classification": "fast",
        "invoice_extraction": "strong",
        "contract_analysis": "reasoning",
        "supplier_investigation": "balanced",
        "reconciliation": "none",
    }

    def __init__(self, providers: dict[str, ReasoningProvider], default: ReasoningProvider) -> None:
        self.providers = providers
        self.default = default

    def select(self, task: str) -> ReasoningProvider | None:
        tier = self.TASK_TIERS.get(task, "balanced")
        if tier == "none":
            return None
        return self.providers.get(tier, self.default)