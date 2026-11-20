"""Storage-free browser collection for the customer device agent.

No imports of db, runtime, the legacy API, or env-loading modules. The page is injected
so fixtures can exercise the full mapping/cancellation/login flow without a browser.
Every provider/page failure becomes a structured outcome; nothing here raises for a broken
page. Submitted item URLs must belong to the job's source per the shared protocol.
"""

from __future__ import annotations

import re
import urllib.parse
from dataclasses import dataclass, field
from datetime import datetime, timezone

from backend.device_agent.protocol import LIMITS, SUPPORTED_SOURCES, item_url_allowed

# TikTok Creative Center supports 7/30/180 day windows; mirrors backend/services/sources.py.
TTCC_PERIOD = {
    1: 7,
    3: 7,
    7: 7,
    15: 30,
    30: 30,
    365: 180,
}

FBADS_URL = (
    "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=TH"
    "&media_type=all&search_type=keyword_unordered&q="
)
TTADS_URL = (
    "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en"
    "?period={period}&region=TH"
)

_FBADS_EVAL = """() => {
    const out = [], seen = new Set();
    for (const el of document.querySelectorAll('div')) {
        const t = el.innerText || '';
        const m = t.match(/Library ID:\\s*(\\d+)/);
        if (!m || seen.has(m[1]) || !/Sponsored/.test(t) || t.length > 1400) continue;
        seen.add(m[1]);
        const adv = (t.match(/See ad details\\s+([\\s\\S]{1,120}?)\\s+Sponsored/) || [])[1] || '';
        const copy = ((t.split('Sponsored')[1] || '').split('Shop Now')[0] || '')
            .replace(/\\s+/g, ' ').trim().slice(0, 300);
        const started = (t.match(/Started running on ([0-9]{1,2} [A-Za-z]{3,} [0-9]{4})/) || [])[1] || '';
        out.push({id: m[1], adv: adv.trim(), copy, started});
    }
    return out.slice(0, 20);
}"""

_TTADS_EVAL = """() => {
    const out = [], seen = new Set();
    for (const c of document.querySelectorAll('div[class*="TopadsVideoCard_card__"]')) {
        const a = c.querySelector('a[href*="/topads/"]');
        if (!a || seen.has(a.href)) continue;
        seen.add(a.href);
        out.push({url: a.href, text: (c.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 300)});
    }
    return out.slice(0, 20);
}"""


@dataclass(frozen=True)
class CollectionInput:
    source: str
    keyword: str
    max_records: int = LIMITS["max_records"]
    max_age_days: int = 0


@dataclass
class CollectionOutcome:
    status: str
    items: list = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


def _published(create_time: object) -> str:
    try:
        return datetime.fromtimestamp(int(create_time), tz=timezone.utc).isoformat()
    except (TypeError, ValueError, OverflowError, OSError):
        return ""


def _parse_en_date(text: str) -> str:
    for fmt in ("%d %b %Y", "%d %B %Y"):
        try:
            return (
                datetime.strptime((text or "").strip(), fmt)
                .replace(tzinfo=timezone.utc)
                .isoformat()
            )
        except (TypeError, ValueError):
            continue
    return ""


def _items_from(payload: object) -> list[dict]:
    if not isinstance(payload, dict):
        return []
    data = payload.get("data")
    rows = data.get("items") if isinstance(data, dict) else payload.get("items")
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def _require_source(inp: CollectionInput, source: str) -> None:
    if inp.source not in SUPPORTED_SOURCES:
        raise ValueError(f"unsupported source: {inp.source}")
    if inp.source != source:
        raise ValueError(f"collector for {source} cannot run source {inp.source}")


def _cancelled(cancel_check) -> bool:
    return bool(cancel_check())


def _page_status(page) -> str | None:
    """Map observable page state to a structured outcome before parsing rows."""
    try:
        if getattr(page, "login_wall", lambda: False)():
            return "login_required"
        if getattr(page, "challenge", lambda: False)():
            return "challenge"
    except Exception:  # noqa: BLE001 - state probing must never fail a collection
        return None
    return None


def _safe_close(page) -> None:
    try:
        page.close()
    except Exception:  # noqa: BLE001 - a failed close is not a collection failure
        pass


def _item_rejected(source: str, url: object) -> bool:
    return not isinstance(url, str) or not item_url_allowed(source, url)


