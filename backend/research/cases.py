"""Fixture case, fixture feeds and pages, plus a loader for owner-confirmed inputs.

Everything in this module is invented test data on reserved ``.example`` domains. It is a
fixture pass that establishes adapter and pipeline behavior only; it is not evidence about
a real Bangkok restaurant or the live market. The RSS feeds are parsed by the existing
Google News adapter (its single network seam is stubbed), so RSS handling is not
duplicated here.
"""

from __future__ import annotations

import json
from html import escape
from pathlib import Path
from typing import Any, Callable

from collectors.adapters import gnews
from collectors.contract import RawRecord
from collectors.http import TransportError
from collectors.registry import get_connector

from .extraction import FetchedPage
from .pilot import PilotCase
from .planner import (
    BusinessContext,
    Competitor,
    ResearchQuestion,
    Topic,
    known_topics,
    plan_queries,
)

FIXTURE_CASE_ID = "fixtures"
FIXTURE_WORKSPACE = "ws-fixture-bangkok"
FIXTURE_CITY = "Bangkok"
FIXTURE_MARKET = "Thailand"
FIXTURE_INDUSTRY = "Japanese restaurant"

PUBLISHER_ARTICLE_URL = "https://www.bangkokpost.example/lifestyle/sushi-house-lunch-set"
PUBLISHER_ARTICLE_TITLE = "Sushi House Sukhumvit adds a weekday lunch set - Bangkok Post"
SYNDICATED_COPY_URL = "https://www.siamnews.example/sushi-house-lunch-set"
DUPLICATE_ARTICLE_URL = f"{PUBLISHER_ARTICLE_URL}?utm_source=gnews"
COMPETITOR_OFFERS_URL = "https://www.ramen-taro.example/offers/lunch"
SAME_NAME_CHIANG_MAI_URL = "https://www.chiangmaieats.example/ramen-taro-chiang-mai"
MARKET_ARTICLE_URL = "https://www.thailandfoodnews.example/bangkok-lunch-promotions"
UNSUPPORTED_PAGE_URL = "https://www.example.org/bangkok-lunch-menu.pdf"

PUBLISHER_A = "Bangkok Post"
SYNDICATOR = "Siam News"
COMPETITOR_B = "Ramen Taro"


def fixture_context() -> BusinessContext:
    """Confirmed context for an invented, clearly labeled Bangkok Japanese restaurant."""
    lunch = known_topics()["lunch_offers"]
    return BusinessContext(
        workspace=FIXTURE_WORKSPACE,
        business_name="Sakura House",
        products=("Japanese lunch sets", "sushi", "ramen"),
        audience="Office workers in Sukhumvit looking for a weekday lunch",
        city=FIXTURE_CITY,
        market=FIXTURE_MARKET,
        industry=FIXTURE_INDUSTRY,
        language="en",
        competitors=(
            Competitor(
                name="Sushi House Sukhumvit",
                aliases=("Sushi House",),
                urls=("https://www.sushi-house-sukhumvit.example",),
            ),
            Competitor(
                name="Ramen Taro",
                aliases=("Taro Ramen",),
                urls=("https://www.ramen-taro.example",),
            ),
            Competitor(
                name="Kome Kitchen",
                aliases=("Kome",),
                urls=("https://www.kome-kitchen.example",),
            ),
        ),
        topics=(lunch,),
    )


def fixture_question() -> ResearchQuestion:
    return ResearchQuestion(
        text="Which nearby lunch offers should we respond to?",
        topic_id="lunch_offers",
    )


def fixture_case() -> PilotCase:
    return PilotCase(
        case_id=FIXTURE_CASE_ID,
        label="fixtures (invented Bangkok Japanese restaurant, not live market data)",
        context=fixture_context(),
        question=fixture_question(),
        fixture=True,
    )


def _rss_item(title: str, url: str, published: str, source: str, source_url: str) -> str:
    return (
        "<item>"
        f"<title>{escape(title)}</title>"
        f"<link>{escape(url)}</link>"
        f"<pubDate>{published}</pubDate>"
        f'<source url="{escape(source_url)}">{escape(source)}</source>'
        "</item>"
    )


def _rss(*items: str) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<rss version="2.0"><channel><title>fixture feed</title>'
        + "".join(items)
        + "</channel></rss>"
    )


