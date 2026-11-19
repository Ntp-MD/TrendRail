"""Targeted collector persistence. Disabled unless COLLECTOR_WRITE_ENABLED=1.

No snapshot delete: records, item projections, links and state are upserted by
their stable keys. The migration in supabase/migrations/20261112010000_collectors.sql
must be applied first.

Repeat runs merge: record keywords are unioned, existing items refresh score/metric
only, trashed items are never relinked, and the first link keyword is kept.
"""

from __future__ import annotations

import os
import time
from collections.abc import Callable
from urllib.parse import quote

try:  # running as `python backend/server.py` or importing `collectors.*`
    import db
except ModuleNotFoundError:  # running as `python -m backend.collectors.dry_run`
    from backend import db

from .contract import CancelledRun, CollectorRecord, utc_now
from .registry import Connector

WRITE_ENV = "COLLECTOR_WRITE_ENABLED"


def _workspace_row() -> dict:
    """workspace_id for every new row, empty in legacy owner mode."""
    workspace = db.workspace_id()
    return {"workspace_id": workspace} if workspace else {}


def _workspace_filter() -> str:
    return db.workspace_filter()


def _tenancy_filter(user_id: str) -> str:
    """Tenancy filter: the workspace id when scoped, else the legacy owner id."""
    workspace = db.workspace_id()
    if workspace:
        return f"workspace_id=eq.{quote(workspace)}"
    return f"user_id=eq.{quote(user_id)}"


def _owner_id() -> str:
    """Legacy user_id column: the workspace owner when scoped, else the configured owner."""
    workspace = db.workspace_id()
    if not workspace:
        return db.user_id()
    rows = db._request("GET", f"workspaces?select=owner_id&id=eq.{quote(workspace)}") or []
    if not rows or not rows[0].get("owner_id"):
        raise RuntimeError(f"workspace owner not found: {workspace}")
    return str(rows[0]["owner_id"])


def _conflict(default: str) -> str:
    return db.scope_conflict(default)


def writes_enabled() -> bool:
    return (os.environ.get(WRITE_ENV) or "0").strip().lower() in {"1", "true", "yes"}


def job_cancel_check(job_id: int, interval: float = 2.0) -> Callable[[], bool]:
    """Owner-scoped `jobs.cancel_requested` reader, throttled to one query per interval.

    Polling failures return the last known value: cancellation must not break a run, and
    the run's own writes surface Supabase problems.
    """
    last = {"at": 0.0, "cancelled": False}

    def check() -> bool:
        now = time.monotonic()
        if now - last["at"] < interval:
            return last["cancelled"]
        last["at"] = now
        if not db.configured():
            return False
        try:
            rows = (
                db._request(
                    "GET",
                    f"jobs?select=cancel_requested&id=eq.{int(job_id)}"
                    f"&user_id=eq.{quote(db.user_id())}{_workspace_filter()}",
                )
                or []
            )
        except Exception:  # noqa: BLE001 - see docstring
            return last["cancelled"]
        last["cancelled"] = bool(rows and rows[0].get("cancel_requested"))
        return last["cancelled"]

    return check


def job_progress(job_id: int, total: int = 4) -> Callable[[int], None]:
    """Best-effort `jobs.progress` writer for the job status UI.

    Uses the existing progress/total columns; failures never affect the run.
    """

    def report(step: int) -> None:
        if not db.configured():
            return
        try:
            db._request(
                "PATCH",
                f"jobs?id=eq.{int(job_id)}&user_id=eq.{quote(db.user_id())}{_workspace_filter()}",
                {"progress": max(0, min(int(step), total)), "total": total},
            )
        except Exception:  # noqa: BLE001 - progress is best effort
            return

    return report


def _check_cancel(cancel_check: Callable[[], bool] | None, counters: dict) -> None:
    if cancel_check is not None and cancel_check():
        raise CancelledRun(counters)


def scope_key(keyword: str) -> str:
    return f"keyword:{keyword}"


def keyword_key(keyword: str) -> str:
    """Identity filter for `items.keyword_key` (generated: btrim/collapse/lower).

    Matching on the normalized key stops a re-collect under different casing ("Nvidia" vs
    "nvidia") from inserting a second row for the same canonical URL.
    """
    return " ".join(keyword.split()).lower()


def _in_list(values: list[str]) -> str:
    # shortcut: one filter per run; max_records caps a run at 100
    return "in.(" + ",".join(f"%22{quote(value, safe='')}%22" for value in values) + ")"


