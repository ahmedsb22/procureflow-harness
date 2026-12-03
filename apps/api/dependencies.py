"""FastAPI dependencies."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from pf_platform.database.repositories import WorkspaceRepository
from pf_platform.database.session import get_session
from pf_platform.security.authentication import Principal, resolve_principal


def repository(session: Session = Depends(get_session)) -> WorkspaceRepository:
    return WorkspaceRepository(session)


@dataclass(slots=True)
class RequestContext:
    repository: WorkspaceRepository
    principal: Principal


def context(
    repo: WorkspaceRepository = Depends(repository),
    authorization: str | None = Header(default=None),
) -> Iterator[RequestContext]:
    workspace = repo.load()
    yield RequestContext(
        repository=repo,
        principal=resolve_principal(workspace, authorization),
    )
