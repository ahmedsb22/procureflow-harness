"""In-memory fake ERPNext used as a transport in offline tests.

It mimics the narrow slice of the Frappe REST API the adapter uses, so the real
`ERPNextClient` code path is exercised without a network or a live ERP.
"""

from __future__ import annotations

from typing import Any


class FakeERPNext:
    def __init__(self) -> None:
        self.purchase_orders: dict[str, dict] = {}
        self.goods_receipts: list[dict] = []
        self._seq = 0

    def handle(self, method: str, path: str, body: dict | None) -> dict:
        if method == "GET" and path.startswith("/api/resource/Purchase Order/"):
            po_id = path.rsplit("/", 1)[-1]
            if po_id not in self.purchase_orders:
                raise KeyError(po_id)
            return self.purchase_orders[po_id]
        if method == "GET" and path.startswith("/api/resource/Goods Receipt"):
            return {"data": list(self.goods_receipts)}
        if method == "POST" and path == "/api/resource/Purchase Order":
            self._seq += 1
            doc = {"name": f"PUR-ORD-{self._seq:04d}", **(body or {})}
            self.purchase_orders[doc["name"]] = doc
            return doc
        raise KeyError(f"Unsupported {method} {path}")

    def add_purchase_order(self, po_id: str, doc: dict[str, Any]) -> None:
        self.purchase_orders[po_id] = doc

    def add_goods_receipt(self, po_id: str, doc: dict[str, Any]) -> None:
        self.goods_receipts.append({"purchase_order": po_id, **doc})