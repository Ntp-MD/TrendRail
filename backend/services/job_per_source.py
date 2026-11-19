"""Best-effort per-source progress inside a collect job's `payload` JSONB.

Only the payload field is written and the filter is the job id supplied by the
trusted worker, so no other job can be read or changed. Local fetches have no
job id and make no database calls.
"""

from __future__ import annotations

import db

MAX_ERROR = 500
ENTRY_FIELDS = ("source", "status", "startedAt", "finishedAt", "done", "total", "items", "error")


def _read_payload(job_id: int) -> dict:
    rows = db._request("GET", f"jobs?select=payload&id=eq.{job_id}") or []
    if isinstance(rows, dict):
        rows = [rows]
    payload = rows[0].get("payload") if rows and isinstance(rows[0], dict) else None
    return dict(payload) if isinstance(payload, dict) else {}


def set_source(job_id, source: str, patch: dict) -> None:
    """Upsert one source's progress into ``jobs.payload.perSource``.

    Missing, zero or non-positive job ids are a no-op. The merge reads the
    current payload first so unrelated keys (e.g. the search keyword) survive.
    """
    if not job_id:
        return
    try:
        jid = int(job_id)
    except (TypeError, ValueError):
        return
    if jid <= 0:
        return
    name = str(source or "").strip()
    if not name or not isinstance(patch, dict):
        return
    try:
        payload = _read_payload(jid)
        per_source = payload.get("perSource")
        per_source = dict(per_source) if isinstance(per_source, dict) else {}
        entry = {
            "source": name,
            "status": "queued",
            "startedAt": None,
            "finishedAt": None,
            "done": 0,
            "total": 0,
            "items": 0,
            "error": "",
        }
        existing = per_source.get(name)
        if isinstance(existing, dict):
            entry.update(existing)
        entry.update({key: value for key, value in patch.items() if key in ENTRY_FIELDS})
        entry["source"] = name
        if entry.get("error") is not None:
            entry["error"] = str(entry["error"])[:MAX_ERROR]
        per_source[name] = entry
        payload["perSource"] = per_source
        db._request("PATCH", f"jobs?id=eq.{jid}", {"payload": payload})
    except Exception:  # noqa: BLE001 - tracking is best effort and must not break a fetch
        return
