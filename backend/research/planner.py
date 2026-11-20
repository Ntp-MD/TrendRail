"""Deterministic four-query planner for the research pilot.

One query per confirmed competitor and one market query are built from the confirmed
business context, the selected topic and the confirmed language. Pure functions only:
no network, no storage, no provider import. The planner never guesses a topic: a
missing or unconfirmed topic raises a structured :class:`PlanningError` whose code is
``topic_required``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

PROVIDER = "gnews"
REQUIRED_COMPETITORS = 3
DEFAULT_MAX_RESULTS = 5
MAX_PAGES_PER_QUERY = 2
SUPPORTED_LANGUAGES = ("th", "en")

_COMPETITOR_TEMPLATES = {
    "en": "{name} {term}",
    "th": "{name} {term}",
}
_MARKET_TEMPLATES = {
    "en": "{term} {city} {industry}",
    "th": "{term} {city} {industry}",
}


@dataclass(frozen=True)
class Competitor:
    """A workspace-confirmed competitor with stable identity for attribution."""

    name: str
    aliases: tuple[str, ...] = ()
    urls: tuple[str, ...] = ()
    confirmed: bool = True

    def identifiers(self) -> tuple[str, ...]:
        return (self.name, *self.aliases)

    def as_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "aliases": list(self.aliases),
            "urls": list(self.urls),
            "confirmed": self.confirmed,
        }


@dataclass(frozen=True)
class Topic:
    """A confirmed focus topic with the terms used to build discovery queries."""

    id: str
    label: str
    terms_th: tuple[str, ...]
    terms_en: tuple[str, ...]
    intent: str

    def terms(self, language: str) -> tuple[str, ...]:
        if language == "th":
            return self.terms_th
        if language == "en":
            return self.terms_en
        raise ValueError(f"unsupported language: {language}")

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label": self.label,
            "terms_th": list(self.terms_th),
            "terms_en": list(self.terms_en),
            "intent": self.intent,
        }


@dataclass(frozen=True)
class BusinessContext:
    """Confirmed business context saved with a research run."""

    workspace: str
    business_name: str
    products: tuple[str, ...]
    audience: str
    city: str
    market: str
    industry: str
    language: str
    competitors: tuple[Competitor, ...]
    topics: tuple[Topic, ...]

    def as_dict(self) -> dict[str, Any]:
        return {
            "workspace": self.workspace,
            "business_name": self.business_name,
            "products": list(self.products),
            "audience": self.audience,
            "city": self.city,
            "market": self.market,
            "industry": self.industry,
            "language": self.language,
            "competitors": [competitor.as_dict() for competitor in self.competitors],
            "topics": [topic.as_dict() for topic in self.topics],
        }


@dataclass(frozen=True)
class ResearchQuestion:
    """The owner's free-text question plus the confirmed focus topic it maps to."""

    text: str
    topic_id: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {"text": self.text, "topic_id": self.topic_id}


@dataclass(frozen=True)
class PlannedQuery:
    """One bounded discovery query inside the four-query pilot plan."""

    query: str
    purpose: str
    intended_entity: str
    provider: str
    max_results: int
    page: int
    topic_id: str
    language: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "query": self.query,
            "purpose": self.purpose,
            "intended_entity": self.intended_entity,
            "provider": self.provider,
            "max_results": self.max_results,
            "page": self.page,
            "topic_id": self.topic_id,
            "language": self.language,
        }


class PlanningError(ValueError):
    """Structured planning failure, safe to show as a research outcome."""

    def __init__(self, code: str, message: str, **details: Any) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details

    def as_dict(self) -> dict[str, Any]:
        return {
            "ok": False,
            "error": {"code": self.code, "message": self.message, "details": self.details},
        }


_CATALOGUE: dict[str, Topic] = {
    "lunch_offers": Topic(
        id="lunch_offers",
        label="Lunch offers",
        terms_th=("โปรโมชั่นกลางวัน", "เซตกลางวัน", "ข้าวเที่ยง"),
        terms_en=("lunch special", "lunch set", "lunch promotion"),
        intent="offer",
    ),
    "menu_pricing": Topic(
        id="menu_pricing",
        label="Menu pricing",
        terms_th=("ราคาเมนู", "ราคาอาหาร"),
        terms_en=("menu price", "menu pricing"),
        intent="pricing",
    ),
}


