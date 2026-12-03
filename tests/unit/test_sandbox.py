from __future__ import annotations

from pf_platform.sandbox.runner import Sandbox


def test_sandbox_runs_code_and_captures_output():
    result = Sandbox().run("print(1 + 1)")
    assert result.ok is True
    assert result.timed_out is False
    assert result.stdout.strip() == "2"


def test_sandbox_contains_infinite_loop():
    result = Sandbox(timeout_s=1.0).run("while True:\n    pass", timeout_s=0.5)
    assert result.timed_out is True
    assert result.ok is False


def test_sandbox_reports_nonzero_exit():
    result = Sandbox().run("raise SystemExit(3)")
    assert result.ok is False
    assert result.timed_out is False


def test_sandbox_caps_output():
    code = "print('x' * 200000)"
    result = Sandbox(max_output=1000).run(code)
    assert result.truncated is True
    assert len(result.stdout) <= 1000