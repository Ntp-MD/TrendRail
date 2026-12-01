"""Collector worker: claims `collect` jobs and runs them in-process.

The legacy source fan-out and stats refresh stay in the Node worker for now; this worker
owns the collector jobs, so a collect no longer needs the local HTTP API hop. Claim,
lease, retry, cancellation, and progress mirror `apps/worker/src/job-runner.ts`.

Run from the repo root:  python -m backend.collectors.worker
One tick and exit:       python -m backend.collectors.worker --once
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

try:  # running as `python -m backend.collectors.worker`
    from backend import db
    from backend.collectors import dry_run
    from backend.collectors.job import validate_collect_payload
    from backend.collectors.store import job_cancel_check, job_progress, writes_enabled
except ModuleNotFoundError:  # running from the backend directory
    import db

    from collectors import dry_run
    from collectors.job import validate_collect_payload
    from collectors.store import job_cancel_check, job_progress, writes_enabled

POLL_MS = int(os.environ.get("WORKER_POLL_MS") or 2000)
LEASE_MS = int(os.environ.get("WORKER_LEASE_MS") or 3_600_000)
MAX_ATTEMPTS = int(os.environ.get("WORKER_MAX_ATTEMPTS") or 3)
WORKER_ID = f"{os.environ.get('COMPUTERNAME') or 'worker'}-py-{os.getpid()}"
CANCELLED_NOTE = "cancelled; {written} written; rerun is safe"

# Source id -> Playwright session folder under sessions/ (mirrors playwright_login.py).
SESSION_DIRS = {"tiktok": "tiktok", "fbads": "facebook"}
SESSIONS_ROOT = Path(__file__).resolve().parents[2] / "sessions"
LOGIN_SCRIPT = Path(__file__).resolve().parents[1] / "playwright_login.py"
# The login script writes this only after a clean finish, and removes it at startup.
LOGIN_SENTINEL = ".login-complete"
LOGIN_WORKER_FLAG = "--worker"
SETUP_TIMEOUT_S = int(os.environ.get("SETUP_REQUEST_TIMEOUT_S") or 600)
TIMEOUT_MESSAGE = "LOGIN_TIMED_OUT"

# Request id -> spawned login process, owned by this worker process (not by the DB).
SETUP_ACTIVE: dict[str, subprocess.Popen] = {}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _lease_until() -> str:
    return (datetime.now(timezone.utc) + timedelta(milliseconds=LEASE_MS)).isoformat()


def _user() -> str:
    return urllib.parse.quote(db.user_id())


def report_source_connections() -> None:
    """Upsert local Playwright session status for every active workspace of the owner.

    A standalone worker has no workspace ContextVar, so resolve memberships through
    the service role instead. Only booleans and timestamps are reported: no cookies,
    keys, or session contents ever leave the machine. A failure here is logged, never
    fatal — a connection report must not stop the worker from claiming collect jobs.
    """
    try:
        memberships = (
            db._request(
                "GET",
                f"workspace_members?select=workspace_id&user_id=eq.{_user()}&status=eq.active",
            )
            or []
        )
        if not memberships:
            return
        now = _now()
        for membership in memberships:
            workspace = membership.get("workspace_id")
            if not workspace:
                continue
            rows = []
            for source_id, folder in SESSION_DIRS.items():
                present = (SESSIONS_ROOT / folder).exists()
                rows.append(
                    {
                        "workspace_id": workspace,
                        "source_id": source_id,
                        "status": "connected" if present else "needs_setup",
                        "setup_kind": "session",
                        "connected_at": now if present else None,
                        "updated_at": now,
                    }
                )
            db._upsert("source_connections", rows, on_conflict="workspace_id,source_id")
    except Exception as exc:  # noqa: BLE001 - status reporting must not stop the worker
        print(f"source connection report failed: {exc}", file=sys.stderr, flush=True)


def heartbeat() -> None:
    db._request(
        "POST",
        "worker_status",
        {"id": 2, "last_seen": _now(), "note": "python"},
        prefer="resolution=merge-duplicates",
    )
    report_source_connections()


def _recover_expired() -> None:
    """Put collect jobs whose lease expired back in the queue."""
    now = urllib.parse.quote(_now())
    db._request(
        "PATCH",
        f"jobs?status=eq.running&kind=eq.collect&lease_until=lt.{now}&user_id=eq.{_user()}"
        "&execution_target=eq.server",
        {"status": "queued", "lease_owner": None, "lease_until": None, "started_at": None},
    )


def claim() -> dict | None:
    """Claim the oldest queued collect job for the owner, or None when idle."""
    _recover_expired()
    rows = (
        db._request(
            "GET",
            "jobs?status=eq.queued&kind=eq.collect&user_id=eq."
            f"{_user()}&execution_target=eq.server"
            "&order=created_at&limit=1&select=id,payload,attempts,workspace_id",
        )
        or []
    )
    if not rows:
        return None
    job = rows[0]
    claimed = (
        db._request(
            "PATCH",
            f"jobs?id=eq.{int(job['id'])}&status=eq.queued&kind=eq.collect"
            f"&user_id=eq.{_user()}&execution_target=eq.server",
            {
                "status": "running",
                "started_at": _now(),
                "user_id": db.user_id(),
                "lease_owner": WORKER_ID,
                "lease_until": _lease_until(),
                "attempts": int(job.get("attempts") or 0) + 1,
            },
            prefer="return=representation",
        )
        or []
    )
    return claimed[0] if claimed else None


def _patch_job(job_id: int, body: dict) -> None:
    # Lease-guarded: a timed-out worker must not overwrite the new owner's outcome.
    db._request(
        "PATCH",
        f"jobs?id=eq.{int(job_id)}&lease_owner=eq.{urllib.parse.quote(WORKER_ID)}",
        body,
    )


def cancelled(job_id: int, written: int = 0) -> None:
    _patch_job(
        job_id,
        {
            "status": "cancelled",
            "finished_at": _now(),
            "error": CANCELLED_NOTE.format(written=written)[:500],
            "lease_owner": None,
            "lease_until": None,
        },
    )


def run_job(job: dict) -> None:
    """Run one claimed job with its workspace scope, restoring the legacy scope after."""
    previous = db.workspace_id()
    db.set_workspace_id(job.get("workspace_id"))
    try:
        _run_job_inner(job)
    finally:
        db.set_workspace_id(previous)


def _run_job_inner(job: dict) -> None:
    job_id = int(job["id"])
    attempts = int(job.get("attempts") or 1)
    payload = dict(job.get("payload") or {})
    payload["dry_run"] = not writes_enabled()
    try:
        validated = validate_collect_payload(payload)
        if job_cancel_check(job_id)():
            cancelled(job_id)
            return
        result = dry_run.run(
            validated["connector_id"],
            validated["scope"]["keyword"],
            validated["max_records"],
            dry_run.DEFAULT_REPORT_DIR,
            0,
            write=not validated["dry_run"],
            cancel_check=job_cancel_check(job_id),
            progress=job_progress(job_id),
        )
    except Exception as exc:  # noqa: BLE001 - mirror the Node runner: retry, then error
        message = str(exc)[:500]
        if attempts < MAX_ATTEMPTS:
            _patch_job(
                job_id,
                {
                    "status": "queued",
                    "started_at": None,
                    "error": message,
                    "lease_owner": None,
                    "lease_until": None,
                },
            )
        else:
            _patch_job(
                job_id,
                {
                    "status": "error",
                    "finished_at": _now(),
                    "error": message,
                    "lease_owner": None,
                    "lease_until": None,
                },
            )
        return

    if result.get("cancelled"):
        cancelled(job_id, int((result.get("counters") or {}).get("written") or 0))
        return
    _patch_job(
        job_id,
        {
            "status": "done",
            "finished_at": _now(),
            "progress": 4,
            "total": 4,
            "error": result.get("error"),
            "lease_owner": None,
            "lease_until": None,
        },
    )


def _patch_setup_request(request_id: str, body: dict) -> None:
    db._request("PATCH", f"integration_setup_requests?id=eq.{request_id}", body)


def _fail_setup_request(request_id: str, active: dict[str, subprocess.Popen], message: str) -> None:
    """Append-only status change: a request cannot hang in `running` forever."""
    active.pop(request_id, None)
    _patch_setup_request(
        request_id,
        {"status": "failed", "result_message": message, "updated_at": _now()},
    )


def _is_stale(row: dict) -> bool:
    """True once a running request is older than the bounded login window."""
    raw = row.get("updated_at") or row.get("created_at")
    if not raw:
        return False  # no timestamp to prove staleness; fail safe by waiting
    try:
        updated = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return False
    if updated.tzinfo is None:
        updated = updated.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - updated).total_seconds() >= SETUP_TIMEOUT_S


def process_setup_requests(active: dict[str, subprocess.Popen]) -> None:
    """Advance browser-login setup requests without ever blocking the tick.

    Login is interactive, so the worker spawns playwright_login.py in --worker mode
    as a separate process and returns immediately. `active` is owned by this worker
    process: an entry means the login is in flight, and its Popen is polled later.
    A run succeeds only when the script writes its completion sentinel after a clean
    close — a pre-existing session directory is not proof. Stale requests fail with
    a machine code instead of polling forever. Only short status text is written
    back — no cookies, keys, or session data.
    """
    try:
        rows = (
            db._request(
                "GET",
                "integration_setup_requests?select=id,source_id,status,updated_at"
                "&action=eq.open_browser&status=in.(pending,running)"
                f"&user_id=eq.{_user()}&order=created_at&limit=100",
            )
            or []
        )
        for row in rows:
            request_id = str(row.get("id") or "")
            source_id = str(row.get("source_id") or "")
            platform = SESSION_DIRS.get(source_id)
            if not request_id or not platform:
                continue

            process = active.get(request_id)
            if process is None:
                if row.get("status") != "pending":
                    # Orphaned from another worker lifetime: never respawn blindly,
                    # but do not let it wait in `running` forever either.
                    if _is_stale(row):
                        _fail_setup_request(request_id, active, TIMEOUT_MESSAGE)
                    continue
                process = subprocess.Popen(
                    [sys.executable, str(LOGIN_SCRIPT), platform, LOGIN_WORKER_FLAG]
                )
                active[request_id] = process
                _patch_setup_request(
                    request_id,
                    {"status": "running", "worker_pid": process.pid, "updated_at": _now()},
                )
                continue

            if process.poll() is None:
                if _is_stale(row):
                    try:
                        process.terminate()
                    except Exception:  # noqa: BLE001 - already gone is fine
                        pass
                    _fail_setup_request(request_id, active, TIMEOUT_MESSAGE)
                continue  # still logging in; do not wait on input() in the worker

            sentinel = SESSIONS_ROOT / platform / LOGIN_SENTINEL
            saved = process.returncode == 0 and sentinel.exists()
            active.pop(request_id, None)
            _patch_setup_request(
                request_id,
                {
                    "status": "done" if saved else "failed",
                    "result_message": (
                        f"Browser session saved for {platform}."
                        if saved
                        else f"Browser closed without saving a {platform} session."
                    ),
                    "updated_at": _now(),
                },
            )
    except Exception as exc:  # noqa: BLE001 - the setup bridge must not stop collecting
        print(f"setup request processing failed: {exc}", file=sys.stderr, flush=True)


def tick() -> bool:
    """Run one poll; returns True when a collect job was processed."""
    heartbeat()
    process_setup_requests(SETUP_ACTIVE)
    job = claim()
    if job is None:
        return False
    run_job(job)
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run collect jobs from Supabase in-process.")
    parser.add_argument("--once", action="store_true", help="run one tick and exit")
    args = parser.parse_args(argv)

    if not db.configured():
        print(
            "missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_USER_ID", file=sys.stderr
        )
        return 1
    print(
        f"collector worker {WORKER_ID}: collect jobs every {POLL_MS}ms; "
        f"writes {'on' if writes_enabled() else 'dry-run'}",
        flush=True,
    )
    if args.once:
        tick()
        return 0
    while True:
        try:
            tick()
        except Exception as exc:  # noqa: BLE001 - one bad poll must not kill the worker
            print(f"tick failed: {exc}", file=sys.stderr, flush=True)
        time.sleep(POLL_MS / 1000)


if __name__ == "__main__":
    raise SystemExit(main())
