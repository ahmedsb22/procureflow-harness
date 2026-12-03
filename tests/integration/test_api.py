from __future__ import annotations


def test_health_and_workspace_snapshot(api) -> None:
    assert api.get("/health").json()["status"] == "ok"
    snapshot = api.get("/api/v1/workspace")
    assert snapshot.status_code == 200
    body = snapshot.json()
    assert body["schemaVersion"] == 1
    assert len(body["invoices"]) == 6
    assert body["tenant"]["slug"] == "northwind"
    assert body["tenant"]["demoUser"]["roles"] == ["FINANCE_MANAGER", "PROCUREMENT_ADMIN"]
    assert len(body["auditEvents"]) == 26
    flagship = next(i for i in body["invoices"] if i["number"] == "INV-2026-8852")
    assert flagship["status"] == "PENDING_APPROVAL"
    assert flagship["match"]["exposureMinor"] == 140_000
    assert flagship["policy"]["outcome"] == "REQUIRE_APPROVAL"


def test_invalid_payload_is_rejected(api) -> None:
    response = api.post("/api/v1/invoices", json={"supplier_id": "sup_helix"})
    assert response.status_code == 422


def test_unknown_po_line_is_rejected(api) -> None:
    response = api.post(
        "/api/v1/invoices",
        json={
            "supplier_id": "sup_helix",
            "po_id": "po_0142",
            "number": "INV-TEST-0001",
            "lines": [{"po_line_id": "does_not_exist", "quantity": 1, "unit_price_minor": 100}],
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "UNKNOWN_PO_LINE"


def test_variance_case_requires_approval_then_settles_once(api) -> None:
    created = api.post(
        "/api/v1/invoices",
        json={
            "supplier_id": "sup_helix",
            "po_id": "po_0142",
            "number": "INV-E2E-9001",
            "tax_rate_pct": 19,
            "lines": [
                {"po_line_id": "pol_220", "quantity": 200, "unit_price_minor": 5000},
                {"po_line_id": "pol_sk", "quantity": 250, "unit_price_minor": 1000},
            ],
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["status"] == "PENDING_APPROVAL"
    assert body["policyOutcome"] == "REQUIRE_APPROVAL"
    assert body["matchStatus"] == "PRICE_AND_QUANTITY_VARIANCE"
    approval_id = body["approvalId"]
    assert approval_id

    approved = api.post(
        f"/api/v1/approvals/{approval_id}/decide",
        json={"decision": "APPROVED", "comment": "Credit note received"},
    )
    assert approved.status_code == 200, approved.text
    decision = approved.json()
    assert decision["approvalStatus"] == "APPROVED"
    assert decision["invoiceStatus"] == "PAID"
    assert decision["paymentReference"]

    replay = api.post(
        f"/api/v1/approvals/{approval_id}/decide",
        json={"decision": "APPROVED"},
    )
    assert replay.status_code == 409
    assert replay.json()["code"] == "APPROVAL_NOT_PENDING"

    payments = api.get(f"/api/v1/invoices/{body['invoiceId']}")
    assert payments.json()["status"] == "PAID"


def test_duplicate_invoice_is_blocked(api) -> None:
    response = api.post(
        "/api/v1/invoices",
        json={
            "supplier_id": "sup_apex",
            "po_id": "po_0149",
            "number": "INV-2026-8834",
            "lines": [{"po_line_id": "pol_ax", "quantity": 500, "unit_price_minor": 1800}],
        },
    )
    assert response.status_code == 201
    assert response.json()["status"] == "BLOCKED"
    assert response.json()["policyOutcome"] == "DENY"


def test_audit_chain_verifies_after_mutations(api) -> None:
    verification = api.post("/api/v1/audit/verify")
    assert verification.status_code == 200
    assert verification.json()["valid"] is True
    assert verification.json()["checked"] == 26


def test_policy_simulation_is_read_only(api) -> None:
    snapshot = api.get("/api/v1/workspace").json()
    flagship = next(i for i in snapshot["invoices"] if i["number"] == "INV-2026-8852")
    response = api.post(
        "/api/v1/policies/simulate",
        json={"invoice_id": flagship["id"], "amount_minor": 30_000_000},
    )
    assert response.status_code == 200
    decision = response.json()["decision"]
    assert decision["outcome"] == "REQUIRE_APPROVAL"
    assert "EXEC_APPROVAL_THRESHOLD_EXCEEDED" in decision["reasonCodes"]
    after = api.get("/api/v1/workspace").json()
    assert len(after["approvals"]) == len(snapshot["approvals"])


def test_reset_restores_seed(api) -> None:
    api.post("/api/v1/demo/reset")
    snapshot = api.get("/api/v1/workspace").json()
    assert len(snapshot["invoices"]) == 6
    assert len(snapshot["payments"]) == 2
