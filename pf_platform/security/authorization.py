"""Role-based authorization for financial actions."""

from __future__ import annotations

from domain.shared.errors import ForbiddenError
from pf_platform.security.authentication import Principal


def has_any_role(principal: Principal, required_roles: list[str]) -> bool:
    return any(role in principal.roles for role in required_roles)


def require_any_role(principal: Principal, required_roles: list[str]) -> None:
    if not has_any_role(principal, required_roles):
        raise ForbiddenError(
            "FORBIDDEN",
            f"Your roles ({', '.join(principal.roles)}) cannot authorise "
            f"{', '.join(required_roles)}",
        )
