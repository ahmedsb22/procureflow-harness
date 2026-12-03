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


class GeminiReasoningProvider:
    """Zero-dependency live provider for Google Gemini (urllib, no litellm).

    Reads `GEMINI_API_KEY` (or `GOOGLE_API_KEY`). Uses the `x-goog-api-key`
    header, which works for both AIza... API keys and OAuth-style tokens.
    """

    def __init__(
        self, model: str = "gemini-1.5-flash", *, api_key: str | None = None, timeout: float = 20.0
    ) -> None:
        import os

        self.name = f"gemini:{model}"
        self._model = model
        self._api_key = api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
        self._timeout = timeout

    def _call(self, prompt: str, context: dict) -> str:
        import json
        import urllib.error
        import urllib.request

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self._model}:generateContent"
        body = json.dumps(
            {"contents": [{"parts": [{"text": f"{prompt}\n\nContext: {context}"}]}]}
        ).encode("utf-8")

        # Try API-key header first, then OAuth Bearer (for AQ./ya29. tokens).
        attempts = [
            {"Content-Type": "application/json", "x-goog-api-key": self._api_key},
            {"Content-Type": "application/json", "Authorization": f"Bearer {self._api_key}"},
        ]
        last_error: Exception | None = None
        for headers in attempts:
            request = urllib.request.Request(url, data=body, headers=headers)  # noqa: S310
            try:
                with urllib.request.urlopen(request, timeout=self._timeout) as response:  # noqa: S310
                    payload = json.loads(response.read().decode("utf-8"))
                candidates = payload.get("candidates", [])
                if not candidates:
                    return ""
                parts = candidates[0].get("content", {}).get("parts", [])
                return "".join(part.get("text", "") for part in parts)
            except urllib.error.HTTPError as error:
                last_error = error
                if error.code not in (401, 403):
                    raise
        raise last_error or RuntimeError("Gemini request failed")

    def complete(self, prompt: str, context: dict) -> str:
        return self._call(prompt, context)

    def plan_json(self, goal: str, context: dict) -> str:
        return self._call(f"Produce a JSON plan for goal: {goal}", context)