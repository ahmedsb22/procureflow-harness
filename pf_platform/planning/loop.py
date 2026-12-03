"""Cyclic (ReAct-style) planning loop.

A planner proposes steps; the loop executes them as tool calls, appends the
observations, and then *re-plans from what it just learned* — the cycle that lets
an agent revise course when a tool result contradicts the original plan. Two hard
guards keep it safe:

* `max_iterations` bounds the cycle so a model can never loop forever.
* tool outputs are treated as data; the planner must return a schema-valid plan
  (list of `PlanStep`) which the loop validates before dispatch.

The loop is provider-agnostic: pass any `Planner`. The reference build ships a
deterministic planner; an LLM-backed planner implements the same protocol.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(slots=True)
class PlanStep:
    id: str
    action: str
    args: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class Observation:
    step_id: str
    output: str


@dataclass(slots=True)
class CyclicResult:
    goal: str
    done: bool
    plan: list[PlanStep]
    observations: list[Observation]
    iterations: int
    reason: str


class Planner(Protocol):
    def initial_plan(self, goal: str, context: dict) -> list[PlanStep]: ...

    def replan(
        self, goal: str, context: dict, observations: list[Observation]
    ) -> list[PlanStep]: ...

    def is_done(self, goal: str, context: dict, observations: list[Observation]) -> bool: ...


ToolMap = Mapping[str, Callable[..., Any]]


def _validate_plan(raw: Any) -> list[PlanStep]:
    if not isinstance(raw, list):
        raise ValueError("plan must be a list of steps")
    steps: list[PlanStep] = []
    for item in raw:
        if not isinstance(item, PlanStep):
            raise ValueError("each step must be a PlanStep")
        if not item.action:
            raise ValueError("step.action is required")
        steps.append(item)
    return steps


def run_cyclic(
    planner: Planner,
    tools: ToolMap,
    goal: str,
    context: dict | None = None,
    *,
    max_iterations: int = 8,
) -> CyclicResult:
    context = context or {}
    plan = _validate_plan(planner.initial_plan(goal, context))
    observations: list[Observation] = []
    iterations = 0

    while iterations < max_iterations:
        if planner.is_done(goal, context, observations):
            return CyclicResult(goal, True, plan, observations, iterations, "goal_satisfied")

        if not plan:
            plan = _validate_plan(planner.replan(goal, context, observations))
            if not plan:
                return CyclicResult(goal, False, plan, observations, iterations, "no_progress")
            continue

        step = plan[0]
        tool = tools.get(step.action)
        if tool is None:
            output = f"ERROR: unknown tool '{step.action}'"
        else:
            try:
                output = str(tool(**step.args))
            except Exception as error:  # tool failures are data, not crashes
                output = f"ERROR: {type(error).__name__}: {error}"
        observations.append(Observation(step.id, output))
        iterations += 1

        # Cyclic step: revise the remaining plan using everything observed so far.
        plan = _validate_plan(planner.replan(goal, context, observations))

    done = planner.is_done(goal, context, observations)
    reason = "goal_satisfied" if done else "budget_exhausted"
    return CyclicResult(goal, done, plan, observations, iterations, reason)