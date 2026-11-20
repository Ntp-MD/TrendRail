"""Storage-free browser collection for the customer device agent.

No imports of db, runtime, the legacy API, or env-loading modules. The page is injected
so fixtures can exercise the full mapping/cancellation/login flow without a browser.
"""

from __future__ import annotations

import urllib.parse
from dataclasses import dataclass, field
from datetime import datetime, timezone

from backend.device_agent.protocol import LIMITS, SUPPORTED_SOURCES


@dataclass(frozen=True)
class CollectionInput:
    source: str
    keyword: str
    max_records: int = LIMITS["max_records"]


@dataclass
class CollectionOutcome:
    status: str
    items: list = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


def _published(create_time: object) -> str:
    try:
        return datetime.fromtimestamp(int(create_time), tz=timezone.utc).isoformat()
    except (TypeError, ValueError):
        return ""


def _items_from(payload: object) -> list[dict]:
    if not isinstance(payload, dict):
        return []
    data = payload.get("data")
    rows = data.get("items") if isinstance(data, dict) else payload.get("items")
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def collect_tiktok_local(
    inp: CollectionInput,
    page_factory,
    cancel_check=lambda: False,
    on_progress=None,
) -> CollectionOutcome:
    """Run one TikTok keyword search on an injected local page."""
    if inp.source not in SUPPORTED_SOURCES:
        raise ValueError(f"unsupported source: {inp.source}")
    if cancel_check():
        return CollectionOutcome("cancelled")

    page = page_factory()
    captured: list[object] = []

    def on_response(response) -> None:
        if "/api/search/general/full/" in response.url:
            try:
                captured.append(response.json())
            except Exception:  # noqa: BLE001 - a broken response is ignored, not fatal
                pass

    try:
        page.on("response", on_response)
        page.goto(
            "https://www.tiktok.com/search?q=" + urllib.parse.quote(inp.keyword) + "&lang=en",
            wait_until="domcontentloaded",
        )
        if cancel_check():
            return CollectionOutcome("cancelled")
        if getattr(page, "login_wall", lambda: False)():
            return CollectionOutcome("login_required")
        if on_progress:
            on_progress("parsing")

        items: list[dict] = []
        for payload in captured:
            for row in _items_from(payload):
                video_id = str(row.get("id") or "")
                author = str((row.get("author") or {}).get("uniqueId") or "")
                if not video_id or not author:
                    continue
                stats = row.get("stats") or {}
                items.append(
                    {
                        "url": f"https://www.tiktok.com/@{author}/video/{video_id}",
                        "title": str(row.get("desc") or "")[:500],
                        "body": str(row.get("desc") or "")[:500],
                        "source": "tiktok",
                        "keyword": inp.keyword,
                        "author": author,
                        "channel_url": f"https://www.tiktok.com/@{author}",
                        "score": 0,
                        "views": stats.get("playCount"),
                        "metric": "views",
                        "created": str(row.get("createTime") or ""),
                        "published": _published(row.get("createTime")),
                        "asset": None,
                    }
                )
                if len(items) >= inp.max_records:
                    break
            if len(items) >= inp.max_records:
                break
        if cancel_check():
            return CollectionOutcome("cancelled")
        return CollectionOutcome("done", items=items)
    finally:
        page.close()
