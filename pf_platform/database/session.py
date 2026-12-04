"""Engine and session configuration.

SQLite is the zero-setup default; PostgreSQL is the deployment target. The
engine is created once per process and sessions are short-lived units of work.
"""

from __future__ import annotations

import os
from collections.abc import Iterator

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./.data/procureflow.db"
    procureflow_env: str = "development"
    procureflow_cors_origins: str = "http://localhost:3000,http://localhost:3001"
    procureflow_require_auth: bool = False
    procureflow_api_token: str = "change-me-in-production"
    procureflow_auth_mode: str = "demo"
    procureflow_oidc_secret: str = "dev-secret"
    opa_url: str = ""
    opa_policy_path: str = "procureflow/decision"
    temporal_host: str = "localhost:7233"
    temporal_namespace: str = "default"
    temporal_task_queue: str = "procureflow-p2p"

    @property
    def cors_origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.procureflow_cors_origins.split(",")
            if origin.strip()
        ]


settings = Settings()


def build_engine(url: str | None = None) -> Engine:
    target = url or settings.database_url
    if target.startswith("sqlite:///") and ":memory:" not in target:
        os.makedirs(os.path.dirname(target.removeprefix("sqlite:///")) or ".", exist_ok=True)
    kwargs: dict = {"pool_pre_ping": True, "future": True}
    if target.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if target in {"sqlite://", "sqlite:///:memory:"}:
            kwargs["poolclass"] = StaticPool
    return create_engine(target, **kwargs)


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False, class_=Session)


def get_session() -> Iterator[Session]:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
