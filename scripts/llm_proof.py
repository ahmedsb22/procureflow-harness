"""Prove the live-LLM provider boundary.

Usage:
    set PROCUREFLOW_LLM_MODEL=gpt-4o-mini
    set OPENAI_API_KEY=...
    python scripts/llm_proof.py

If a model + credentials are configured, the live provider is called. Otherwise
the deterministic offline provider is used and the script says so. The rest of the
system (orchestration, guardrails, settlement) is identical either way.
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from pf_platform.planning.provider import (  # noqa: E402
    DeterministicReasoningProvider,
    LiteLLMReasoningProvider,
)

CONTEXT = {"facts": {"supplier": "Helix", "status": "APPROVED", "exposureMinor": 140000}}


def main() -> int:
    model = os.getenv("PROCUREFLOW_LLM_MODEL")
    if model:
        provider = LiteLLMReasoningProvider(model)
        try:
            answer = provider.complete(
                "Summarise the procurement risk in one sentence.", CONTEXT
            )
            print(f"[live] {provider.name}: {answer}")
            return 0
        except Exception as error:  # missing lib or credentials
            print(f"[warn] live provider unavailable ({type(error).__name__}); using offline")

    provider = DeterministicReasoningProvider()
    print(f"[offline] {provider.name}: {provider.complete('Summarise the risk.', CONTEXT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())