def collect_tiktok_local(
    inp: CollectionInput,
    page_factory,
    cancel_check=lambda: False,
    on_progress=None,
) -> CollectionOutcome:
    """Run one TikTok keyword search on an injected local page."""
    _require_source(inp, "tiktok")
    if _cancelled(cancel_check):
        return CollectionOutcome("cancelled")

    try:
        page = page_factory()
    except Exception:  # noqa: BLE001 - browser startup failure is a structured outcome
        return CollectionOutcome("crashed", errors=["tiktok: browser could not be opened"])
    captured: list[object] = []

    def on_response(response) -> None:
        if "/api/search/general/full/" in getattr(response, "url", ""):
            try:
                captured.append(response.json())
            except Exception:  # noqa: BLE001 - a broken response is ignored, not fatal
                pass

    try:
        try:
            if on_progress:
                on_progress("searching")
            page.on("response", on_response)
            page.goto(
                "https://www.tiktok.com/search?q=" + urllib.parse.quote(inp.keyword) + "&lang=en",
                wait_until="domcontentloaded",
            )
        except Exception:  # noqa: BLE001 - navigation failure is not an exception path
            return CollectionOutcome("crashed", errors=["tiktok: search page did not load"])
        if _cancelled(cancel_check):
            return CollectionOutcome("cancelled")
        page_state = _page_status(page)
        if page_state:
            return CollectionOutcome(page_state)
        if on_progress:
            on_progress("parsing")

        items: list[dict] = []
        rejected = 0
        for payload in captured:
            for row in _items_from(payload):
                video_id = str(row.get("id") or "")
                author = str((row.get("author") or {}).get("uniqueId") or "")
                if not video_id or not author:
                    continue
                url = f"https://www.tiktok.com/@{author}/video/{video_id}"
                if _item_rejected("tiktok", url):
                    rejected += 1
                    continue
                stats = row.get("stats") or {}
                items.append(
                    {
                        "url": url,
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
        if _cancelled(cancel_check):
            return CollectionOutcome("cancelled")
        errors = [f"tiktok: {rejected} rows had unsupported item urls"] if rejected else []
        return CollectionOutcome("done", items=items, errors=errors)
    finally:
        _safe_close(page)


def collect_fbads_local(
    inp: CollectionInput,
    page_factory,
    cancel_check=lambda: False,
    on_progress=None,
) -> CollectionOutcome:
    """Meta Ad Library active ads for a keyword (country TH), mapped like the legacy collector."""
    _require_source(inp, "fbads")
    if _cancelled(cancel_check):
        return CollectionOutcome("cancelled")
    try:
        page = page_factory()
    except Exception:  # noqa: BLE001
        return CollectionOutcome("crashed", errors=["fbads: browser could not be opened"])
    try:
        try:
            if on_progress:
                on_progress("loading ad library")
            page.goto(
                FBADS_URL + urllib.parse.quote_plus(inp.keyword),
                wait_until="domcontentloaded",
            )
            if _cancelled(cancel_check):
                return CollectionOutcome("cancelled")
            page_state = _page_status(page)
            if page_state:
                return CollectionOutcome(page_state)
            if on_progress:
                on_progress("waiting for ads to render")
            page.wait_for_timeout(12000)
            mouse = getattr(page, "mouse", None)
            for _ in range(3):
                if _cancelled(cancel_check):
                    return CollectionOutcome("cancelled")
                if mouse is not None:
                    mouse.wheel(0, 3000)
                page.wait_for_timeout(2500)
            if on_progress:
                on_progress("reading ad cards")
            raw = page.evaluate(_FBADS_EVAL)
        except Exception:  # noqa: BLE001 - page/provider failure becomes a structured outcome
            return CollectionOutcome("crashed", errors=["fbads: ad library did not load"])
        if _cancelled(cancel_check):
            return CollectionOutcome("cancelled")
        items, rejected = _fbads_items(inp, raw)
        errors: list[str] = []
        if rejected > 0:
            errors.append(f"fbads: {rejected} rows had unsupported item urls")
        if not items:
            errors.append("fbads: parsed 0 ads (page slow or markup changed — retry)")
        return CollectionOutcome("done", items=items, errors=errors)
    finally:
        _safe_close(page)


def _fbads_items(inp: CollectionInput, raw: object) -> tuple[list[dict], int]:
    items: list[dict] = []
    rejected = 0
    for row in raw if isinstance(raw, list) else []:
        if not isinstance(row, dict):
            continue
        ad_id = str(row.get("id") or "").strip()
        if not ad_id.isdigit():
            rejected += 1
            continue
        adv = str(row.get("adv") or "").strip()
        copy = str(row.get("copy") or "").strip()
        if not adv and not copy:
            continue
        url = f"https://www.facebook.com/ads/library/?id={ad_id}"
        if _item_rejected("fbads", url):
            rejected += 1
            continue
        if adv and copy:
            title = f"{adv}: {copy}"
        else:
            title = copy or adv or "Facebook ad"
        items.append(
            {
                "url": url,
                "title": title[:500],
                "body": copy,
                "source": "fbads",
                "keyword": inp.keyword,
                "author": adv,
                "channel_url": "",
                "score": 0,
                "views": None,
                "metric": "none",
                "created": str(row.get("started") or ""),
                "published": _parse_en_date(str(row.get("started") or "")),
                "asset": None,
            }
        )
        if len(items) >= inp.max_records:
            break
    return items, rejected


def collect_ttads_local(
    inp: CollectionInput,
    page_factory,
    cancel_check=lambda: False,
    on_progress=None,
) -> CollectionOutcome:
    """TikTok Creative Center Top Ads (TH, public), mapped like the legacy collector."""
    _require_source(inp, "ttads")
    if _cancelled(cancel_check):
        return CollectionOutcome("cancelled")
    period = TTCC_PERIOD.get(inp.max_age_days, 30)
    try:
        page = page_factory()
    except Exception:  # noqa: BLE001
        return CollectionOutcome("crashed", errors=["ttads: browser could not be opened"])
    try:
        try:
            if on_progress:
                on_progress("loading top ads")
            page.goto(
                TTADS_URL.format(period=period),
                wait_until="domcontentloaded",
            )
            if _cancelled(cancel_check):
                return CollectionOutcome("cancelled")
            page_state = _page_status(page)
            if page_state:
                return CollectionOutcome(page_state)
            if on_progress:
                on_progress("waiting for cards to render")
            page.wait_for_timeout(12000)
            if hasattr(page, "keyboard"):
                page.keyboard.press("Escape")
                page.wait_for_timeout(1000)
            if on_progress:
                on_progress("reading ad cards")
            raw = page.evaluate(_TTADS_EVAL)
        except Exception:  # noqa: BLE001
            return CollectionOutcome("crashed", errors=["ttads: top ads page did not load"])
        if _cancelled(cancel_check):
            return CollectionOutcome("cancelled")
        items, rejected = _ttads_items(inp, raw)
        errors: list[str] = []
        if rejected > 0:
            errors.append(f"ttads: {rejected} rows had unsupported item urls")
        if not items:
            errors.append("ttads: parsed 0 ads (page slow or markup changed — retry)")
        return CollectionOutcome("done", items=items, errors=errors)
    finally:
        _safe_close(page)


def _ttads_items(inp: CollectionInput, raw: object) -> tuple[list[dict], int]:
    items: list[dict] = []
    rejected = 0
    for row in raw if isinstance(raw, list) else []:
        if not isinstance(row, dict):
            continue
        url = row.get("url")
        if _item_rejected("ttads", url):
            rejected += 1
            continue
        text = str(row.get("text") or "")
        match = re.search(r"(\d+)\s+Likes?", text)
        score = int(match.group(1)) if match else 0
        title = text.split(" Likes")[0] if " Likes" in text else text
        title = re.sub(r"\s+\d+$", "", title).strip() or text[:80]
        items.append(
            {
                "url": url,
                "title": title[:500],
                "body": text,
                "source": "ttads",
                "keyword": inp.keyword,
                "author": "",
                "channel_url": "",
                "score": score,
                "views": None,
                "metric": "likes",
                "created": "",
                "published": "",
                "asset": None,
            }
        )
        if len(items) >= inp.max_records:
            break
    return items, rejected


def collect_local(inp: CollectionInput, page_factory, cancel_check=lambda: False, on_progress=None):
    """Dispatch to the storage-free collector for a supported source."""
    collectors = {
        "tiktok": collect_tiktok_local,
        "fbads": collect_fbads_local,
        "ttads": collect_ttads_local,
    }
    collector = collectors.get(inp.source)
    if collector is None:
        raise ValueError(f"unsupported source: {inp.source}")
    return collector(inp, page_factory, cancel_check=cancel_check, on_progress=on_progress)
