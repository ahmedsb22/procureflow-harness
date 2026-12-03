from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

_TMP = Path(tempfile.mkdtemp(prefix="procureflow-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["PROCUREFLOW_REQUIRE_AUTH"] = "false"
os.environ["PROCUREFLOW_ENV"] = "test"


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from apps.api.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def api(client):
    client.post("/api/v1/demo/reset")
    return client
