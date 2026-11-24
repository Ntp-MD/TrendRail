"""Public Thai rankings. Profile keywords filter titles; * selects the whole feed."""

from __future__ import annotations

from datetime import timedelta
from urllib.parse import quote, urlencode
from xml.etree import ElementTree

from ..contract import RawRecord, utc_now
from ..http import TransportError, fetch_json
from ..registry import Connector
from .gnews import _published, fetch_rss

TRENDS = "https://trends.google.com/trending/rss?geo=TH"
PAGEVIEWS = "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access"


def _searches(connector: Connector):
    root = ElementTree.fromstring(fetch_rss(TRENDS))
    channel = root.find("channel")
    if channel is None:
        raise TransportError("invalid Google Trends RSS")
    for item in channel.findall("item"):
        title = (item.findtext("title") or "").strip()
        if not title:
            continue
        query = urlencode({"geo": "TH", "q": title})
        traffic = (item.findtext("{*}approx_traffic") or "").strip()
        yield RawRecord(
            source=connector.source,
            connector_id=connector.connector_id,
            source_item_id=title.casefold(),
            url=f"https://trends.google.com/trends/explore?{query}",
            title=title,
            published_at=_published(item.findtext("pubDate") or ""),
            raw_source_ref={"approx_traffic": traffic},
        )


def _articles(connector: Connector):
    day = (utc_now() - timedelta(days=2)).date()
    payload = fetch_json(f"{PAGEVIEWS}/{day:%Y/%m/%d}")
    items = payload.get("items")
    if not items or not isinstance(items[0].get("articles"), list):
        raise TransportError("invalid Wikipedia pageviews response")
    for article in items[0]["articles"]:
        slug = article["article"]
        if slug in {"หน้าหลัก", "Main_Page", "-"} or slug.startswith(("พิเศษ:", "Special:")):
            continue
        yield RawRecord(
            source=connector.source,
            connector_id=connector.connector_id,
            source_item_id=slug,
            url="https://th.wikipedia.org/wiki/" + quote(slug, safe=""),
            title=slug.replace("_", " "),
            published_at=day.isoformat(),
            numeric_signal=article["views"],
            signal_unit="views",
            raw_source_ref={"rank": article["rank"], "date": day.isoformat()},
        )


def fetch(keyword: str, limit: int, connector: Connector) -> list[RawRecord]:
    rows = _searches(connector) if connector.source == "google_trends" else _articles(connector)
    term = keyword.strip().casefold()
    records = []
    for row in rows:
        if term == "*" or term in row.title.casefold():
            records.append(row)
            if len(records) >= limit:
                break
    return records
