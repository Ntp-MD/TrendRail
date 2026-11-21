"""Supervised collection subprocess entry point.

Reads one bounded JSON envelope from stdin, holds the profile lock, opens the local page,
runs the storage-free collector for the requested source, and prints exactly one JSON result
to stdout. It never prints credentials, tokens, environment values, or page contents.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from backend.device_agent import browser
from backend.device_agent.collectors import CollectionInput, collect_local
from backend.device_agent.profiles import ProfileBusy, ProfileLock
from backend.device_agent.protocol import LIMITS

MAX_STDIN_BYTES = 256 * 1024
HOME_URL = "about:blank"


def _parse_envelope(raw: bytes) -> tuple[dict, Path, str]:
    if not isinstance(raw, bytes) or not raw or len(raw) > MAX_STDIN_BYTES:
        raise ValueError("worker input is empty or oversized")
    payload = json.loads(raw.decode("utf-8", "strict"))
    if not isinstance(payload, dict):
        raise ValueError("worker input is not an object")
    job = payload.get("job")
    if not isinstance(job, dict):
        raise ValueError("worker input has no job")
    data_dir = payload.get("dataDir")
    if not isinstance(data_dir, str) or not data_dir:
        raise ValueError("worker input has no data directory")
    pairing_id = payload.get("pairingId")
    if not isinstance(pairing_id, str) or not pairing_id:
        raise ValueError("worker input has no pairing identity")
    return job, Path(data_dir), pairing_id


def _bounded_result(result: dict) -> dict:
    """Never emit a result body larger than the protocol completion limit."""
    encoded = json.dumps(result, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    if len(encoded) <= LIMITS["completion_body_bytes"]:
        return result
    items = list(result.get("items") or [])
    while items:
        items.pop()
        candidate = dict(result, items=items)
        encoded = json.dumps(candidate, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
        if len(encoded) <= LIMITS["completion_body_bytes"]:
            candidate["errors"] = list(result.get("errors") or []) + [
                "worker: result body exceeded the local limit"
            ]
            return candidate
    return {"status": "crashed", "items": [], "errors": ["worker: result body exceeded the limit"]}


def run_worker(payload: bytes, *, opener=browser.open_local_page, collector=collect_local):
    """Run one collection from a serialized envelope; returns (exit_code, result)."""
    try:
        job, data_dir, pairing_id = _parse_envelope(payload)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
        return 2, {"status": "crashed", "items": [], "errors": ["worker: invalid input"]}

    source = job.get("source")
    keyword = job.get("keyword")
    if not isinstance(source, str) or not isinstance(keyword, str) or not keyword:
        return 2, {"status": "crashed", "items": [], "errors": ["worker: invalid job"]}
    if source not in ("tiktok", "fbads", "ttads"):
        return 2, {"status": "crashed", "items": [], "errors": ["worker: unsupported source"]}
    try:
        max_records = min(
            int(job.get("maxRecords") or LIMITS["max_records"]), LIMITS["max_records"]
        )
    except (TypeError, ValueError):
        max_records = LIMITS["max_records"]
    try:
        max_age_days = max(0, int(job.get("maxAgeDays") or 0))
    except (TypeError, ValueError):
        max_age_days = 0
    inp = CollectionInput(
        source=source,
        keyword=keyword,
        max_records=max(1, max_records),
        max_age_days=max_age_days,
    )

    lock = ProfileLock(data_dir, pairing_id, source)
    try:
        lock.acquire()
    except ProfileBusy:
        return 1, {"status": "crashed", "items": [], "errors": ["worker: profile is in use"]}

    playwright = context = None
    try:
        user_data_dir = browser.profile_dir(data_dir, pairing_id, source)
        try:
            playwright, context, page = opener(user_data_dir, HOME_URL)
        except Exception:  # noqa: BLE001 - browser startup is a structured outcome
            return 1, {"status": "crashed", "items": [], "errors": ["worker: browser failed"]}
        outcome = collector(inp, lambda: page)
        result = {
            "status": outcome.status,
            "items": list(outcome.items)[: inp.max_records],
            "errors": list(outcome.errors)[:20],
        }
        return 0, _bounded_result(result)
    finally:
        if context is not None:
            try:
                context.close()
            except Exception:  # noqa: BLE001 - cleanup must not change the outcome
                pass
        if playwright is not None:
            try:
                playwright.stop()
            except Exception:  # noqa: BLE001
                pass
        lock.release()


def main(argv: list[str] | None = None) -> int:
    """Run one collection.

    Frozen builds invoke the packaged GUI executable again with
    ``--collect-worker <job.json> <result.json>`` because a windowed PyInstaller build has no
    usable stdin/stdout. Source checkouts keep the original stdin/stdout contract.
    """
    args = list(argv or [])
    if len(args) == 2:
        job_path, result_path = Path(args[0]), Path(args[1])
        try:
            raw = job_path.read_bytes()
            if len(raw) > MAX_STDIN_BYTES:
                raw = b""
        except OSError:
            raw = b""
        code, result = run_worker(raw)
        try:
            result_path.write_text(
                json.dumps(result, separators=(",", ":"), ensure_ascii=True),
                encoding="utf-8",
            )
        except OSError:
            return 1
        return code
    raw = sys.stdin.buffer.read(MAX_STDIN_BYTES + 1)
    code, result = run_worker(raw)
    sys.stdout.write(json.dumps(result, separators=(",", ":"), ensure_ascii=True))
    sys.stdout.flush()
    return code


if __name__ == "__main__":
    raise SystemExit(main())
