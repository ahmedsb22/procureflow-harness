"""Prove the live-LLM provider boundary.

Usage:
    set PROCUREFLOW_LLM_MODEL=gemini/gemini-1.5-flash
    set GEMINI_API_KEY=...
    python scripts/llm_proof.py

If a model + credentials are configured, the live provider is called. Otherwise
the deterministic offline provider is used and the script says so. The rest of the
system (orchestration, guardrails, settlement) is identical either way.
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _load_dotenv() -> None:
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


_load_dotenv()

from pf_platform.planning.provider import (  # noqa: E402
    DeterministicReasoningProvider,
    GeminiReasoningProvider,
    LiteLLMReasoningProvider,
)

CONTEXT = {"facts": {"supplier": "Helix", "status": "APPROVED", "exposureMinor": 140000}}


def _build_provider(model: str):
    if model.startswith("gemini"):
        return GeminiReasoningProvider(model.split("/", 1)[-1])
    return LiteLLMReasoningProvider(model)


def main() -> int:
    model = os.getenv("PROCUREFLOW_LLM_MODEL")
    if model:
        provider = _build_provider(model)
        try:
            answer = provider.complete(
                "Summarise the procurement risk in one sentence.", CONTEXT
            )
            print(f"[live] {provider.name}: {answer.strip() or '(empty response)'}")
            return 0
        except Exception as error:  # missing lib, network or credentials
            print(f"[warn] live provider unavailable ({type(error).__name__}); using offline")

    provider = DeterministicReasoningProvider()
    print(f"[offline] {provider.name}: {provider.complete('Summarise the risk.', CONTEXT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())