"""Environment doctor: report which production backends are reachable.

Run:  python scripts/doctor.py
Exit code is always 0 — this is a report, not a gate.
"""

from __future__ import annotations

import os
import socket

TARGETS = {
    "postgres": ("localhost", 5432),
    "redis": ("localhost", 6379),
    "rabbitmq": ("localhost", 5672),
    "temporal": ("localhost", 7233),
    "opa": ("localhost", 8181),
    "keycloak": ("localhost", 8080),
}

CONFIG = {
    "DATABASE_URL": os.getenv("DATABASE_URL", "sqlite (offline default)"),
    "PROCUREFLOW_LLM_MODEL": os.getenv("PROCUREFLOW_LLM_MODEL", "(unset -> deterministic)"),
    "ERPNEXT_URL": os.getenv("ERPNEXT_URL", "(unset -> no live ERP)"),
    "OPA_URL": os.getenv("OPA_URL", "(unset)"),
    "TEMPORAL_HOST": os.getenv("TEMPORAL_HOST", "localhost:7233"),
}


def _probe(host: str, port: int, timeout: float = 0.6) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def main() -> int:
    print("ProcureFlow environment doctor")
    print("=" * 40)
    print("Configuration:")
    for key, value in CONFIG.items():
        print(f"  {key:24} = {value}")
    print("\nBackend reachability (localhost):")
    for name, (host, port) in TARGETS.items():
        status = "UP" if _probe(host, port) else "down"
        print(f"  {name:12} {host}:{port:<5} -> {status}")
    print("\nOffline build needs none of these; start them with `docker compose up -d`.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())