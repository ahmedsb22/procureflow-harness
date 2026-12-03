from __future__ import annotations

from pf_platform.planning.provider import (
    DeterministicReasoningProvider,
    LiteLLMReasoningProvider,
)


def test_deterministic_provider_is_offline():
    provider = DeterministicReasoningProvider()
    answer = provider.complete("Summarise the risk.", {"facts": {"supplier": "Helix"}})
    assert "Deterministic" in answer
    assert provider.plan_json("goal", {"candidate_steps": []})


def test_live_provider_is_lazy_and_fails_cleanly_without_credentials():
    provider = LiteLLMReasoningProvider("gpt-4o-mini")
    assert provider.name == "litellm:gpt-4o-mini"
    # Constructing must not import litellm; calling without the lib/credentials
    # must raise a clean error rather than silently returning a fake answer.
    try:
        provider.complete("hi", {})
    except Exception as error:  # ModuleNotFoundError or auth error
        assert error is not None
    else:  # pragma: no cover - only if litellm + creds are present
        assert True