"""UTC clock helpers producing the same ISO-8601 shape as JavaScript."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

DAY_MS = 86_400_000
HOUR_MS = 3_600_000


def to_iso(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def now_iso() -> str:
    return to_iso(datetime.now(UTC))


def iso_offset(*, days: float = 0, hours: float = 0) -> str:
    return to_iso(datetime.now(UTC) + timedelta(days=days, hours=hours))


def iso_after(iso_value: str, *, days: float = 0, hours: float = 0) -> str:
    moment = datetime.fromisoformat(iso_value.replace("Z", "+00:00"))
    return to_iso(moment + timedelta(days=days, hours=hours))