def known_topics() -> dict[str, Topic]:
    """Topic catalogue the pilot can plan for; keeps the topic-variation rule testable."""
    return dict(_CATALOGUE)


def _require_text(value: str, code: str, message: str) -> None:
    if not value.strip():
        raise PlanningError(code, message)


def _validate_context(context: BusinessContext) -> None:
    if context.language not in SUPPORTED_LANGUAGES:
        raise PlanningError(
            "unsupported_language",
            f"language must be one of {SUPPORTED_LANGUAGES}",
            language=context.language,
        )
    _require_text(context.city, "empty_city", "market city is required before planning")
    _require_text(context.industry, "empty_industry", "industry is required before planning")

    if not context.competitors:
        raise PlanningError(
            "missing_confirmations",
            "three confirmed competitors are required before planning",
            competitors=0,
        )
    unconfirmed = [c.name for c in context.competitors if not c.confirmed or not c.name.strip()]
    if unconfirmed:
        raise PlanningError(
            "missing_confirmations",
            "every competitor must be confirmed with a stable name",
            unconfirmed=unconfirmed,
        )
    if len(context.competitors) != REQUIRED_COMPETITORS:
        raise PlanningError(
            "competitor_count",
            f"exactly {REQUIRED_COMPETITORS} confirmed competitors are required",
            competitors=len(context.competitors),
        )


def _select_topic(context: BusinessContext, question: ResearchQuestion) -> Topic:
    confirmed = {topic.id: topic for topic in context.topics}
    topic_id = question.topic_id.strip()
    if not confirmed:
        raise PlanningError(
            "topic_required",
            "select or enter a confirmed focus topic before enqueueing research",
            confirmed_topics=[],
        )
    if not topic_id:
        raise PlanningError(
            "topic_required",
            "select or enter a confirmed focus topic before enqueueing research",
            confirmed_topics=sorted(confirmed),
        )
    topic = confirmed.get(topic_id)
    if topic is None:
        raise PlanningError(
            "unknown_topic",
            f"topic '{topic_id}' is not confirmed for this workspace",
            topic_id=topic_id,
            confirmed_topics=sorted(confirmed),
        )
    if not topic.terms(context.language):
        raise PlanningError(
            "topic_required",
            f"topic '{topic_id}' has no confirmed terms in language '{context.language}'",
            topic_id=topic_id,
            language=context.language,
        )
    return topic


def plan_queries(context: BusinessContext, question: ResearchQuestion) -> tuple[PlannedQuery, ...]:
    """Return exactly four queries: three competitors (declaration order) then market."""
    _validate_context(context)
    topic = _select_topic(context, question)
    if not question.text.strip():
        raise PlanningError(
            "question_required",
            "a confirmed research question is required before planning",
        )

    term = topic.terms(context.language)[0]
    city = context.city.strip()
    industry = context.industry.strip()
    competitor_template = _COMPETITOR_TEMPLATES[context.language]
    market_template = _MARKET_TEMPLATES[context.language]

    queries: list[PlannedQuery] = []
    for competitor in context.competitors:
        queries.append(
            PlannedQuery(
                query=competitor_template.format(name=competitor.name.strip(), term=term),
                purpose="competitor",
                intended_entity=competitor.name.strip(),
                provider=PROVIDER,
                max_results=DEFAULT_MAX_RESULTS,
                page=1,
                topic_id=topic.id,
                language=context.language,
            )
        )
    queries.append(
        PlannedQuery(
            query=market_template.format(term=term, city=city, industry=industry),
            purpose="market",
            intended_entity=f"market:{city}",
            provider=PROVIDER,
            max_results=DEFAULT_MAX_RESULTS,
            page=1,
            topic_id=topic.id,
            language=context.language,
        )
    )
    return tuple(queries)
