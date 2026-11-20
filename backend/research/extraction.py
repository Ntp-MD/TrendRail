"""Bounded, storage-independent HTML extraction for permitted publisher pages.

Everything here is stdlib and pure: page bytes are injected, the parser never executes
or renders markup, and the result preserves the original URL, a declared canonical URL,
publisher date only when it is clearly present, the retrieval time and the exact text
used for citation. Unsupported, oversized or empty pages return an explicit reason.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin

from collectors.quality import canonicalize_url

HTML_CONTENT_TYPES = ("text/html", "application/xhtml+xml")
MAX_BODY_BYTES = 512_000
MAX_TEXT_CHARS = 20_000
DEFAULT_QUOTE_CHARS = 240
QUOTE_LEAD_CHARS = 60

SKIP_TAGS = frozenset(
    {
        "aside",
        "footer",
        "form",
        "header",
        "iframe",
        "nav",
        "noscript",
        "script",
        "style",
        "svg",
        "template",
    }
)
BLOCK_TAGS = frozenset(
    {
        "article",
        "blockquote",
        "br",
        "div",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "li",
        "ol",
        "p",
        "pre",
        "section",
        "table",
        "td",
        "th",
        "tr",
        "ul",
    }
)
PUBLISHED_META_KEYS = (
    "article:published_time",
    "article:published",
    "datepublished",
    "og:published_time",
)
CHARSET_PATTERN = re.compile(r"charset\s*=\s*[\"']?([\w.:-]+)", re.IGNORECASE)
SPACE_PATTERN = re.compile(r"\s+")


@dataclass(frozen=True)
class FetchedPage:
    """Injected page bytes plus the response metadata a fetcher knows."""

    body: bytes
    content_type: str = "text/html"
    final_url: str | None = None


@dataclass(frozen=True)
class ExtractedPage:
    """One extracted publisher page with citation-ready fields."""

    requested_url: str
    canonical_url: str
    title: str
    description: str
    text: str
    language: str | None
    publisher_date: str | None
    extracted_at: str
    metadata: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        return {
            "requested_url": self.requested_url,
            "canonical_url": self.canonical_url,
            "title": self.title,
            "description": self.description,
            "text": self.text,
            "language": self.language,
            "publisher_date": self.publisher_date,
            "extracted_at": self.extracted_at,
            "metadata": dict(self.metadata),
        }


@dataclass(frozen=True)
class ExtractionError:
    """A page that cannot support evidence, with the explicit rejection reason."""

    requested_url: str
    reason: str
    detail: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {
            "requested_url": self.requested_url,
            "reason": self.reason,
            "detail": self.detail,
        }


@dataclass(frozen=True)
class QuotedPassage:
    """A bounded exact substring of the extracted text around the first topic term."""

    passage: str
    start: int
    end: int
    term: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "passage": self.passage,
            "start": self.start,
            "end": self.end,
            "term": self.term,
        }


class _HtmlDocumentParser(HTMLParser):
    """Collect title, metadata, canonical link, language and readable body text."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title_parts: list[str] = []
        self.text_parts: list[str] = []
        self.meta: dict[str, str] = {}
        self.canonical_href: str | None = None
        self.language: str | None = None
        self.json_ld: list[str] = []
        self._in_title = False
        self._skip_depth = 0
        self._json_parts: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = {key.lower(): (value or "").strip() for key, value in attrs}
        if tag == "html" and self.language is None:
            language = attributes.get("lang", "")
            if language:
                self.language = language
        if tag == "title":
            self._in_title = True
        elif tag == "link":
            rel = attributes.get("rel", "").lower().split()
            href = attributes.get("href", "")
            if href and "canonical" in rel and self.canonical_href is None:
                self.canonical_href = href
        elif tag == "meta":
            key = (attributes.get("property") or attributes.get("name") or "").lower()
            content = attributes.get("content", "")
            if key and content and key not in self.meta:
                self.meta[key] = content
        if tag in SKIP_TAGS:
            self._skip_depth += 1
            if tag == "script" and attributes.get("type", "").lower() == "application/ld+json":
                self._json_parts = []
        elif tag in BLOCK_TAGS and self._skip_depth == 0:
            self.text_parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        if tag == "script" and self._json_parts is not None:
            blob = "".join(self._json_parts).strip()
            if blob:
                self.json_ld.append(blob)
            self._json_parts = None
        if tag in SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._json_parts is not None:
            self._json_parts.append(data)
        elif self._in_title:
            self.title_parts.append(data)
        elif self._skip_depth == 0:
            self.text_parts.append(data)


def _collapse(value: str) -> str:
    return SPACE_PATTERN.sub(" ", value).strip()


def _charset(content_type: str) -> str | None:
    match = CHARSET_PATTERN.search(content_type or "")
    return match.group(1) if match else None


def _normalize_language(value: str | None) -> str | None:
    if not value:
        return None
    primary = value.strip().lower().replace("_", "-").split("-")[0]
    return primary or None


