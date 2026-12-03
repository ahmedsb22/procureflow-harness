from __future__ import annotations

from pf_platform.planning.loop import Observation, PlanStep, run_cyclic


class _TriagePlanner:
    """A cyclic planner: it only decides to block *after* seeing the supplier."""

    def initial_plan(self, goal, context):
        return [PlanStep("s1", "get_supplier", {"supplier_id": "sup_vertex"})]

    def replan(self, goal, context, observations):
        if any(o.output.startswith("status=PENDING_COMPLIANCE") for o in observations):
            if not any(o.step_id == "block" for o in observations):
                return [PlanStep("block", "block_supplier", {"reason": "compliance"})]
            return []
        if not observations:
            return [PlanStep("s1", "get_supplier", {"supplier_id": "sup_vertex"})]
        return []

    def is_done(self, goal, context, observations):
        return any(o.step_id == "block" for o in observations)


def test_cyclic_planning_reacts_to_observation():
    tools = {
        "get_supplier": lambda supplier_id: "status=PENDING_COMPLIANCE",
        "block_supplier": lambda reason: f"blocked:{reason}",
    }
    result = run_cyclic(_TriagePlanner(), tools, "assess supplier")
    assert result.done is True
    assert result.reason == "goal_satisfied"
    assert result.iterations == 2
    assert result.observations[-1].output == "blocked:compliance"


def test_loop_guard_bounds_runaway_planner():
    class _Loop:
        def initial_plan(self, goal, context):
            return [PlanStep("x", "spin")]

        def replan(self, goal, context, observations):
            return [PlanStep("x", "spin")]

        def is_done(self, goal, context, observations):
            return False

    result = run_cyclic(_Loop(), {"spin": lambda: "tick"}, "never", max_iterations=4)
    assert result.done is False
    assert result.reason == "budget_exhausted"
    assert result.iterations == 4


def test_unknown_tool_is_observation_not_crash():
    planner = _TriagePlanner()
    result = run_cyclic(planner, {}, "assess")
    # get_supplier is missing -> error observation, planner then stops (no PENDING seen)
    assert result.done is False
    assert result.observations[0].output.startswith("ERROR: unknown tool")


def test_tool_failure_is_data():
    def boom():
        raise ValueError("bad")

    class _P:
        def initial_plan(self, goal, context):
            return [PlanStep("1", "boom")]

        def replan(self, goal, context, observations):
            return []

        def is_done(self, goal, context, observations):
            return False

    result = run_cyclic(_P(), {"boom": boom}, "g")
    assert "ValueError" in result.observations[0].output
    assert isinstance(result.observations[0], Observation)