FIXTURE_FEED_COMPETITOR_A = _rss(
    _rss_item(
        PUBLISHER_ARTICLE_TITLE,
        PUBLISHER_ARTICLE_URL,
        "Tue, 18 Nov 2026 03:00:00 GMT",
        PUBLISHER_A,
        "https://www.bangkokpost.example",
    ),
    _rss_item(
        PUBLISHER_ARTICLE_TITLE,
        SYNDICATED_COPY_URL,
        "Wed, 19 Nov 2026 02:00:00 GMT",
        SYNDICATOR,
        "https://www.siamnews.example",
    ),
)

FIXTURE_FEED_COMPETITOR_B = _rss(
    _rss_item(
        "Ramen Taro lunch set and weekday offers - Ramen Taro",
        COMPETITOR_OFFERS_URL,
        "Mon, 17 Nov 2026 04:00:00 GMT",
        COMPETITOR_B,
        "https://www.ramen-taro.example",
    ),
    _rss_item(
        "Ramen Taro opens a Chiang Mai lunch counter - Chiang Mai Eats",
        SAME_NAME_CHIANG_MAI_URL,
        "Sun, 16 Nov 2026 04:00:00 GMT",
        "Chiang Mai Eats",
        "https://www.chiangmaieats.example",
    ),
)

FIXTURE_FEED_MARKET = _rss(
    _rss_item(
        "Bangkok Japanese restaurants test weekday lunch promotions - Thailand Food News",
        MARKET_ARTICLE_URL,
        "Thu, 19 Nov 2026 05:00:00 GMT",
        "Thailand Food News",
        "https://www.thailandfoodnews.example",
    ),
    _rss_item(
        "Bangkok lunch menu price list (PDF) - Example",
        UNSUPPORTED_PAGE_URL,
        "Thu, 19 Nov 2026 06:00:00 GMT",
        "Example",
        "https://www.example.org",
    ),
    _rss_item(
        PUBLISHER_ARTICLE_TITLE,
        DUPLICATE_ARTICLE_URL,
        "Wed, 19 Nov 2026 02:00:00 GMT",
        PUBLISHER_A,
        "https://www.bangkokpost.example",
    ),
)


def _html_page(
    title: str,
    body: str,
    *,
    description: str = "",
    published: str | None = None,
    json_ld: str | None = None,
    canonical: str | None = None,
    lang: str = "en",
) -> bytes:
    head = ['<meta charset="utf-8">', f"<title>{escape(title)}</title>"]
    if description:
        head.append(f'<meta name="description" content="{escape(description, quote=True)}">')
    if canonical:
        head.append(f'<link rel="canonical" href="{escape(canonical, quote=True)}">')
    if published:
        head.append(
            f'<meta property="article:published_time" content="{escape(published, quote=True)}">'
        )
    if json_ld:
        head.append(f'<script type="application/ld+json">{json_ld}</script>')
    markup = (
        "<!doctype html>"
        f'<html lang="{escape(lang, quote=True)}"><head>' + "".join(head) + "</head><body>"
        "<nav><a href='/'>Home</a> | Subscribe</nav>"
        "<main>" + body + "</main>"
        "<script>window.tracker = function () { return 'not readable text'; };</script>"
        "<footer>Fixture footer that must never be quoted.</footer>"
        "</body></html>"
    )
    return markup.encode("utf-8")


def _publisher_article_page() -> bytes:
    return _html_page(
        PUBLISHER_ARTICLE_TITLE,
        "<article><h1>Sushi House Sukhumvit adds a weekday lunch set</h1>"
        "<p>Sushi House Sukhumvit will serve a weekday lunch set from 11:00 to 14:00 at its "
        "Sukhumvit branch in Bangkok.</p>"
        "<p>The lunch set costs 299 baht and includes miso soup and a drink.</p></article>",
        description="Fixture publisher article about a Bangkok Japanese restaurant lunch set.",
        published="2026-11-18T10:00:00+07:00",
        canonical=PUBLISHER_ARTICLE_URL,
    )


def _syndicated_copy_page() -> bytes:
    return _html_page(
        PUBLISHER_ARTICLE_TITLE,
        "<article><h1>Sushi House Sukhumvit adds a weekday lunch set</h1>"
        "<p>Sushi House Sukhumvit will serve a weekday lunch set from 11:00 to 14:00 at its "
        "Sukhumvit branch in Bangkok, according to a syndicated copy.</p></article>",
        description="Syndicated copy of the fixture publisher article.",
        published="2026-11-19T09:00:00+07:00",
        canonical=SYNDICATED_COPY_URL,
    )


