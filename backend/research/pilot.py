"""Four-query research pilot: plan, discover, extract, attribute and report coverage.

The pilot is storage-independent: discovery and page bytes are injected, canonical
documents are deduplicated before extraction, and a report is plain JSON-serializable
data plus a Markdown rendering. A headline alone is never evidence; every observation
carries the exact quoted passage from the original page.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.parse import urlsplit

from . import attribution, extraction, planner
from .discovery import DiscoveredLink, DiscoveryRun, QueryResult, run_discovery
from .extraction import ExtractedPage, ExtractionError, FetchedPage
from .planner import BusinessContext, PlannedQuery, ResearchQuestion

PageFetch = Callable[[str], FetchedPage | tuple[bytes, str] | None]

COMPETITOR_COVERED = "covered"
COMPETITOR_PARTIAL = "partial"
COMPETITOR_INSUFFICIENT = "insufficient"
MARKET_MISSING = "missing"
MAX_DETAIL = 300
MAX_SKIP_REASON = 200


@dataclass(frozen=True)
class PilotCase:
    """One research case: confirmed context plus the owner's question and topic."""

    case_id: str
    label: str
    context: BusinessContext
    question: ResearchQuestion
    fixture: bool = True


@dataclass(frozen=True)
class PageDecision:
    """What happened to one selected page inside the pilot."""

    query: str
    intended_entity: str
    purpose: str
    url: str
    canonical_url: str = ""
    title: str = ""
    status: str = "skipped"
    skip_reason: str | None = None
    detail: str = ""
    attributed_entity: str | None = None
    confidence: str = "none"
    first_party: bool = False
    publisher_date: str | None = None
    passage: str | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "query": self.query,
            "intended_entity": self.intended_entity,
            "purpose": self.purpose,
            "url": self.url,
            "canonical_url": self.canonical_url,
            "title": self.title,
            "status": self.status,
            "skip_reason": self.skip_reason,
            "detail": self.detail,
            "attributed_entity": self.attributed_entity,
            "confidence": self.confidence,
            "first_party": self.first_party,
            "publisher_date": self.publisher_date,
            "passage": self.passage,
        }


@dataclass(frozen=True)
class EvidenceRecord:
    """One citation-ready observation or external signal."""

    kind: str
    entity: str | None
    topic_id: str
    query: str
    provider: str
    title: str
    original_url: str
    canonical_url: str
    publisher_date: str | None
    retrieval_time: str
    passage: str
    passage_start: int
    passage_end: int
    term: str
    first_party: bool
    confidence: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind,
            "entity": self.entity,
            "topic_id": self.topic_id,
            "query": self.query,
            "provider": self.provider,
            "title": self.title,
            "original_url": self.original_url,
            "canonical_url": self.canonical_url,
            "publisher_date": self.publisher_date,
            "retrieval_time": self.retrieval_time,
            "passage": self.passage,
            "passage_start": self.passage_start,
            "passage_end": self.passage_end,
            "term": self.term,
            "first_party": self.first_party,
            "confidence": self.confidence,
        }


@dataclass(frozen=True)
class PilotReport:
    """JSON-serializable pilot report for one case run."""

    case_id: str
    label: str
    fixture: bool
    workspace: str
    business_name: str
    city: str
    industry: str
    language: str
    question: str
    topic_id: str
    topic_label: str
    generated_at: str
    queries: tuple[dict[str, Any], ...]
    discovery: dict[str, Any]
    pages: tuple[dict[str, Any], ...]
    evidence: tuple[dict[str, Any], ...]
    coverage: dict[str, str]
    market_signal: str
    overall: str
    missing_coverage: tuple[str, ...]
    limitations: tuple[str, ...]

    def as_dict(self) -> dict[str, Any]:
        return {
            "case_id": self.case_id,
            "label": self.label,
            "fixture": self.fixture,
            "workspace": self.workspace,
            "business_name": self.business_name,
            "city": self.city,
            "industry": self.industry,
            "language": self.language,
            "question": self.question,
            "topic_id": self.topic_id,
            "topic_label": self.topic_label,
            "generated_at": self.generated_at,
            "queries": [dict(query) for query in self.queries],
            "discovery": self.discovery,
            "pages": [dict(page) for page in self.pages],
            "evidence": [dict(item) for item in self.evidence],
            "coverage": dict(self.coverage),
            "market_signal": self.market_signal,
            "overall": self.overall,
            "missing_coverage": list(self.missing_coverage),
            "limitations": list(self.limitations),
        }


