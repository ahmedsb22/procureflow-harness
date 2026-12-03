from __future__ import annotations

import pytest

from pf_platform.integrations.erpnext.client import ERPNextClient
from pf_platform.integrations.erpnext.fake import FakeERPNext


def _client(fake: FakeERPNext) -> ERPNextClient:
    return ERPNextClient("http://erpnext.local", "key", "secret", transport=fake.handle)


def test_get_purchase_order_over_adapter():
    fake = FakeERPNext()
    fake.add_purchase_order("PO-1", {"name": "PO-1", "supplier": "Helix", "grand_total": 12000})
    client = _client(fake)

    order = client.get_purchase_order("PO-1")
    assert order["name"] == "PO-1"
    assert order["grand_total"] == 12000


def test_get_goods_receipt_filters_by_po():
    fake = FakeERPNext()
    fake.add_goods_receipt("PO-1", {"name": "GRN-1", "qty": 180})
    client = _client(fake)

    result = client.get_goods_receipt("PO-1")
    assert result["data"][0]["name"] == "GRN-1"


def test_create_draft_po_is_non_binding():
    fake = FakeERPNext()
    client = _client(fake)

    draft = client.create_purchase_order_draft({"supplier": "Helix", "grand_total": 5000})
    assert draft["name"].startswith("PUR-ORD-")
    # A draft is just a record; no financial side effect exists in the adapter.
    assert len(fake.purchase_orders) == 1


def test_unknown_po_raises():
    fake = FakeERPNext()
    client = _client(fake)
    with pytest.raises(KeyError):
        client.get_purchase_order("missing")