def _post(
    table: str,
    rows: list[dict],
    on_conflict: str,
    select: str = "",
    resolution: str = "merge-duplicates",
) -> list[dict]:
    if not rows:
        return []
    path = f"{table}?on_conflict={quote(on_conflict)}"
    if select:
        path += f"&select={select}"
    return (
        db._request(
            "POST",
            path,
            rows,
            prefer=f"resolution={resolution},return=representation",
        )
        or []
    )


def _existing_records(user_id: str, connector: Connector, ids: list[str]) -> dict[str, list[str]]:
    rows = (
        db._request(
            "GET",
            "collector_records?select=source_item_id,keywords_matched"
            f"&{_tenancy_filter(user_id)}"
            f"&source=eq.{quote(connector.source)}"
            f"&source_item_id={_in_list(ids)}",
        )
        or []
    )
    return {row["source_item_id"]: list(row.get("keywords_matched") or []) for row in rows}


def _existing_items(user_id: str, keyword: str, urls: list[str]) -> dict[str, dict]:
    rows = (
        db._request(
            "GET",
            "items?select=id,canonical_url,deleted_at,record_id"
            f"&{_tenancy_filter(user_id)}"
            f"&keyword_key=eq.{quote(keyword_key(keyword))}"
            f"&canonical_url={_in_list(urls)}",
        )
        or []
    )
    return {row["canonical_url"]: row for row in rows}


def _record_row(record: CollectorRecord, user_id: str, keywords: list[str]) -> dict:
    return {
        "user_id": user_id,
        **_workspace_row(),
        "source": record.source,
        "connector_id": record.connector_id,
        "source_item_id": record.source_item_id,
        "record_kind": record.record_kind,
        "content_type": record.content_type,
        "url": record.url,
        "canonical_url": record.canonical_url,
        "title": record.title,
        "author_id": record.author_id,
        "author_display": record.author_display,
        "language": record.language,
        "published_at": record.published_at,
        "observed_at": record.observed_at,
        "engagement": record.engagement,
        "numeric_signal": record.numeric_signal,
        "signal_unit": record.signal_unit,
        "keywords_matched": keywords,
        "raw_source_ref": record.raw_source_ref,
        "quality_score": record.quality_score,
        "quality_flags": record.quality_flags,
        "quality_rules_version": record.quality_rules_version,
    }


def _metric(record: CollectorRecord) -> str | None:
    return record.signal_unit if record.signal_unit in {"views", "plays", "likes"} else None


def _item_row(
    record: CollectorRecord, user_id: str, keyword: str, record_id: str | None = None
) -> dict:
    return {
        "user_id": user_id,
        **_workspace_row(),
        "keyword": keyword,
        "record_id": record_id,
        "source": record.source,
        "url": record.url,
        "canonical_url": record.canonical_url,
        "title": record.title,
        "body": "",
        "author": record.author_display,
        "channel_url": "",
        "score": int(record.numeric_signal or 0),
        "metric": _metric(record),
        "views": None,
        "published": record.published_at,
    }


def _update_items(user_id: str, keyword: str, records: list[CollectorRecord]) -> None:
    """Refresh only the mutable metric columns of existing items.

    A partial upsert cannot work here: PostgREST validates the proposed row, and the
    items NOT NULL columns (source, url, ...) would be missing. Group rows by their new
    values and PATCH each group instead, so a run costs one request per distinct value.
    """
    groups: dict[tuple[int, str | None], list[str]] = {}
    for record in records:
        key = (int(record.numeric_signal or 0), _metric(record))
        groups.setdefault(key, []).append(record.canonical_url)
    for (score, metric), urls in groups.items():
        db._request(
            "PATCH",
            f"items?{_tenancy_filter(user_id)}"
            f"&keyword_key=eq.{quote(keyword_key(keyword))}"
            f"&deleted_at=is.null&canonical_url={_in_list(urls)}",
            {"score": score, "metric": metric},
        )


def _write_state(
    connector: Connector,
    keyword: str,
    now: str,
    *,
    owner: str,
    status: str,
    error: str | None = None,
    counters: dict | None = None,
    cursor: dict | None = None,
) -> None:
    row: dict = {
        "user_id": owner,
        **_workspace_row(),
        "connector_id": connector.connector_id,
        "scope_key": scope_key(keyword),
        "last_run_at": now,
        "last_status": status,
        "last_error": error,
    }
    if counters is not None:
        row["counters"] = counters
    if cursor is not None:
        row["cursor"] = cursor
    _post("collector_state", [row], _conflict("user_id,connector_id,scope_key"))


