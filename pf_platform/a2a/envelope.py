"""A2A message envelope and agent capability card.

A2A is for *external, independent* agent-to-agent communication (a supplier's
agent, a partner's agent) — never for internal Python function calls. The envelope
is strict and versioned; unknown fields are rejected so a peer cannot smuggle
instructions past the declared contract.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class A2AMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message_id: str = Field(min_length=1, max_length=64)
    correlation_id: str = Field(min_length=1, max_length=64)
    tenant_id: str = Field(min_length=1, max_length=64)
    sender: str = Field(min_length=1, max_length=120)
    recipient: str = Field(min_length=1, max_length=120)
    type: Literal["task", "result", "error"]
    idempotency_key: str = Field(min_length=1, max_length=120)
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: str = Field(min_length=1, max_length=40)


class AgentCard(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    version: str
    endpoint: str
    capabilities: list[str]