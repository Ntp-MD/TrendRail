"""Supervised collection subprocess.

The agent process owns a single child worker per attempt. The worker gets the job envelope
on stdin and prints one bounded JSON result on stdout. On deadline or cancellation the whole
process tree is terminated (``taskkill /T /F`` on Windows, ``killpg`` elsewhere) so no browser
child is left behind. The spawn function is injectable so tests never launch a browser.
"""

from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from dataclasses import dataclass, field

from backend.device_agent.protocol import LIMITS

WORKER_MODULE = "backend.device_agent.collect_worker"
WORKER_STATUSES = frozenset(
    {"done", "cancelled", "deadline", "crashed", "login_required", "challenge"}
)
RESULT_LIMIT_BYTES = LIMITS["completion_body_bytes"] + 4096
STDERR_LIMIT_BYTES = 8 * 1024
POLL_INTERVAL_SECONDS = 0.02
TERMINATE_GRACE_SECONDS = 5.0


@dataclass
class CollectionResult:
    status: str
    items: list = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


def worker_argv(job_path: str | None = None, result_path: str | None = None) -> list[str]:
    """Command for one collection worker.

    A frozen windowed build cannot import modules with ``-m`` and has no usable stdio, so it
    re-executes itself with an explicit worker flag and file arguments. Source checkouts keep
    the module/stdin-stdout contract (and its tests).
    """
    if getattr(sys, "frozen", False):
        argv = [sys.executable, "--collect-worker"]
        if job_path is not None and result_path is not None:
            argv.extend([str(job_path), str(result_path)])
        return argv
    argv = [sys.executable, "-m", WORKER_MODULE]
    if job_path is not None and result_path is not None:
        argv.extend([str(job_path), str(result_path)])
    return argv


def _creationflags() -> int:
    return int(getattr(subprocess, "CREATE_NO_WINDOW", 0)) if os.name == "nt" else 0


def default_spawn(argv: list[str]):
    """Start the worker in its own process group so the whole tree can be terminated."""
    kwargs: dict = {
        "stdin": subprocess.PIPE,
        "stdout": subprocess.PIPE,
        "stderr": subprocess.PIPE,
    }
    if os.name == "nt":
        kwargs["creationflags"] = _creationflags()
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen(argv, **kwargs)


def terminate_process_tree(child) -> None:
    """Kill the worker and every browser/driver process it owns."""
    pid = getattr(child, "pid", None)
    if os.name == "nt":
        if isinstance(pid, int) and pid > 0:
            try:
                subprocess.run(
                    ["taskkill", "/PID", str(pid), "/T", "/F"],
                    capture_output=True,
                    check=False,
                    timeout=TERMINATE_GRACE_SECONDS,
                    creationflags=_creationflags(),
                )
            except (OSError, subprocess.SubprocessError):
                pass
    else:
        if isinstance(pid, int) and pid > 0:
            try:
                os.killpg(int(pid), signal.SIGKILL)
            except (ProcessLookupError, PermissionError, OSError):
                pass
    kill = getattr(child, "kill", None)
    if callable(kill):
        try:
            kill()
        except (ProcessLookupError, OSError):
            pass
    wait = getattr(child, "wait", None)
    if callable(wait):
        try:
            wait(timeout=TERMINATE_GRACE_SECONDS)
        except (subprocess.TimeoutExpired, OSError):
            pass


def _job_payload(job) -> dict:
    as_payload = getattr(job, "as_payload", None)
    if callable(as_payload):
        return as_payload()
    if isinstance(job, dict):
        return dict(job)
    raise TypeError("supervised job must be a claim dataclass or a mapping")


