"""Durable execution with an append-only journal, checkpoint/resume and fork.

This is the offline, dependency-free realisation of durable workflows: every
activity start/completion is journalled, so a crashed run can *resume* at the last
completed step without repeating side effects, and any historical point can be
*forked* to explore an alternative branch (time-travel). Deterministic `replay`
recomputes results from the journal alone.

Production target is Temporal (see docs/COMPLETION_PLAN.md Phase 3); this module
implements the same guarantees behind a small interface so the domain code does
not change when the durable backend is swapped.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from typing import Any

EVENT_STARTED = "activity.started"
EVENT_COMPLETED = "activity.completed"


@dataclass(slots=True)
class JournalEvent:
    seq: int
    run_id: str
    kind: str
    name: str
    payload: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class Activity:
    name: str
    fn: Callable[[], Any]


class DurableEngine:
    def __init__(self) -> None:
        self._events: list[JournalEvent] = []
        self._seq = 0

    # ------------------------------------------------------------- journal
    def _append(
        self, run_id: str, kind: str, name: str, payload: dict | None = None
    ) -> JournalEvent:
        self._seq += 1
        event = JournalEvent(self._seq, run_id, kind, name, payload or {})
        self._events.append(event)
        return event

    def history(self, run_id: str) -> list[JournalEvent]:
        return [event for event in self._events if event.run_id == run_id]

    def _completed(self, run_id: str) -> dict[str, Any]:
        return {
            event.name: event.payload.get("result")
            for event in self._events
            if event.run_id == run_id and event.kind == EVENT_COMPLETED
        }

    # ------------------------------------------------------------- execute
    def execute(self, run_id: str, activities: list[Activity], *, resume: bool = True) -> dict:
        completed = self._completed(run_id) if resume else {}
        results: dict[str, Any] = {}
        for activity in activities:
            if activity.name in completed:
                results[activity.name] = completed[activity.name]
                continue
            self._append(run_id, EVENT_STARTED, activity.name)
            result = activity.fn()
            self._append(run_id, EVENT_COMPLETED, activity.name, {"result": result})
            results[activity.name] = result
        return results

    # ------------------------------------------------------------- time-travel
    def fork(self, run_id: str, at_seq: int) -> str:
        """Branch a new run from the journal prefix ending at `at_seq`."""
        new_run = f"run_{uuid.uuid4().hex[:12]}"
        for event in self._events:
            if event.run_id == run_id and event.seq <= at_seq:
                self._seq += 1
                self._events.append(
                    JournalEvent(
                        self._seq,
                        new_run,
                        event.kind,
                        event.name,
                        dict(event.payload),
                    )
                )
        return new_run

    def replay(self, run_id: str) -> dict[str, Any]:
        """Deterministically recompute results from completed events only."""
        return self._completed(run_id)

    # ------------------------------------------------------------- durability
    def to_dict(self) -> dict:
        return {"seq": self._seq, "events": [asdict(event) for event in self._events]}

    @classmethod
    def from_dict(cls, payload: dict) -> DurableEngine:
        engine = cls()
        engine._seq = payload["seq"]
        engine._events = [JournalEvent(**event) for event in payload["events"]]
        return engine