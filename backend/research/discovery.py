"""Bounded discovery over the existing Google News collector adapter.

The orchestrator is pure: an injected transport returns :class:`RawRecord` rows, provider
failures become coverage outcomes instead of crashes, canonical URLs are deduplicated
while every query keeps its own row, and the planner's per-query limit bounds the work.
:func:`gnews_fetch` is the live transport seam and is only called by the explicit live
probe; importing this module performs no network access.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from collectors.adapters import gnews
from collectors.contract import RawRecord
from collectors.quality import canonicalize_url
from collectors.registry import get_connector

from .planner import PlannedQuery

Fetch = Callable[[str, int], list[RawRecord]]

PROVIDER = "gnews"
MAX_ERROR_DETAIL = 300


def normalize_provider_error(exc: BaseException) -> tuple[str, str]:
    """Normalize a provider failure into a coverage kind plus bounded detail."""
    detail = (str(exc).strip() or exc.__class__.__name__)[:MAX_ERROR_DETAIL]
    lowered = detail.lower()
    if "429" in lowered or "too many requests" in lowered or "rate limit" in lowered:
        return "rate_limited", detail
    if "quota" in lowered or "budget" in lowered:
        return "quota_exhausted", detail
    if "timeout" in lowered or "timed out" in lowered:
        return "timeout", detail
    if "invalid rss" in lowered or "invalid json" in lowered or "invalid response" in lowered:
        return "invalid_response", detail
    return "provider_error", detail


@dataclass(frozen=True)
class DiscoveredLink:
    """One discovery result link as seen inside one query row."""

    title: str
    url: str
    canonical_url: str
    published: str | None
    rank: int
    skip_reason: str | None = None
    duplicate_of: str | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "title": self.title,
            "url": self.url,
            "canonical_url": self.canonical_url,
            "published": self.published,
            "rank": self.rank,
            "skip_reason": self.skip_reason,
            "duplicate_of": self.duplicate_of,
        }


@dataclass(frozen=True)
class QueryResult:
    """One planned query and its bounded discovery outcome."""

    query: str
    entity: str
    provider: str
    ok: bool
    provider_error: str | None
    provider_error_kind: str | None
    results: tuple[DiscoveredLink, ...]
    purpose: str = ""
    topic_id: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {
            "query": self.query,
            "entity": self.entity,
            "purpose": self.purpose,
            "topic_id": self.topic_id,
            "provider": self.provider,
            "ok": self.ok,
            "provider_error": self.provider_error,
            "provider_error_kind": self.provider_error_kind,
            "results": [link.as_dict() for link in self.results],
        }


@dataclass(frozen=True)
class DiscoveredDocument:
    """A canonical document discovered once, compatible with many query references."""

    canonical_url: str
    title: str
    published: str | None
    first_query: str
    entity: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "canonical_url": self.canonical_url,
            "title": self.title,
            "published": self.published,
            "first_query": self.first_query,
            "entity": self.entity,
        }


@dataclass(frozen=True)
class DiscoveryRun:
    """All four query rows plus the deduplicated document set."""

    rows: tuple[QueryResult, ...]
    documents: tuple[DiscoveredDocument, ...]
    provider: str = PROVIDER

    def as_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "rows": [row.as_dict() for row in self.rows],
            "documents": [document.as_dict() for document in self.documents],
        }


def _published(record: RawRecord) -> str | None:
    value = getattr(record, "published_at", None)
    return value if isinstance(value, str) and value.strip() else None


def run_discovery(
    queries: tuple[PlannedQuery, ...] | list[PlannedQuery], fetch: Fetch | None = None
) -> DiscoveryRun:
    """Run the planned queries through the injected transport.

    ``fetch`` takes ``(query_text, limit)`` and returns ``RawRecord`` rows. The default is
    the live Google News transport, so tests and the fixture experiment inject a fake.
    """
    transport = fetch or gnews_fetch
    rows: list[QueryResult] = []
    documents: list[DiscoveredDocument] = []
    seen_canonical: dict[str, str] = {}

    for planned in queries:
        try:
            records = transport(planned.query, planned.max_results)
        except Exception as exc:  # noqa: BLE001 - provider failures are coverage outcomes
            kind, detail = normalize_provider_error(exc)
            rows.append(
                QueryResult(
                    query=planned.query,
                    entity=planned.intended_entity,
                    provider=planned.provider or PROVIDER,
                    ok=False,
                    provider_error=f"{kind}: {detail}",
                    provider_error_kind=kind,
                    results=(),
                    purpose=planned.purpose,
                    topic_id=planned.topic_id,
                )
            )
            continue

        if not isinstance(records, (list, tuple)):
            detail = f"transport returned {type(records).__name__}"
            rows.append(
                QueryResult(
                    query=planned.query,
                    entity=planned.intended_entity,
                    provider=planned.provider or PROVIDER,
                    ok=False,
                    provider_error=f"invalid_response: {detail}",
                    provider_error_kind="invalid_response",
                    results=(),
                    purpose=planned.purpose,
                    topic_id=planned.topic_id,
                )
            )
            continue

        limit = max(0, planned.max_results)
        links: list[DiscoveredLink] = []
        seen_in_query: set[str] = set()
        for rank, record in enumerate(list(records)[:limit], start=1):
            title = (getattr(record, "title", "") or "").strip()
            url = (getattr(record, "url", "") or "").strip()
            published = _published(record)
            if not title or not url:
                links.append(
                    DiscoveredLink(
                        title=title,
                        url=url,
                        canonical_url="",
                        published=published,
                        rank=rank,
                        skip_reason="malformed",
                    )
                )
                continue
            try:
                canonical = canonicalize_url(url)
            except ValueError:
                links.append(
                    DiscoveredLink(
                        title=title,
                        url=url,
                        canonical_url="",
                        published=published,
                        rank=rank,
                        skip_reason="invalid_url",
                    )
                )
                continue
            if canonical in seen_in_query:
                links.append(
                    DiscoveredLink(
                        title=title,
                        url=url,
                        canonical_url=canonical,
                        published=published,
                        rank=rank,
                        skip_reason="duplicate_in_query",
                        duplicate_of=canonical,
                    )
                )
                continue
            seen_in_query.add(canonical)
            if canonical in seen_canonical:
                links.append(
                    DiscoveredLink(
                        title=title,
                        url=url,
                        canonical_url=canonical,
                        published=published,
                        rank=rank,
                        skip_reason="duplicate_across_queries",
                        duplicate_of=canonical,
                    )
                )
                continue
            seen_canonical[canonical] = planned.query
            documents.append(
                DiscoveredDocument(
                    canonical_url=canonical,
                    title=title,
                    published=published,
                    first_query=planned.query,
                    entity=planned.intended_entity,
                )
            )
            links.append(
                DiscoveredLink(
                    title=title,
                    url=url,
                    canonical_url=canonical,
                    published=published,
                    rank=rank,
                )
            )

        rows.append(
            QueryResult(
                query=planned.query,
                entity=planned.intended_entity,
                provider=planned.provider or PROVIDER,
                ok=True,
                provider_error=None,
                provider_error_kind=None,
                results=tuple(links),
                purpose=planned.purpose,
                topic_id=planned.topic_id,
            )
        )

    return DiscoveryRun(rows=tuple(rows), documents=tuple(documents))


def gnews_fetch(keyword: str, limit: int) -> list[RawRecord]:
    """Live Google News RSS discovery through the existing adapter and connector."""
    connector = get_connector("gnews_search")
    return gnews.fetch(keyword, limit, connector)
