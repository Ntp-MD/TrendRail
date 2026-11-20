"""Entity and geography attribution for extracted publisher pages.

A page is attributed to a confirmed competitor by name or alias (case-insensitive in Thai
and English). A same-name business whose page clearly names another city or province is
left unassigned, and syndicated copies (same canonical URL or same title family) are
flagged so they never count as independent corroboration.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

from .extraction import ExtractedPage
from .planner import BusinessContext, Competitor

SPACE_PATTERN = re.compile(r"\s+")
SYNDICATED_TITLE_MIN = 20

CITY_ALIASES: dict[str, tuple[str, ...]] = {
    "bangkok": ("bangkok", "กรุงเทพ", "กรุงเทพมหานคร", "krung thep"),
}

# Thai provinces and resort cities used as a heuristic geography guard. A matched page
# that names one of these and does not name the target city is a same-name business
# outside the target market, so it stays unassigned.
OTHER_MARKET_PLACES = (
    "chiang mai",
    "chiangmai",
    "เชียงใหม่",
    "phuket",
    "ภูเก็ต",
    "pattaya",
    "พัทยา",
    "khon kaen",
    "ขอนแก่น",
    "hat yai",
    "หาดใหญ่",
    "chiang rai",
    "เชียงราย",
    "krabi",
    "กระบี่",
    "hua hin",
    "หัวหิน",
    "samui",
    "สมุย",
    "เกาะสมุย",
    "nakhon ratchasima",
    "korat",
    "นครราชสีมา",
    "udon thani",
    "อุดรธานี",
    "rayong",
    "ระยอง",
)


@dataclass(frozen=True)
class AttributionResult:
    """The confirmed entity a page belongs to, with the reason and corroboration flag."""

    entity: str | None
    confidence: str
    first_party: bool
    reason: str
    syndicated: bool = False
    matched_term: str | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "entity": self.entity,
            "confidence": self.confidence,
            "first_party": self.first_party,
            "reason": self.reason,
            "syndicated": self.syndicated,
            "matched_term": self.matched_term,
        }


def _normalize(value: str) -> str:
    return SPACE_PATTERN.sub(" ", (value or "").lower()).strip()


def _host(url: str) -> str:
    try:
        host = (urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def _city_terms(city: str) -> tuple[str, ...]:
    normalized = _normalize(city)
    if not normalized:
        return ()
    aliases = CITY_ALIASES.get(normalized)
    if aliases:
        return tuple(_normalize(alias) for alias in aliases)
    for key, values in CITY_ALIASES.items():
        if key in normalized or any(_normalize(alias) in normalized for alias in values):
            return tuple(_normalize(alias) for alias in values)
    return (normalized,)


def _outside_market_place(text: str, city_terms: tuple[str, ...]) -> str | None:
    for place in OTHER_MARKET_PLACES:
        normalized = _normalize(place)
        if normalized and normalized not in city_terms and normalized in text:
            return normalized
    return None


def _first_party(page: ExtractedPage, competitor: Competitor) -> bool:
    page_hosts = {_host(page.canonical_url), _host(page.requested_url)}
    return any(_host(url) in page_hosts for url in competitor.urls if _host(url))


def _find_match(
    page: ExtractedPage, context: BusinessContext
) -> tuple[Competitor, str, bool] | None:
    title = _normalize(page.title)
    description = _normalize(page.description)
    body = _normalize(page.text)
    for competitor in context.competitors:
        identifiers = sorted(
            (value for value in competitor.identifiers() if value.strip()),
            key=len,
            reverse=True,
        )
        for identifier in identifiers:
            needle = _normalize(identifier)
            if not needle:
                continue
            if needle in title or needle in description:
                return competitor, identifier, True
            if needle in body:
                return competitor, identifier, False
    return None


def syndication_keys(page: ExtractedPage) -> tuple[str, ...]:
    """Stable keys that identify one piece of source content across syndicated copies."""
    keys = [f"canonical:{page.canonical_url.strip()}"]
    title = _normalize(page.title)
    if len(title) >= SYNDICATED_TITLE_MIN:
        keys.append(f"title:{title}")
        host = _host(page.canonical_url) or _host(page.requested_url)
        if host:
            keys.append(f"host-title:{host}:{title}")
    return tuple(keys)


def attribute(
    page: ExtractedPage,
    context: BusinessContext,
    seen: set[str] | None = None,
) -> AttributionResult:
    """Attribute one page to a confirmed competitor or explain why it stays unassigned.

    ``seen`` is an optional run-scoped set of :func:`syndication_keys` values. When a page
    repeats a seen key it is returned as a syndicated duplicate instead of independent
    evidence.
    """
    seen = set() if seen is None else seen
    matched = _find_match(page, context)
    if matched is None:
        return AttributionResult(None, "none", False, "no_confirmed_entity")

    competitor, identifier, in_title = matched
    first_party = _first_party(page, competitor)

    combined = _normalize(" ".join((page.title, page.description, page.text)))
    city_terms = _city_terms(context.city)
    local = any(term and term in combined for term in city_terms)
    outside = _outside_market_place(combined, city_terms)
    if outside and not local:
        return AttributionResult(
            None,
            "none",
            first_party,
            f"same_name_outside_market:{outside}",
            matched_term=identifier,
        )

    keys = syndication_keys(page)
    if any(key in seen for key in keys):
        return AttributionResult(
            competitor.name,
            "none",
            first_party,
            "syndicated_duplicate",
            syndicated=True,
            matched_term=identifier,
        )
    seen.update(keys)

    if in_title and first_party:
        confidence = "high"
    elif in_title:
        confidence = "medium"
    elif first_party:
        confidence = "medium"
    else:
        confidence = "low"
    reason = "confirmed_competitor_first_party" if first_party else "confirmed_competitor_mention"
    return AttributionResult(
        competitor.name,
        confidence,
        first_party,
        reason,
        matched_term=identifier,
    )
