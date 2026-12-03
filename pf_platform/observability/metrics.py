"""Minimal Prometheus-style metrics registry (offline, zero-dependency).

Production pipes these to Prometheus via the OpenTelemetry collector; the text
exposition format is identical, so the `/metrics` endpoint stays the same.
"""

from __future__ import annotations


class Metrics:
    def __init__(self) -> None:
        self._counters: dict[str, float] = {}

    def inc(self, name: str, value: float = 1.0) -> None:
        self._counters[name] = self._counters.get(name, 0.0) + value

    def render(self) -> str:
        lines = [
            "# HELP procureflow_counters Application counters",
            "# TYPE procureflow_counters counter",
        ]
        for name, value in sorted(self._counters.items()):
            lines.append(f"procureflow_counters{{name=\"{name}\"}} {value}")
        return "\n".join(lines) + "\n"


metrics = Metrics()