def _normalize_date(value: str | None) -> str | None:
    if not value or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat()


def _json_ld_date(blobs: list[str]) -> str | None:
    for blob in blobs:
        try:
            payload = json.loads(blob)
        except json.JSONDecodeError:
            continue
        queue: list[Any] = [payload]
        while queue:
            node = queue.pop(0)
            if isinstance(node, dict):
                value = node.get("datePublished")
                if isinstance(value, str):
                    normalized = _normalize_date(value)
                    if normalized:
                        return normalized
                for child in node.values():
                    if isinstance(child, (dict, list)):
                        queue.append(child)
            elif isinstance(node, list):
                queue.extend(node)
    return None


def _publisher_date(meta: dict[str, str], json_ld: list[str]) -> str | None:
    for key in PUBLISHED_META_KEYS:
        normalized = _normalize_date(meta.get(key))
        if normalized:
            return normalized
    return _json_ld_date(json_ld)


def _resolved_canonical(requested_url: str, href: str | None) -> str:
    if href:
        try:
            return canonicalize_url(urljoin(requested_url, href))
        except ValueError:
            pass
    try:
        return canonicalize_url(requested_url)
    except ValueError:
        return requested_url.strip()


def extract_page(
    requested_url: str,
    body: bytes | bytearray,
    content_type: str = "",
    *,
    extracted_at: str | None = None,
    max_body_bytes: int = MAX_BODY_BYTES,
    max_text_chars: int = MAX_TEXT_CHARS,
) -> ExtractedPage | ExtractionError:
    """Extract one injected page or return the explicit reason it is unusable."""
    if not isinstance(body, (bytes, bytearray)):
        return ExtractionError(requested_url, "invalid_body", f"got {type(body).__name__}")
    raw = bytes(body)

    media_type = (content_type or "").split(";")[0].strip().lower()
    if not media_type:
        return ExtractionError(requested_url, "unsupported_content_type", "missing content type")
    if media_type not in HTML_CONTENT_TYPES:
        return ExtractionError(
            requested_url, "unsupported_content_type", f"content type {media_type}"
        )
    if len(raw) > max_body_bytes:
        return ExtractionError(
            requested_url, "body_too_large", f"{len(raw)} bytes over {max_body_bytes}"
        )

    charset = _charset(content_type)
    try:
        decoded = raw.decode(charset or "utf-8", errors="replace")
    except LookupError:
        decoded = raw.decode("utf-8", errors="replace")

    lowered = raw.lower()
    if b"<html" not in lowered and b"<!doctype html" not in lowered:
        return ExtractionError(requested_url, "unsupported_page", "no html document root")

    parser = _HtmlDocumentParser()
    try:
        parser.feed(decoded)
        parser.close()
    except Exception as exc:  # noqa: BLE001 - malformed markup is a page outcome
        return ExtractionError(requested_url, "invalid_html", str(exc)[:200])

    title = _collapse(" ".join(parser.title_parts)) or _collapse(parser.meta.get("og:title", ""))
    description = _collapse(
        parser.meta.get("description", "") or parser.meta.get("og:description", "")
    )
    text = _collapse(" ".join(parser.text_parts))[:max_text_chars]
    if not text:
        return ExtractionError(requested_url, "empty_text", "no readable text after noise removal")

    return ExtractedPage(
        requested_url=requested_url,
        canonical_url=_resolved_canonical(requested_url, parser.canonical_href),
        title=title,
        description=description,
        text=text,
        language=_normalize_language(parser.language),
        publisher_date=_publisher_date(parser.meta, parser.json_ld),
        extracted_at=extracted_at or datetime.now(timezone.utc).isoformat(),
        metadata={
            "content_type": media_type,
            "charset": charset,
            "declared_canonical": parser.canonical_href,
            "meta_keys": sorted(parser.meta),
            "json_ld_blocks": len(parser.json_ld),
            "word_count": len(text.split()),
        },
    )


def quote_passage(
    text: str, terms: tuple[str, ...] | list[str], *, max_chars: int = DEFAULT_QUOTE_CHARS
) -> QuotedPassage | None:
    """Return the exact bounded substring around the first matching topic term."""
    if not text or max_chars < 1:
        return None
    lowered = text.lower()
    matches: list[tuple[int, int, str]] = []
    for order, raw_term in enumerate(terms):
        term = (raw_term or "").strip()
        if not term:
            continue
        index = lowered.find(term.lower())
        if index >= 0:
            matches.append((index, order, term))
    if not matches:
        return None

    index, _order, term = min(matches, key=lambda item: (item[0], item[1]))
    match_end = index + len(term)
    length = max(max_chars, len(term))
    start = max(0, min(index - QUOTE_LEAD_CHARS, len(text) - length))
    end = min(len(text), start + length)
    if end < match_end:
        end = match_end
        start = max(0, end - length)
    while start < index and text[start].isspace():
        start += 1
    while end > match_end and text[end - 1].isspace():
        end -= 1
    return QuotedPassage(passage=text[start:end], start=start, end=end, term=term)
