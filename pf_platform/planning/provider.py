"""Reasoning provider boundary.

The rest of the system depends on this interface, never on a specific model. The
shipped default is deterministic and offline so demos, tests and evaluations are
reproducible without secrets. A production adapter (LiteLLM, PydanticAI, a vendor
SDK) implements the same two methods and can be swapped in without touching the
planning loop or the guardrails.

Security note: provider output is *untrusted*. Callers must schema-validate any
structured plan before executing it (see `planning.loop`).
"""

from __future__ import annotations

from typing import Protocol


class ReasoningProvider(Protocol):
    name: str

    def complete(self, prompt: str, context: dict) -> str:
        """Return a free-form completion (narrative, explanation)."""

    def plan_json(self, goal: str, context: dict) -> str:
        """Return a JSON-encoded plan the caller will validate."""


class DeterministicReasoningProvider:
    """Offline, reproducible provider used by the reference build and tests."""

    name = "deterministic"

    def complete(self, prompt: str, context: dict) -> str:
        facts = context.get("facts", {})
        if isinstance(facts, dict) and facts:
            rendered = ", ".join(f"{key}={value}" for key, value in facts.items())
            return f"Deterministic assessment over {len(facts)} fact(s): {rendered}."
        return "Deterministic assessment: no additional facts supplied."

    def plan_json(self, goal: str, context: dict) -> str:
        import json

        steps = context.get("candidate_steps", [])
        return json.dumps({"goal": goal, "steps": steps})


class LiteLLMReasoningProvider:
    """Optional live provider. Requires `litellm` and credentials at runtime.

    It is never exercised by the offline test suite; it exists so a model swap is
    a one-line change at the composition root.
    """

    def __init__(self, model: str) -> None:
        self.name = f"litellm:{model}"
        self._model = model

    def _call(self, prompt: str, context: dict) -> str:
        import litellm  # imported lazily so the offline build has no hard dependency

        response = litellm.completion(
            model=self._model,
            messages=[
                {"role": "system", "content": "You are a terse planning engine."},
                {"role": "user", "content": f"{prompt}\n\nContext: {context}"},
            ],
        )
        return response.choices[0].message.content or ""

    def complete(self, prompt: str, context: dict) -> str:
        return self._call(prompt, context)

    def plan_json(self, goal: str, context: dict) -> str:
        return self._call(f"Produce a JSON plan for goal: {goal}", context)