def _host(url: str) -> str:
    try:
        host = (urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def _competitor_hosts(context: BusinessContext) -> set[str]:
    return {
        _host(url) for competitor in context.competitors for url in competitor.urls if _host(url)
    }


def _page_priority(url: str, competitor_hosts: set[str]) -> int:
    """Cheapest permitted source first: original publisher page, then competitor page."""
    host = _host(url)
    if not host:
        return 2
    return 1 if host in competitor_hosts else 0


def _select_links(
    row: QueryResult, competitor_hosts: set[str], limit: int = planner.MAX_PAGES_PER_QUERY
) -> list:
    candidates = [link for link in row.results if link.skip_reason is None]
    candidates.sort(key=lambda link: (_page_priority(link.url, competitor_hosts), link.rank))
    return candidates[: max(0, limit)]


def _normalize_fetched(
    fetched: FetchedPage | tuple[bytes, str] | None,
) -> tuple[bytes, str, str | None] | None:
    if fetched is None:
        return None
    if isinstance(fetched, FetchedPage):
        return fetched.body, fetched.content_type, fetched.final_url
    if isinstance(fetched, tuple) and len(fetched) >= 2:
        final_url = fetched[2] if len(fetched) > 2 else None
        return fetched[0], fetched[1], final_url
    return None


def _skip_decision(
    planned: PlannedQuery, link: DiscoveredLink, reason: str, detail: str = ""
) -> PageDecision:
    return PageDecision(
        query=planned.query,
        intended_entity=planned.intended_entity,
        purpose=planned.purpose,
        url=link.url,
        canonical_url=link.canonical_url,
        title=link.title,
        status="skipped",
        skip_reason=reason[:MAX_SKIP_REASON],
        detail=detail[:MAX_DETAIL],
    )


def _topic_terms(context: BusinessContext, topic_id: str) -> tuple[str, ...]:
    for topic in context.topics:
        if topic.id == topic_id:
            return topic.terms(context.language)
    return ()


def _topic_label(context: BusinessContext, topic_id: str) -> str:
    for topic in context.topics:
        if topic.id == topic_id:
            return topic.label
    return topic_id


def _coverage_verdict(evidence: list[EvidenceRecord], context: BusinessContext) -> dict[str, str]:
    verdict: dict[str, str] = {}
    for competitor in context.competitors:
        rows = [
            row
            for row in evidence
            if row.kind == "competitor_observation" and row.entity == competitor.name
        ]
        if not rows:
            verdict[competitor.name] = COMPETITOR_INSUFFICIENT
        elif any(row.publisher_date for row in rows):
            verdict[competitor.name] = COMPETITOR_COVERED
        else:
            verdict[competitor.name] = COMPETITOR_PARTIAL
    return verdict


def _overall_verdict(coverage: dict[str, str], market_signal: str) -> str:
    statuses = list(coverage.values())
    if (
        statuses
        and all(status == COMPETITOR_COVERED for status in statuses)
        and (market_signal == COMPETITOR_COVERED)
    ):
        return COMPETITOR_COVERED
    if not any(status == COMPETITOR_COVERED for status in statuses) and (
        market_signal != COMPETITOR_COVERED
    ):
        return COMPETITOR_INSUFFICIENT
    return COMPETITOR_PARTIAL


def _missing_coverage(
    coverage: dict[str, str],
    market_signal: str,
    evidence: list[EvidenceRecord],
    discovery: DiscoveryRun,
    queries: tuple[PlannedQuery, ...],
) -> tuple[str, ...]:
    statements: list[str] = []
    rows_by_entity = {row.entity: row for row in discovery.rows}
    for planned in queries:
        status = coverage.get(planned.intended_entity)
        if status is None or status == COMPETITOR_COVERED:
            continue
        row = rows_by_entity.get(planned.intended_entity)
        if status == COMPETITOR_INSUFFICIENT:
            if row is not None and not row.ok:
                statements.append(
                    f"{planned.intended_entity}: no attributable passage; the {row.provider} "
                    f"query failed with {row.provider_error}. This side of the question is a "
                    "coverage gap, not a market finding."
                )
            else:
                statements.append(
                    f"{planned.intended_entity}: no attributable page with a quoted topic "
                    "passage was found, so no competitor observation is claimed."
                )
        else:
            attributed = next(
                (
                    row
                    for row in evidence
                    if row.kind == "competitor_observation"
                    and row.entity == planned.intended_entity
                ),
                None,
            )
            url = attributed.original_url if attributed else "unknown URL"
            statements.append(
                f"{planned.intended_entity}: a passage was attributed at {url} but its "
                "publication date is unknown, so recency and freshness are unverified."
            )
    if market_signal != COMPETITOR_COVERED:
        if market_signal == MARKET_MISSING:
            statements.append(
                "Market signal: no market query result carried a quoted topic passage, so no "
                "external signal is claimed."
            )
        else:
            statements.append(
                "Market signal: a quoted passage was found but its publication date is unknown, "
                "so recency is unverified."
            )
    return tuple(statements)


def run_pilot(
    case: PilotCase,
    discovery_fetch: Callable[[str, int], list] | None = None,
    page_fetch: PageFetch | None = None,
    *,
    now: datetime | None = None,
) -> PilotReport:
    """Run the four-query pilot for one case and return its coverage report."""
    generated = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    generated_at = generated.isoformat()
    queries = planner.plan_queries(case.context, case.question)
    discovery = run_discovery(queries, discovery_fetch)

    competitor_hosts = _competitor_hosts(case.context)
    seen_syndication: set[str] = set()
    extracted_cache: dict[str, ExtractedPage | ExtractionError] = {}
    decisions: list[PageDecision] = []
    evidence: list[EvidenceRecord] = []

    for planned, row in zip(queries, discovery.rows):
        terms = _topic_terms(case.context, planned.topic_id)
        for link in _select_links(row, competitor_hosts):
            cache_key = link.canonical_url or link.url
            extracted = extracted_cache.get(cache_key)
            if extracted is None:
                if page_fetch is None:
                    decisions.append(_skip_decision(planned, link, "page_fetch_unavailable"))
                    continue
                try:
                    fetched = page_fetch(link.url)
                except Exception as exc:  # noqa: BLE001 - a page failure is a skip reason
                    decisions.append(
                        _skip_decision(
                            planned, link, "page_fetch_failed", f"{type(exc).__name__}: {exc}"
                        )
                    )
                    continue
                normalized = _normalize_fetched(fetched)
                if normalized is None:
                    decisions.append(_skip_decision(planned, link, "page_unavailable"))
                    continue
                body, content_type, final_url = normalized
                extracted = extraction.extract_page(
                    final_url or link.url,
                    body,
                    content_type,
                    extracted_at=generated_at,
                )
                extracted_cache[cache_key] = extracted

            if isinstance(extracted, ExtractionError):
                decisions.append(
                    PageDecision(
                        query=planned.query,
                        intended_entity=planned.intended_entity,
                        purpose=planned.purpose,
                        url=link.url,
                        canonical_url=link.canonical_url,
                        title=link.title,
                        status="error",
                        skip_reason=extracted.reason,
                        detail=extracted.detail[:MAX_DETAIL],
                    )
                )
                continue

            attributed = attribution.attribute(extracted, case.context, seen_syndication)
            if attributed.syndicated:
                decisions.append(
                    _skip_decision(
                        planned,
                        link,
                        "syndicated_duplicate",
                        "same canonical URL or title family already used; not independent",
                    )
                )
                continue

            page_title = extracted.title or link.title
            page_date = extracted.publisher_date
            if attributed.entity is None:
                if planned.purpose != "market":
                    decisions.append(_skip_decision(planned, link, attributed.reason))
                    continue
                passage = extraction.quote_passage(extracted.text, terms)
                if passage is None:
                    passage = extraction.quote_passage(extracted.text, (case.context.city,))
                if passage is None:
                    decisions.append(
                        _skip_decision(
                            planned, link, "no_topic_passage", "market page had no topic passage"
                        )
                    )
                    continue
                decisions.append(
                    PageDecision(
                        query=planned.query,
                        intended_entity=planned.intended_entity,
                        purpose=planned.purpose,
                        url=link.url,
                        canonical_url=extracted.canonical_url,
                        title=page_title,
                        status="evidence",
                        attributed_entity=None,
                        confidence="medium",
                        first_party=attributed.first_party,
                        publisher_date=page_date,
                        passage=passage.passage,
                    )
                )
                evidence.append(
                    EvidenceRecord(
                        kind="external_signal",
                        entity=None,
                        topic_id=planned.topic_id,
                        query=planned.query,
                        provider=planned.provider,
                        title=page_title,
                        original_url=link.url,
                        canonical_url=extracted.canonical_url,
                        publisher_date=page_date,
                        retrieval_time=extracted.extracted_at,
                        passage=passage.passage,
                        passage_start=passage.start,
                        passage_end=passage.end,
                        term=passage.term,
                        first_party=attributed.first_party,
                        confidence="medium",
                    )
                )
                continue

            passage = extraction.quote_passage(extracted.text, terms)
            if passage is None:
                decisions.append(
                    _skip_decision(
                        planned,
                        link,
                        "no_topic_passage",
                        "page had no quoted passage for the topic terms",
                    )
                )
                continue
            decisions.append(
                PageDecision(
                    query=planned.query,
                    intended_entity=planned.intended_entity,
                    purpose=planned.purpose,
                    url=link.url,
                    canonical_url=extracted.canonical_url,
                    title=page_title,
                    status="evidence",
                    attributed_entity=attributed.entity,
                    confidence=attributed.confidence,
                    first_party=attributed.first_party,
                    publisher_date=page_date,
                    passage=passage.passage,
                )
            )
            evidence.append(
                EvidenceRecord(
                    kind="competitor_observation",
                    entity=attributed.entity,
                    topic_id=planned.topic_id,
                    query=planned.query,
                    provider=planned.provider,
                    title=page_title,
                    original_url=link.url,
                    canonical_url=extracted.canonical_url,
                    publisher_date=page_date,
                    retrieval_time=extracted.extracted_at,
                    passage=passage.passage,
                    passage_start=passage.start,
                    passage_end=passage.end,
                    term=passage.term,
                    first_party=attributed.first_party,
                    confidence=attributed.confidence,
                )
            )

    market_rows = [row for row in evidence if row.kind == "external_signal"]
    if not market_rows:
        market_signal = MARKET_MISSING
    elif any(row.publisher_date for row in market_rows):
        market_signal = COMPETITOR_COVERED
    else:
        market_signal = COMPETITOR_PARTIAL

    coverage = _coverage_verdict(evidence, case.context)
    overall = _overall_verdict(coverage, market_signal)
    missing = _missing_coverage(coverage, market_signal, evidence, discovery, queries)

    limitations: list[str] = []
    if case.fixture:
        limitations.append(
            "Fixture pass establishes adapter and pipeline behavior only; it is not evidence "
            "about the live Bangkok market."
        )
        limitations.append(
            "This run used no network, no database, no paid provider and no arbitrary page "
            "crawling."
        )
    limitations.append(
        "A headline alone is not evidence: every evidence row carries an exact quoted "
        "passage from the extracted page."
    )
    limitations.append(
        "Syndicated copies are one source, not independent corroboration, and an unknown "
        "publication date stays unknown."
    )

    return PilotReport(
        case_id=case.case_id,
        label=case.label,
        fixture=case.fixture,
        workspace=case.context.workspace,
        business_name=case.context.business_name,
        city=case.context.city,
        industry=case.context.industry,
        language=case.context.language,
        question=case.question.text,
        topic_id=case.question.topic_id,
        topic_label=_topic_label(case.context, case.question.topic_id),
        generated_at=generated_at,
        queries=tuple(query.as_dict() for query in queries),
        discovery=discovery.as_dict(),
        pages=tuple(decision.as_dict() for decision in decisions),
        evidence=tuple(item.as_dict() for item in evidence),
        coverage=coverage,
        market_signal=market_signal,
        overall=overall,
        missing_coverage=missing,
        limitations=tuple(limitations),
    )


def _skip_explanation(reason: str | None) -> str:
    """Plain-English explanation for a recorded page skip reason."""
    if not reason:
        return "skipped without a recorded reason"
    if reason.startswith("same_name_outside_market"):
        return "rejected as a same-name business outside the target market; it stays unassigned"
    if reason == "syndicated_duplicate":
        return "rejected as a syndicated copy; it is not independent corroboration"
    if reason == "unsupported_content_type":
        return "rejected as an unsupported non-HTML page"
    if reason == "body_too_large":
        return "rejected because the response body exceeded the bounded size"
    if reason == "no_topic_passage":
        return (
            "rejected because no quoted topic passage was found; a headline alone is not evidence"
        )
    if reason == "page_fetch_failed":
        return "page fetch failed; it contributes no evidence"
    if reason == "page_unavailable":
        return "page was unavailable; it contributes no evidence"
    return f"skipped with reason {reason}"


def render_markdown(report: PilotReport) -> str:
    """Render the report as English prose and lists (no tables)."""
    lines: list[str] = [
        f"# Research pilot coverage report — {report.label}",
        "",
        "This report was generated by `python scripts/run_research_pilot.py --case fixtures` "
        "from the fixture case, the first work item of the "
        "[market intelligence roadmap](../market-intelligence-roadmap.md). It shows what was "
        "run and what the sources returned; it is not a market observation.",
        "",
        "## What was run",
        "",
        f"- Workspace: {report.workspace}",
        f"- Business: {report.business_name} ({report.industry}) in {report.city}",
        f"- Language: {report.language}",
        f"- Focus topic: {report.topic_label} (`{report.topic_id}`)",
        f"- Question: {report.question}",
        f"- Generated at: {report.generated_at}",
        f"- Provider: Google News RSS discovery with a bounded stdlib HTML extractor; "
        f"four discovery queries, one results page per query, up to "
        f"{planner.MAX_PAGES_PER_QUERY} permitted pages per query.",
        "- Machine-readable copy: "
        "[coverage-pilot-fixtures.json](2026-11-20-coverage-pilot-fixtures.json).",
        "- Planning, discovery, extraction, attribution and the report are implemented in "
        "[planner](../../backend/research/planner.py), "
        "[discovery](../../backend/research/discovery.py), "
        "[extraction](../../backend/research/extraction.py), "
        "[attribution](../../backend/research/attribution.py) and "
        "[pilot](../../backend/research/pilot.py); the fixture case lives in "
        "[cases](../../backend/research/cases.py) and the entry point is "
        "[run_research_pilot](../../scripts/run_research_pilot.py).",
        "",
        "## The four generated queries",
        "",
    ]
    for index, query in enumerate(report.queries, start=1):
        lines.append(
            f"{index}. `{query['query']}` — purpose {query['purpose']}, intended entity "
            f"{query['intended_entity']}, provider {query['provider']}, "
            f"max_results {query['max_results']}, page {query['page']}, "
            f"topic {query['topic_id']}, language {query['language']}."
        )

    lines.extend(["", "## Per-query outcomes", ""])
    for row in report.discovery["rows"]:
        if row["ok"]:
            accepted = [link for link in row["results"] if link["skip_reason"] is None]
            skipped = [link for link in row["results"] if link["skip_reason"]]
            lines.append(
                f"- Query {row['purpose']} for {row['entity']}: `{row['query']}` returned "
                f"{len(row['results'])} result(s); {len(accepted)} usable link(s) and "
                f"{len(skipped)} skipped at discovery."
            )
            for link in row["results"]:
                suffix = f" (skip reason: {link['skip_reason']})" if link["skip_reason"] else ""
                lines.append(f"  - {link['url']}{suffix}")
        else:
            lines.append(
                f"- Query {row['purpose']} for {row['entity']}: `{row['query']}` failed with "
                f"{row['provider_error']}. This is recorded as a coverage outcome, not a crash."
            )

    lines.extend(["", "## Evidence", ""])
    observations = [item for item in report.evidence if item["kind"] == "competitor_observation"]
    signals = [item for item in report.evidence if item["kind"] == "external_signal"]
    if not observations and not signals:
        lines.append("No page produced a quoted passage, so no evidence is presented.")
    for item in observations:
        lines.extend(
            [
                f"### Competitor observation — {item['entity']}",
                "",
                f"- Query: `{item['query']}` (provider {item['provider']})",
                f"- Title: {item['title']}",
                f"- Original URL: {item['original_url']}",
                f"- Canonical URL: {item['canonical_url']}",
                f"- Publisher date: {item['publisher_date'] or 'unknown'}",
                f"- Retrieval time: {item['retrieval_time']}",
                f"- First party: {'yes' if item['first_party'] else 'no'}; "
                f"confidence {item['confidence']}",
                f"- Topic term found: {item['term']}",
                f"- Quoted passage: > {item['passage']}",
                "",
            ]
        )
    for item in signals:
        lines.extend(
            [
                "### External signal — market",
                "",
                f"- Query: `{item['query']}` (provider {item['provider']})",
                f"- Title: {item['title']}",
                f"- Original URL: {item['original_url']}",
                f"- Canonical URL: {item['canonical_url']}",
                f"- Publisher date: {item['publisher_date'] or 'unknown'}",
                f"- Retrieval time: {item['retrieval_time']}",
                f"- Topic term found: {item['term']}",
                f"- Quoted passage: > {item['passage']}",
                "",
            ]
        )

    lines.extend(["", "## Rejected or skipped pages", ""])
    skipped = [page for page in report.pages if page["status"] != "evidence"]
    if not skipped:
        lines.append("No selected page was rejected.")
    for page in skipped:
        reason = page["skip_reason"] or page["status"]
        detail = f" ({page['detail']})" if page["detail"] else ""
        lines.append(
            f"- {page['url']} — {_skip_explanation(page['skip_reason'])} (reason: {reason}){detail}"
        )
        if page["attributed_entity"]:
            lines.append(f"  - Attributed entity: {page['attributed_entity']}")

    lines.extend(["", "## Coverage verdict", "", f"Overall coverage: {report.overall}.", ""])
    for competitor, status in report.coverage.items():
        lines.append(f"- {competitor}: {status}")
    lines.append(f"- Market signal: {report.market_signal}")
    lines.extend(["", "Missing coverage:", ""])
    if report.missing_coverage:
        for statement in report.missing_coverage:
            lines.append(f"- {statement}")
    else:
        lines.append("- None recorded.")

    lines.extend(["", "## What this does not prove", ""])
    for limitation in report.limitations:
        lines.append(f"- {limitation}")

    lines.extend(
        [
            "",
            "## Next step: owner-confirmed live run",
            "",
            "The real owner-confirmed live run is still required. The owner must confirm the "
            "restaurant, its three competitors, the market, the focus topic and the question, "
            "and the permitted-source review must pass for the publisher pages the pilot would "
            "use. Until then this fixture run proves adapter and pipeline behavior only, and "
            "the coverage verdict above must not be read as market evidence.",
            "",
        ]
    )
    return "\n".join(lines)