def _competitor_offers_page() -> bytes:
    return _html_page(
        "Lunch offers | Ramen Taro Bangkok",
        "<article><h1>Lunch offers</h1>"
        "<p>Ramen Taro serves a weekday lunch set from 199 baht at our Bangkok shop, "
        "including a drink.</p></article>",
        description="Ramen Taro's own lunch offers page.",
        canonical=COMPETITOR_OFFERS_URL,
    )


def _same_name_chiang_mai_page() -> bytes:
    return _html_page(
        "Ramen Taro opens a Chiang Mai lunch counter",
        "<article><h1>Ramen Taro opens a Chiang Mai lunch counter</h1>"
        "<p>Ramen Taro now serves a lunch set from its new Chiang Mai counter, far from "
        "the target market.</p></article>",
        description="Same-name restaurant in Chiang Mai.",
        canonical=SAME_NAME_CHIANG_MAI_URL,
    )


def _market_article_page() -> bytes:
    json_ld = (
        '{"@context": "https://schema.org", "@type": "NewsArticle", '
        '"datePublished": "2026-11-19T12:00:00+07:00"}'
    )
    return _html_page(
        "Bangkok Japanese restaurants test weekday lunch promotions - Thailand Food News",
        "<article><h1>Bangkok Japanese restaurants test weekday lunch promotions</h1>"
        "<p>Several Bangkok Japanese restaurants are testing weekday lunch promotions to win "
        "office workers, according to a fixture trade report.</p></article>",
        description="Fixture market article about lunch promotions in Bangkok.",
        json_ld=json_ld,
        canonical=MARKET_ARTICLE_URL,
    )


def fixture_pages() -> dict[str, FetchedPage]:
    """Injected page bytes keyed by the discovery URL the pilot would fetch."""
    return {
        PUBLISHER_ARTICLE_URL: FetchedPage(
            body=_publisher_article_page(), content_type="text/html; charset=utf-8"
        ),
        SYNDICATED_COPY_URL: FetchedPage(
            body=_syndicated_copy_page(), content_type="text/html; charset=utf-8"
        ),
        COMPETITOR_OFFERS_URL: FetchedPage(
            body=_competitor_offers_page(), content_type="text/html; charset=utf-8"
        ),
        SAME_NAME_CHIANG_MAI_URL: FetchedPage(
            body=_same_name_chiang_mai_page(), content_type="text/html; charset=utf-8"
        ),
        MARKET_ARTICLE_URL: FetchedPage(
            body=_market_article_page(), content_type="text/html; charset=utf-8"
        ),
        UNSUPPORTED_PAGE_URL: FetchedPage(
            body=b"%PDF-1.4\nfixture binary payload, not an HTML document\n",
            content_type="application/pdf",
        ),
    }


def _records_from_fixture_feed(keyword: str, xml: str, limit: int) -> list[RawRecord]:
    """Parse fixture RSS with the real adapter, stubbing only its network function."""
    connector = get_connector("gnews_search")
    original = gnews._fetch
    gnews._fetch = lambda _keyword: xml.encode("utf-8")
    try:
        return gnews.fetch(keyword, limit, connector)
    finally:
        gnews._fetch = original


def fixture_discovery_fetch() -> Callable[[str, int], list[RawRecord]]:
    """Discovery transport for the fixture case, including one provider failure."""
    case = fixture_case()
    queries = plan_queries(case.context, case.question)
    query_by_entity = {query.intended_entity: query.query for query in queries}
    feed_by_query = {
        query_by_entity["Sushi House Sukhumvit"]: FIXTURE_FEED_COMPETITOR_A,
        query_by_entity["Ramen Taro"]: FIXTURE_FEED_COMPETITOR_B,
        query_by_entity[f"market:{case.context.city}"]: FIXTURE_FEED_MARKET,
    }
    failing_query = query_by_entity["Kome Kitchen"]

    def fetch(keyword: str, limit: int) -> list[RawRecord]:
        if keyword == failing_query:
            raise TransportError("HTTP Error 429: Too Many Requests")
        xml = feed_by_query.get(keyword)
        if xml is None:
            return []
        return _records_from_fixture_feed(keyword, xml, limit)

    return fetch


def fixture_page_fetch(url: str) -> FetchedPage | None:
    """Page transport for the fixture case; an unknown URL is simply unavailable."""
    return fixture_pages().get(url)


