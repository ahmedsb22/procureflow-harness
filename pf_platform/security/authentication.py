"""Principal resolution.

The reference deployment resolves the seeded demo principal. When
`PROCUREFLOW_REQUIRE_AUTH=true`, callers must present the static service token;
the Keycloak/OIDC adapter replaces this function without touching routers.
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.shared.errors import ForbiddenError
from domain.shared.model import Workspace
from pf_platform.database.session import settings


@dataclass(slots=True)
class Principal:
    id: str
    name: str
    email: str
    roles: list[str]

    @property
    def actor(self) -> str:
        return f"{self.name} <{self.email}>"


def resolve_principal(workspace: Workspace, authorization: str | None) -> Principal:
    if settings.procureflow_auth_mode == "oidc":
        from pf_platform.security.oidc import OIDCPrincipalResolver

        resolver = OIDCPrincipalResolver(
            settings.procureflow_oidc_secret,
            require_auth=True,
        )
        return resolver.resolve(workspace, authorization)

    if settings.procureflow_require_auth:
        expected = f"Bearer {settings.procureflow_api_token}"
        if authorization != expected:
            raise ForbiddenError("UNAUTHENTICATED", "A valid service token is required")

    demo = workspace.tenant.demo_user
    return Principal(
        id=demo["id"],
        name=demo["name"],
        email=demo["email"],
        roles=list(demo["roles"]),
    )
