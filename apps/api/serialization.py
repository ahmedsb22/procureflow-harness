"""Workspace projection for the web client.

`/api/v1/workspace` returns the system-of-record snapshot using the camelCase
contract the Next.js UI already speaks (`Database` in `src/domain/model.ts`).
Domain services keep Pythonic snake_case; the conversion happens only here.
"""

from __future__ import annotations

import re
from dataclasses import asdict
from typing import Any

from domain.shared.model import Workspace

_CAMEL_BOUNDARY = re.compile(r"_([a-z0-9])")


def camelize(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            _CAMEL_BOUNDARY.sub(lambda m: m.group(1).upper(), str(key)): camelize(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [camelize(item) for item in value]
    return value


def client_model(value: Any) -> dict[str, Any]:
    """Project a single domain dataclass into the camelCase client contract."""
    return camelize(asdict(value))


def workspace_snapshot(workspace: Workspace) -> dict[str, Any]:
    payload = asdict(workspace)
    analytics = payload["tenant"].pop("analytics", {})
    snapshot = camelize(payload)
    snapshot["analytics"] = analytics
    snapshot["schemaVersion"] = 1
    return snapshot
