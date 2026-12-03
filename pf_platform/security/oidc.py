"""OIDC / Keycloak principal resolution.

Verifies a signed JWT (HS256 for the offline reference; production uses the
Keycloak JWKS) and maps claims to roles. The rest of the system is unchanged: the
same `Principal` reaches the same role checks. Enable with
`PROCUREFLOW_AUTH_MODE=oidc` and `PROCUREFLOW_OIDC_SECRET=...`.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json

from domain.shared.errors import ForbiddenError
from domain.shared.model import Workspace
from pf_platform.security.authentication import Principal


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def issue_token(claims: dict, secret: str) -> str:
    """Mint an HS256 token (used by tests and local Keycloak simulation)."""
    header = {"alg": "HS256", "typ": "JWT"}
    h = _b64url_encode(json.dumps(header, separators=(",", ":")).encode())
    p = _b64url_encode(json.dumps(claims, separators=(",", ":")).encode())
    signing_input = f"{h}.{p}".encode()
    sig = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
    return f"{h}.{p}.{_b64url_encode(sig)}"


def verify_token(token: str, secret: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise ForbiddenError("INVALID_TOKEN", "Malformed token")
    h, p, sig = parts
    expected = hmac.new(secret.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest()
    if not hmac.compare_digest(_b64url_decode(sig), expected):
        raise ForbiddenError("INVALID_TOKEN", "Signature verification failed")
    return json.loads(_b64url_decode(p))


class OIDCPrincipalResolver:
    def __init__(self, secret: str, *, require_auth: bool = True) -> None:
        self.secret = secret
        self.require_auth = require_auth

    def resolve(self, workspace: Workspace, authorization: str | None) -> Principal:
        if self.require_auth and not authorization:
            raise ForbiddenError("UNAUTHENTICATED", "A bearer token is required")
        token = (authorization or "").removeprefix("Bearer ").strip()
        claims = verify_token(token, self.secret)
        roles = [str(role) for role in claims.get("roles", [])]
        return Principal(
            id=str(claims.get("sub", "oidc-user")),
            name=str(claims.get("name", "OIDC User")),
            email=str(claims.get("email", "")),
            roles=roles,
        )