def _write_outcome(
    connector: Connector,
    keyword: str,
    now: str,
    *,
    owner: str,
    ok: bool,
    error: str | None = None,
    counters: dict | None = None,
    cursor: dict | None = None,
) -> None:
    _write_state(
        connector,
        keyword,
        now,
        owner=owner,
        status="ok" if ok else "error",
        error=error,
        counters=counters,
        cursor=cursor,
    )
    _post(
        "source_status",
        [
            {
                "user_id": owner,
                **_workspace_row(),
                "source": connector.source,
                "checked_at": now,
                "ok": ok,
                "count": (counters or {}).get("written", 0),
                "error": error,
            }
        ],
        _conflict("user_id,source"),
    )


def save_accepted(
    connector: Connector,
    keyword: str,
    records: list[CollectorRecord],
    counters: dict,
    cursor: dict | None = None,
    cancel_check: Callable[[], bool] | None = None,
) -> dict:
    if not writes_enabled():
        raise RuntimeError(f"collector writes disabled (set {WRITE_ENV}=1)")
    if not db.configured():
        raise RuntimeError("Supabase is not configured")

    owner = _owner_id()
    now = utc_now().isoformat()
    try:
        written = _save_data(connector, keyword, records, counters, owner, cancel_check)
    except CancelledRun:
        raise
    except Exception as exc:  # noqa: BLE001 - record the failure, then re-raise
        try:
            _write_outcome(connector, keyword, now, owner=owner, ok=False, error=str(exc)[:500])
        except Exception:  # noqa: BLE001 - status is best effort; keep the real error
            pass
        raise
    _check_cancel(cancel_check, written)
    _write_outcome(
        connector,
        keyword,
        now,
        owner=owner,
        ok=True,
        counters=written,
        cursor=cursor or {},
    )
    return written


def _save_data(
    connector: Connector,
    keyword: str,
    records: list[CollectorRecord],
    counters: dict,
    owner: str,
    cancel_check: Callable[[], bool] | None = None,
) -> dict:
    ids = [record.source_item_id for record in records]
    existing_records = _existing_records(owner, connector, ids) if ids else {}
    stats = {
        **counters,
        "written": 0,
        "inserted": len(records) - len(existing_records),
        "updated": len(existing_records),
    }

    record_rows = []
    for record in records:
        prior = existing_records.get(record.source_item_id, [])
        keywords = list(dict.fromkeys([*prior, keyword]))
        record_rows.append(_record_row(record, owner, keywords))
    _check_cancel(cancel_check, stats)
    saved_records = _post(
        "collector_records",
        record_rows,
        _conflict("user_id,source,source_item_id"),
        "id,source_item_id",
    )
    stats["written"] = len(saved_records)
    _check_cancel(cancel_check, stats)
    record_ids = {row["source_item_id"]: row["id"] for row in saved_records}

    urls = list({record.canonical_url for record in records})
    existing_items = _existing_items(owner, keyword, urls) if urls else {}
    trashed = {url for url, row in existing_items.items() if row.get("deleted_at")}

    new_rows: dict[str, dict] = {}
    for record in records:
        if record.canonical_url not in existing_items:
            new_rows.setdefault(
                record.canonical_url,
                _item_row(record, owner, keyword, record_ids.get(record.source_item_id)),
            )
    inserted_items = _post(
        "items",
        list(new_rows.values()),
        _conflict("user_id,keyword_key,canonical_url"),
        "id,canonical_url",
        resolution="ignore-duplicates",
    )
    item_ids = {url: row["id"] for url, row in existing_items.items()}
    item_ids.update({row["canonical_url"]: row["id"] for row in inserted_items})
    _check_cancel(cancel_check, stats)

    _update_items(
        owner, keyword, [record for record in records if record.canonical_url not in trashed]
    )
    _check_cancel(cancel_check, stats)

    # Existing items created before the lineage migration get their record link filled in.
    for record in records:
        if record.canonical_url in trashed:
            continue
        row = existing_items.get(record.canonical_url)
        record_id = record_ids.get(record.source_item_id)
        item_id = item_ids.get(record.canonical_url)
        if row is not None and row.get("record_id") is None and record_id and item_id:
            db._request(
                "PATCH",
                f"items?id=eq.{quote(item_id)}&record_id=is.null",
                {"record_id": record_id},
            )

    link_rows = []
    for record in records:
        if record.canonical_url in trashed:
            continue
        record_id = record_ids.get(record.source_item_id)
        item_id = item_ids.get(record.canonical_url)
        if record_id and item_id:
            link_rows.append(
                {
                    "user_id": owner,
                    **_workspace_row(),
                    "record_id": record_id,
                    "item_id": item_id,
                    "keyword": keyword,
                    "connector_id": connector.connector_id,
                }
            )
    # ignore-duplicates keeps the first keyword that linked the item
    _post("collector_item_links", link_rows, "record_id,item_id", resolution="ignore-duplicates")

    return stats
