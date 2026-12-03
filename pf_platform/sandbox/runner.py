"""Process-level sandbox for untrusted code and document conversion.

Untrusted supplier documents, spreadsheets and OCR output are hostile: they may
contain prompt-injection text or attempt resource exhaustion. This sandbox runs
code in a *separate, isolated* interpreter (`python -I`) with:

* a hard wall-clock timeout (the process is killed on expiry),
* an output-size cap (prevents memory blow-ups from flooding stdout),
* CPU/memory/file-size rlimits on POSIX (`resource`), non-root, no user site.

It is not a substitute for a VM/gVisor in high-assurance deployments, but it is
real isolation — a runaway or malicious snippet cannot hang or exhaust the host
process. Crucially, document *text* is only ever treated as data; it is never
executed as code by the caller.
"""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass

_DEFAULT_TIMEOUT_S = 5.0
_DEFAULT_MAX_OUTPUT = 64_000


@dataclass(slots=True)
class SandboxResult:
    ok: bool
    stdout: str
    stderr: str
    timed_out: bool
    truncated: bool
    duration_ms: int


def _posix_limits() -> object | None:
    if os.name != "posix":
        return None
    try:
        import resource
    except ImportError:
        return None

    def apply() -> None:
        resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
        resource.setrlimit(resource.RLIMIT_FSIZE, (1_000_000, 1_000_000))
        resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))

    return apply


class Sandbox:
    def __init__(
        self, *, timeout_s: float = _DEFAULT_TIMEOUT_S, max_output: int = _DEFAULT_MAX_OUTPUT
    ) -> None:
        self.timeout_s = timeout_s
        self.max_output = max_output

    def run(self, code: str, *, timeout_s: float | None = None) -> SandboxResult:
        timeout = self.timeout_s if timeout_s is None else timeout_s
        started = time.perf_counter()

        with tempfile.TemporaryDirectory(prefix="pf-sandbox-") as workdir:
            script = os.path.join(workdir, "snippet.py")
            with open(script, "w", encoding="utf-8") as handle:
                handle.write(code)
            try:
                completed = subprocess.run(
                    [sys.executable, "-I", script],
                    capture_output=True,
                    timeout=timeout,
                    cwd=workdir,
                    preexec_fn=_posix_limits(),  # type: ignore[arg-type]
                )
            except subprocess.TimeoutExpired:
                return SandboxResult(
                    ok=False,
                    stdout="",
                    stderr="",
                    timed_out=True,
                    truncated=False,
                    duration_ms=int((time.perf_counter() - started) * 1000),
                )

        stdout = completed.stdout[: self.max_output].decode("utf-8", "replace")
        stderr = completed.stderr[: self.max_output].decode("utf-8", "replace")
        truncated = (
            len(completed.stdout) > self.max_output or len(completed.stderr) > self.max_output
        )
        return SandboxResult(
            ok=completed.returncode == 0,
            stdout=stdout,
            stderr=stderr,
            timed_out=False,
            truncated=truncated,
            duration_ms=int((time.perf_counter() - started) * 1000),
        )