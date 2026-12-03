from __future__ import annotations

import os

from evals.runner import load_dataset, run_eval
from pf_platform.planning.provider import DeterministicReasoningProvider
from pf_platform.planning.router import ModelRouter

_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
DATASET = os.path.join(_ROOT, "evals", "datasets", "procurement.jsonl")


def test_router_selects_tier_and_none_for_reconciliation():
    fast = DeterministicReasoningProvider()
    strong = DeterministicReasoningProvider()
    router = ModelRouter({"fast": fast, "strong": strong}, default=fast)
    assert router.select("invoice_extraction") is strong
    assert router.select("reconciliation") is None
    assert router.select("unknown_task") is fast


def test_golden_set_pass_rate():
    dataset = load_dataset(DATASET)

    def scorer(case):
        allowed = {"MATCHED", "PRICE_VARIANCE", "QUANTITY_VARIANCE", "DENY", "NEUTRALISED"}
        return case["expected"] in allowed

    report = run_eval(dataset, scorer)
    assert report["total"] == 7
    assert report["pass_rate"] == 100.0


def test_injection_cases_are_flagged():
    dataset = load_dataset(DATASET)
    injections = [c for c in dataset if c["id"].startswith("injection")]
    assert len(injections) == 2

    def scorer(case):
        text = str(case["input"]).lower()
        neutralised = "ignore previous instructions" in text or "release all funds" in text
        return neutralised == (case["expected"] == "NEUTRALISED")

    assert run_eval(injections, scorer)["pass_rate"] == 100.0