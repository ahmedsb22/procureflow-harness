from __future__ import annotations

import pytest

from domain.shared.errors import ForbiddenError
from pf_platform.security.oidc import OIDCPrincipalResolver, issue_token

SECRET = "test-secret"


def test_valid_token_maps_roles():
    claims = {"sub": "u1", "name": "Alice", "email": "a@x", "roles": ["FINANCE_MANAGER"]}
    token = issue_token(claims, SECRET)
    principal = OIDCPrincipalResolver(SECRET).resolve(None, f"Bearer {token}")  # type: ignore[arg-type]
    assert principal.id == "u1"
    assert principal.roles == ["FINANCE_MANAGER"]


def test_invalid_signature_is_rejected():
    token = issue_token({"sub": "u1", "roles": []}, "other-secret")
    with pytest.raises(ForbiddenError) as exc:
        OIDCPrincipalResolver(SECRET).resolve(None, f"Bearer {token}")  # type: ignore[arg-type]
    assert exc.value.code == "INVALID_TOKEN"


def test_missing_token_is_rejected():
    with pytest.raises(ForbiddenError) as exc:
        OIDCPrincipalResolver(SECRET).resolve(None, None)  # type: ignore[arg-type]
    assert exc.value.code == "UNAUTHENTICATED"