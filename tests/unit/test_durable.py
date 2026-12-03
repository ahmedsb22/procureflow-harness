from __future__ import annotations

import pytest

from pf_platform.durable.journal import Activity, DurableEngine


def test_resume_skips_completed_activities_and_side_effects_run_once():
    calls = {"a": 0, "b": 0, "c": 0}
    state = {"b_failed": False}

    def a():
        calls["a"] += 1
        return "A"

    def b():
        calls["b"] += 1
        if not state["b_failed"]:
            state["b_failed"] = True
            raise RuntimeError("transient")
        return "B"

    def c():
        calls["c"] += 1
        return "C"

    activities = [Activity("a", a), Activity("b", b), Activity("c", c)]
    engine = DurableEngine()

    with pytest.raises(RuntimeError):
        engine.execute("run-1", activities)

    results = engine.execute("run-1", activities)  # resume

    assert results == {"a": "A", "b": "B", "c": "C"}
    assert calls == {"a": 1, "b": 2, "c": 1}  # a and c ran exactly once


def test_fork_and_replay_time_travel():
    engine = DurableEngine()
    activities = [
        Activity("a", lambda: "A"),
        Activity("b", lambda: "B"),
        Activity("c", lambda: "C"),
    ]
    engine.execute("run-1", activities)

    a_completed_seq = next(
        e.seq for e in engine.history("run-1") if e.kind == "activity.completed" and e.name == "a"
    )
    forked = engine.fork("run-1", a_completed_seq)

    assert engine.replay(forked) == {"a": "A"}
    assert engine.replay("run-1") == {"a": "A", "b": "B", "c": "C"}


def test_journal_roundtrip_preserves_replay():
    engine = DurableEngine()
    engine.execute("run-1", [Activity("a", lambda: 1), Activity("b", lambda: 2)])
    restored = DurableEngine.from_dict(engine.to_dict())
    assert restored.replay("run-1") == {"a": 1, "b": 2}
    assert restored.history("run-1") == engine.history("run-1")