def _parse_result(raw: bytes) -> CollectionResult | None:
    if not raw or len(raw) > RESULT_LIMIT_BYTES:
        return None
    try:
        payload = json.loads(raw.decode("utf-8", "strict"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    status = payload.get("status")
    if status not in WORKER_STATUSES:
        return None
    items = payload.get("items", [])
    if not isinstance(items, list):
        return None
    clean_items = [item for item in items if isinstance(item, dict)]
    errors = payload.get("errors", [])
    if not isinstance(errors, list):
        errors = []
    clean_errors = [str(error)[:200] for error in errors][:20]
    return CollectionResult(status=status, items=clean_items, errors=clean_errors)


def run_collection(
    job,
    config,
    spawn=None,
    deadline_seconds: float | None = None,
    cancel_check=None,
) -> CollectionResult:
    """Run one supervised collection attempt; never raises for a worker failure."""
    spawn = spawn or default_spawn
    payload = {
        "job": _job_payload(job),
        "dataDir": str(config.data_dir),
        "pairingId": getattr(config, "device_id", "") or "unpaired",
    }
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    if deadline_seconds is None:
        deadline_seconds = float(
            _job_payload(job).get("deadlineSeconds") or LIMITS["collection_deadline_seconds"]
        )
    deadline_seconds = min(float(deadline_seconds), float(LIMITS["collection_deadline_seconds"]))
    deadline = time.monotonic() + max(deadline_seconds, 0.001)

    # Frozen windowed builds have no usable stdio: exchange the envelope through files in a
    # short-lived directory below the agent data directory instead.
    frozen = bool(getattr(sys, "frozen", False))
    worker_dir: Path | None = None
    job_path: str | None = None
    result_path: str | None = None
    if frozen:
        try:
            worker_dir = Path(tempfile.mkdtemp(prefix="agent-worker-", dir=str(config.data_dir)))
        except OSError:
            return CollectionResult(
                "crashed", errors=["supervisor: worker workspace unavailable"]
            )
        job_path = str(worker_dir / "job.json")
        result_path = str(worker_dir / "result.json")
        try:
            (worker_dir / "job.json").write_bytes(body)
        except OSError:
            shutil.rmtree(worker_dir, ignore_errors=True)
            return CollectionResult("crashed", errors=["supervisor: worker workspace unavailable"])

    try:
        child = spawn(worker_argv(job_path, result_path))
    except (OSError, ValueError):
        if worker_dir is not None:
            shutil.rmtree(worker_dir, ignore_errors=True)
        return CollectionResult("crashed", errors=["supervisor: worker could not be started"])

    output: dict = {"stdout": b"", "stderr": b"", "error": None}
    done = threading.Event()

    def _communicate() -> None:
        try:
            stdout, stderr = child.communicate(input=body)
            output["stdout"] = bytes(stdout or b"")
            output["stderr"] = bytes(stderr or b"")[:STDERR_LIMIT_BYTES]
        except Exception as exc:  # noqa: BLE001 - reported as a structured crash
            output["error"] = type(exc).__name__
        finally:
            done.set()

    reader = threading.Thread(target=_communicate, name="agent-worker-reader", daemon=True)
    reader.start()
    timed_out = False
    cancelled = False
    try:
        while not done.is_set():
            if cancel_check is not None:
                try:
                    if cancel_check():
                        cancelled = True
                        break
                except Exception:  # noqa: BLE001 - a broken signal means keep waiting
                    pass
            if time.monotonic() >= deadline:
                timed_out = True
                break
            done.wait(POLL_INTERVAL_SECONDS)
        if timed_out or cancelled:
            terminate_process_tree(child)
            done.wait(TERMINATE_GRACE_SECONDS)
        else:
            reader.join(TERMINATE_GRACE_SECONDS)
    finally:
        if getattr(child, "poll", lambda: 0)() is None:
            terminate_process_tree(child)
        if worker_dir is not None:
            if result_path is not None:
                try:
                    output["stdout"] = Path(result_path).read_bytes()
                except OSError:
                    pass
            shutil.rmtree(worker_dir, ignore_errors=True)

    if cancelled:
        return CollectionResult("cancelled", errors=[])
    if timed_out:
        return CollectionResult("deadline", errors=["supervisor: collection deadline reached"])

    exit_code = getattr(child, "returncode", None)
    if exit_code is None:
        poll = getattr(child, "poll", None)
        exit_code = poll() if callable(poll) else None
    if output["error"]:
        return CollectionResult("crashed", errors=["supervisor: worker communication failed"])
    result = _parse_result(output["stdout"])
    if result is None:
        detail = (
            f"supervisor: worker exited with code {exit_code}"
            if exit_code not in (None, 0)
            else "supervisor: worker produced no valid result"
        )
        return CollectionResult("crashed", errors=[detail])
    if isinstance(exit_code, int) and exit_code != 0 and result.status == "done":
        return CollectionResult(
            "crashed", errors=["supervisor: worker reported success but failed"]
        )
    max_records = _job_payload(job).get("maxRecords")
    if isinstance(max_records, int) and max_records > 0:
        result.items = result.items[:max_records]
    return result