def _required_str(payload: dict[str, Any], key: str, where: str) -> str:
    value = payload.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{where}.{key} must be a non-empty string")
    return value.strip()


def _string_tuple(value: Any, where: str) -> tuple[str, ...]:
    if value is None:
        return ()
    if not isinstance(value, (list, tuple)) or not all(isinstance(item, str) for item in value):
        raise ValueError(f"{where} must be a list of strings")
    return tuple(item.strip() for item in value if item.strip())


def _topic_from_payload(payload: dict[str, Any]) -> Topic:
    topic_id = _required_str(payload, "id", "topics[]")
    base = known_topics().get(topic_id)
    label = payload.get("label") or (base.label if base else "")
    if not isinstance(label, str) or not label.strip():
        raise ValueError(f"topic '{topic_id}' needs a label")
    terms_th = _string_tuple(
        payload.get("terms_th", base.terms_th if base else None), f"topic '{topic_id}'.terms_th"
    )
    terms_en = _string_tuple(
        payload.get("terms_en", base.terms_en if base else None), f"topic '{topic_id}'.terms_en"
    )
    if not terms_th or not terms_en:
        raise ValueError(f"topic '{topic_id}' needs Thai and English terms")
    intent = payload.get("intent") or (base.intent if base else "")
    return Topic(
        id=topic_id,
        label=label.strip(),
        terms_th=terms_th,
        terms_en=terms_en,
        intent=str(intent),
    )


def context_from_payload(payload: dict[str, Any]) -> BusinessContext:
    """Build a confirmed context from an owner-supplied inputs object."""
    if not isinstance(payload, dict):
        raise ValueError("business_context must be a JSON object")
    language = payload.get("language", "en")
    if language not in ("th", "en"):
        raise ValueError("business_context.language must be 'th' or 'en'")
    competitors_payload = payload.get("competitors")
    if not isinstance(competitors_payload, list) or not competitors_payload:
        raise ValueError("business_context.competitors must be a non-empty list")
    competitors: list[Competitor] = []
    for index, item in enumerate(competitors_payload):
        if not isinstance(item, dict):
            raise ValueError(f"business_context.competitors[{index}] must be an object")
        competitors.append(
            Competitor(
                name=_required_str(item, "name", f"competitors[{index}]"),
                aliases=_string_tuple(item.get("aliases"), f"competitors[{index}].aliases"),
                urls=_string_tuple(item.get("urls"), f"competitors[{index}].urls"),
                confirmed=bool(item.get("confirmed", True)),
            )
        )
    topics_payload = payload.get("topics")
    if not isinstance(topics_payload, list) or not topics_payload:
        raise ValueError("business_context.topics must be a non-empty list")
    topics = tuple(
        _topic_from_payload(item if isinstance(item, dict) else {}) for item in topics_payload
    )
    return BusinessContext(
        workspace=_required_str(payload, "workspace", "business_context"),
        business_name=_required_str(payload, "business_name", "business_context"),
        products=_string_tuple(payload.get("products"), "business_context.products"),
        audience=str(payload.get("audience", "")).strip(),
        city=_required_str(payload, "city", "business_context"),
        market=str(payload.get("market", "")).strip(),
        industry=_required_str(payload, "industry", "business_context"),
        language=language,
        competitors=tuple(competitors),
        topics=topics,
    )


def load_inputs(path: str | Path) -> tuple[BusinessContext, ResearchQuestion]:
    """Load owner-confirmed inputs JSON: ``{"business_context": {...}, "question": {...}}``."""
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("inputs JSON root must be an object")
    context_payload = payload.get("business_context")
    question_payload = payload.get("question")
    if not isinstance(question_payload, dict):
        raise ValueError("question must be an object")
    context = context_from_payload(context_payload if isinstance(context_payload, dict) else {})
    question = ResearchQuestion(
        text=_required_str(question_payload, "text", "question"),
        topic_id=str(question_payload.get("topic_id", "")).strip(),
    )
    return context, question


def example_inputs_payload() -> dict[str, Any]:
    """A clearly labeled, owner-editable JSON skeleton matching :func:`load_inputs`."""
    case = fixture_case()
    return {
        "note": (
            "INVENTED FIXTURE INPUTS. Replace every value with owner-confirmed data and "
            "review permitted sources before any live run."
        ),
        "business_context": case.context.as_dict(),
        "question": case.question.as_dict(),
    }
