"""A2A client: discover a peer's capability card and send a task envelope.

Uses `httpx` when available (the dev dependency) and falls back to the standard
library otherwise, so the client has no hard third-party requirement. The client
never trusts the peer response blindly: callers validate the returned `A2AMessage`
and its payload through the governance boundary.
"""

from __future__ import annotations

import json
import urllib.request
from typing import Any

from pf_platform.a2a.envelope import A2AMessage, AgentCard


class A2AClient:
    def __init__(self, base_url: str, *, timeout: float = 5.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def _post(self, path: str, body: dict) -> dict:
        data = json.dumps(body).encode("utf-8")
        request = urllib.request.Request(
            f"{self.base_url}{path}", data=data, headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:  # noqa: S310
            return json.loads(response.read().decode("utf-8"))

    def discover(self) -> AgentCard:
        with urllib.request.urlopen(  # noqa: S310
            f"{self.base_url}/.well-known/agent.json", timeout=self.timeout
        ) as response:
            return AgentCard(**json.loads(response.read().decode("utf-8")))

    def send(self, message: A2AMessage) -> A2AMessage:
        payload: dict[str, Any] = self._post("/a2a/message", message.model_dump())
        return A2AMessage(**payload)