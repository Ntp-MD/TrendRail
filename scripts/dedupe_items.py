#!/usr/bin/env python3
"""Merge duplicate items that differ only by keyword case/whitespace.

`items.keyword_key` is the normalized keyword, so rows sharing
(workspace_id, keyword_key, canonical_url) are one story collected twice — for example
`Nvidia` on 2026-11-10 and `nvidia` on 2026-11-14. The unique guard in
supabase/migrations/20261116000000_items_keyword_key_unique.sql cannot be applied until
this report is empty.

Dry run by default; nothing is deleted without `--apply`. Take a fresh backup first:
`python scripts/backup_supabase.py`. Deleting an item cascades its `collector_item_links`
row; the keeper keeps its own lineage.

Usage:
    python scripts/dedupe_items.py [--apply]

Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (loaded from .env.local).
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import db  # noqa: E402

PAGE = 1000
COLUMNS = (
    "id,workspace_id,keyword,keyword_key,canonical_url,record_id,"
    "created_at,score,archived_at,deleted_at"
)


def identity(row: dict) -> tuple[str, str, str]:
    """What the unique guard compares: workspace + normalized keyword + canonical URL."""
    workspace = row.get("workspace_id") or ""
    # `keyword_key` is `generated always`, so it is never null on a fetched row; read it
    # directly rather than recomputing from `keyword` (which could diverge from the stored
    # value the migration preflight groups by).
    key = row.get("keyword_key") or ""
    return (workspace, key, row.get("canonical_url") or "")


def _rank(row: dict) -> tuple:
    """Higher wins: live row, then lineage, then newest, then richest score, then largest id.

    The final `id` tiebreaker makes the keeper fully deterministic — two rows identical on
    live/archived/lineage/created_at/score keep the lexicographically-largest id instead of
    relying on the fetch order.
    """
    live = row.get("deleted_at") is None
    archived = row.get("archived_at") is None
    lineage = row.get("record_id") is not None
    return (
        live,
        archived,
        lineage,
        row.get("created_at") or "",
        int(row.get("score") or 0),
        row.get("id") or "",
    )


def plan(rows: list[dict]) -> list[tuple[dict, list[dict]]]:
    """Group by identity; keep the best-ranked row of each duplicate group."""
    groups: dict[tuple[str, str, str], list[dict]] = {}
    for row in rows:
        groups.setdefault(identity(row), []).append(row)
    result = []
    for group in groups.values():
        if len(group) < 2:
            continue
        ordered = sorted(group, key=_rank, reverse=True)
        result.append((ordered[0], ordered[1:]))
    return result


def fetch_items() -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        page = (
            db._request(
                "GET",
                f"items?select={COLUMNS}&order=id.asc&limit={PAGE}&offset={offset}",
            )
            or []
        )
        rows.extend(page)
        if len(page) < PAGE:
            return rows
        offset += PAGE


def _short(value: str, limit: int = 70) -> str:
    return value if len(value) <= limit else f"{value[:limit]}…"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Merge case-variant duplicate items.")
    parser.add_argument("--apply", action="store_true", help="delete the losing rows")
    args = parser.parse_args(argv)

    if not db.configured():
        print("Supabase is not configured (.env.local)", file=sys.stderr)
        return 1

    rows = fetch_items()
    groups = plan(rows)
    surplus = sum(len(losers) for _, losers in groups)
    print(f"items={len(rows)} duplicate_groups={len(groups)} surplus_rows={surplus}")

    for keeper, losers in groups:
        print(
            f"\nkeep  {keeper['keyword']!r} {_short(keeper.get('canonical_url') or '')}"
            f" id={keeper['id']}"
            f"{' (lineage)' if keeper.get('record_id') else ''}"
        )
        for row in losers:
            print(f"drop  {row['keyword']!r} id={row['id']}")

    if not groups:
        print("\nNo duplicates: the unique guard can be applied.")
        return 0

    if not args.apply:
        print(f"\nDry run: nothing deleted. Re-run with --apply to remove {surplus} rows.")
        return 0

    # Snapshot every row about to be deleted so a bug or mid-run crash is recoverable. The
    # global DELETE below is irreversible; this is the only copy once the request fires.
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = ROOT / "data" / "backups" / f"dedupe-deleted-{stamp}.json"
    backup_path.parent.mkdir(parents=True, exist_ok=True)
    losers_all = [row for _, losers in groups for row in losers]
    backup_path.write_text(
        json.dumps(losers_all, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    print(f"\nBacked up {len(losers_all)} row(s) to {backup_path.relative_to(ROOT)}")

    for _, losers in groups:
        ids = ",".join(f"%22{urllib.parse.quote(row['id'], safe='')}%22" for row in losers)
        db._request("DELETE", f"items?id=in.({ids})")
        for row in losers:
            print(f"deleted {row['id']}")

    remaining = sum(len(losers) for _, losers in plan(fetch_items()))
    print(f"\nremaining surplus rows={remaining}")
    return 0 if remaining == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
