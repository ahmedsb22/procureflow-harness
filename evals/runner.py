"""Golden-set evaluation runner.

Loads a JSONL dataset and applies a deterministic scorer per case, returning a
pass rate. Financial/authorization cases use exact assertions; agent-security
cases assert that injection is neutralised. No LLM-as-judge.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any


def load_dataset(path: str) -> list[dict[str, Any]]:
    with open(path, encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def run_eval(
    dataset: list[dict[str, Any]], scorer: Callable[[dict[str, Any]], bool]
) -> dict[str, Any]:
    results = [{"id": case.get("id"), "passed": bool(scorer(case))} for case in dataset]
    passed = sum(1 for r in results if r["passed"])
    total = len(results) or 1
    return {
        "total": len(results),
        "passed": passed,
        "pass_rate": round(passed / total * 100, 1),
        "results": results,
    }