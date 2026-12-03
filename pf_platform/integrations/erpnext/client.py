"""ERPNext (Frappe) integration adapter.

A real client for the ERPNext REST API with an injectable transport, so the same
code path runs against a live ERPNext instance or an in-process fake in tests.
Only narrow, read-mostly operations are exposed; a draft PO is non-binding and
never triggers a payment.
"""

from __future__ import annotations

import json
import urllib.request
from collections.abc import Callable
from typing import Any

Transport = Callable[[str, str, dict[str, Any] | None], dict[str, Any]]


class ERPNextClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        api_secret: str,
        *,
        transport: Transport | None = None,
        timeout: float = 10.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._api_secret = api_secret
        self.timeout = timeout
        self._transport: Transport = transport or self._urllib_transport

    def _urllib_transport(self, method: str, path: str, body: dict | None) -> dict:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = urllib.request.Request(  # noqa: S310
            f"{self.base_url}{path}",
            data=data,
            method=method,
            headers={
                "Authorization": f"token {self._api_key}:{self._api_secret}",
                "Content-Type": "application/json",
            },
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:  # noqa: S310
            return json.loads(response.read().decode("utf-8"))

    def get_purchase_order(self, po_id: str) -> dict:
        return self._transport("GET", f"/api/resource/Purchase Order/{po_id}", None)

    def get_goods_receipt(self, po_id: str) -> dict:
        filters = json.dumps([["Purchase Order", "=", po_id]])
        return self._transport("GET", f"/api/resource/Goods Receipt?filters={filters}", None)

    def create_purchase_order_draft(self, payload: dict) -> dict:
        return self._transport("POST", "/api/resource/Purchase Order", payload)