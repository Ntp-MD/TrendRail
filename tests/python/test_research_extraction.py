"""Research extractor tests: bounded stdlib HTML, explicit rejects, exact quoted passages."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from research.extraction import (  # noqa: E402
    ExtractedPage,
    ExtractionError,
    extract_page,
    quote_passage,
)

ARTICLE_TEXT = (
    "Sushi House Sukhumvit will serve a weekday lunch set from 11:00 to 14:00 at its "
    "Sukhumvit branch in Bangkok. The lunch set costs 299 baht and includes miso soup."
)


def page(
    *,
    title: str = "Sushi House Sukhumvit adds a weekday lunch set",
    body: str = f"<article><p>{ARTICLE_TEXT}</p></article>",
    description: str = "Fixture article about a Bangkok lunch set.",
    canonical: str | None = "https://www.bangkokpost.example/lifestyle/sushi-house-lunch-set",
    published: str | None = "2026-11-18T10:00:00+07:00",
    json_ld: str | None = None,
    lang: str | None = "en",
) -> bytes:
    head = [f"<title>{title}</title>"]
    if description:
        head.append(f'<meta name="description" content="{description}">')
    if canonical:
        head.append(f'<link rel="canonical" href="{canonical}">')
    if published:
        head.append(f'<meta property="article:published_time" content="{published}">')
    if json_ld:
        head.append(f'<script type="application/ld+json">{json_ld}</script>')
    html_tag = f' lang="{lang}"' if lang else ""
    return (
        f"<!doctype html><html{html_tag}><head>{''.join(head)}</head><body>"
        "<nav>Home | Subscribe | fixture navigation noise</nav>"
        f"<main>{body}</main>"
        "<script>window.tracker = 'fixture script noise';</script>"
        "<footer>Fixture footer noise</footer>"
        "</body></html>"
    ).encode("utf-8")


class OriginalPageTests(unittest.TestCase):
    REPO_URL = "https://www.bangkokpost.example/lifestyle/sushi-house-lunch-set"

    def setUp(self):
        self.result = extract_page(
            self.REPO_URL,
            page(),
            "text/html; charset=utf-8",
            extracted_at="2026-11-20T15:00:00+00:00",
        )
        self.assertIsInstance(self.result, ExtractedPage)
        self.page = self.result

    def test_extracts_the_original_page_fields(self):
        self.assertEqual(self.page.requested_url, self.REPO_URL)
        self.assertEqual(
            self.page.canonical_url,
            "https://www.bangkokpost.example/lifestyle/sushi-house-lunch-set",
        )
        self.assertEqual(self.page.title, "Sushi House Sukhumvit adds a weekday lunch set")
        self.assertEqual(self.page.description, "Fixture article about a Bangkok lunch set.")
        self.assertIn("weekday lunch set", self.page.text)
        self.assertIn("299 baht", self.page.text)
        self.assertEqual(self.page.language, "en")
        self.assertEqual(self.page.publisher_date, "2026-11-18T03:00:00+00:00")
        self.assertEqual(self.page.extracted_at, "2026-11-20T15:00:00+00:00")
        self.assertEqual(self.page.metadata["content_type"], "text/html")
        self.assertEqual(self.page.metadata["charset"], "utf-8")
        self.assertGreater(self.page.metadata["word_count"], 5)

    def test_strips_nav_script_and_footer_noise(self):
        for noise in ("fixture navigation noise", "fixture script noise", "Fixture footer"):
            self.assertNotIn(noise, self.page.text)
        self.assertNotIn("<article>", self.page.text)

    def test_collapses_whitespace(self):
        self.assertNotIn("  ", self.page.text)
        self.assertEqual(self.page.text, self.page.text.strip())


class PageVariationTests(unittest.TestCase):
    def test_canonical_link_is_respected_and_resolved(self):
        body = page(canonical="/news/canonical-lunch-set")
        result = extract_page("https://www.bangkokpost.example/a/b", body, "text/html")
        self.assertIsInstance(result, ExtractedPage)
        self.assertEqual(
            result.canonical_url, "https://www.bangkokpost.example/news/canonical-lunch-set"
        )

    def test_json_ld_date_used_when_meta_is_missing(self):
        json_ld = (
            '{"@context": "https://schema.org", "@graph": ['
            '{"@type": "NewsArticle", "datePublished": "2026-11-19T12:00:00+07:00"}]}'
        )
        result = extract_page(
            "https://www.example.com/a",
            page(published=None, json_ld=json_ld),
            "text/html",
        )
        self.assertIsInstance(result, ExtractedPage)
        self.assertEqual(result.publisher_date, "2026-11-19T05:00:00+00:00")

    def test_unknown_publisher_date_stays_none(self):
        body = page(published=None)
        result = extract_page("https://www.example.com/a", body, "text/html")
        self.assertIsInstance(result, ExtractedPage)
        self.assertIsNone(result.publisher_date)

    def test_unparseable_date_stays_none(self):
        body = page(published="not a real date")
        result = extract_page("https://www.example.com/a", body, "text/html")
        self.assertIsInstance(result, ExtractedPage)
        self.assertIsNone(result.publisher_date)

    def test_language_is_none_when_html_lang_is_absent(self):
        body = page(lang=None)
        result = extract_page("https://www.example.com/a", body, "text/html")
        self.assertIsInstance(result, ExtractedPage)
        self.assertIsNone(result.language)


class RejectTests(unittest.TestCase):
    def assert_reason(self, result, reason):
        self.assertIsInstance(result, ExtractionError)
        self.assertEqual(result.reason, reason)

    def test_rejects_non_html_content_type(self):
        self.assert_reason(
            extract_page("https://x.example/a", b"%PDF-1.4", "application/pdf"),
            "unsupported_content_type",
        )
        self.assert_reason(
            extract_page("https://x.example/a", page(), "text/plain"), "unsupported_content_type"
        )

    def test_rejects_missing_content_type(self):
        self.assert_reason(
            extract_page("https://x.example/a", page(), ""), "unsupported_content_type"
        )

    def test_rejects_oversized_body(self):
        large = b"<html><body>" + (b"x" * 2000) + b"</body></html>"
        self.assert_reason(
            extract_page("https://x.example/a", large, "text/html", max_body_bytes=1000),
            "body_too_large",
        )

    def test_rejects_body_without_html_root(self):
        self.assert_reason(
            extract_page("https://x.example/a", b"plain text, not an html document", "text/html"),
            "unsupported_page",
        )

    def test_rejects_page_with_only_script_text(self):
        body = (
            b"<html><head><title>Empty fixture</title></head><body>"
            b"<script>var answer = 42;</script><style>.x{color:red}</style>"
            b"</body></html>"
        )
        self.assert_reason(extract_page("https://x.example/a", body, "text/html"), "empty_text")

    def test_rejects_non_bytes_body(self):
        self.assert_reason(
            extract_page("https://x.example/a", "not bytes", "text/html"), "invalid_body"
        )


class QuotePassageTests(unittest.TestCase):
    TEXT = (
        "Bangkok Japanese restaurants are testing weekday lunch promotions. "
        "The lunch set at Sushi House costs 299 baht during those promotions."
    )

    def test_returns_exact_bounded_substring_with_positions(self):
        quote = quote_passage(self.TEXT, ("lunch promotion",))
        self.assertIsNotNone(quote)
        self.assertEqual(self.TEXT[quote.start : quote.end], quote.passage)
        self.assertIn("lunch promotion", quote.passage.lower())
        self.assertEqual(quote.term, "lunch promotion")

    def test_picks_the_earliest_matching_term(self):
        quote = quote_passage(self.TEXT, ("baht", "lunch set"))
        self.assertIsNotNone(quote)
        self.assertEqual(quote.term, "lunch set")
        self.assertIn("lunch set", quote.passage.lower())
        self.assertLess(quote.start, self.TEXT.index("baht"))

    def test_respects_max_chars(self):
        quote = quote_passage(self.TEXT, ("promotions",), max_chars=80)
        self.assertIsNotNone(quote)
        self.assertLessEqual(len(quote.passage), 80)
        self.assertIn("promotions", quote.passage)

    def test_supports_thai_terms(self):
        text = "ร้านซูชิเฮาส์เปิดโปรโมชั่นกลางวันราคา 299 บาท ทุกวันจันทร์ถึงศุกร์"
        quote = quote_passage(text, ("โปรโมชั่นกลางวัน",))
        self.assertIsNotNone(quote)
        self.assertEqual(text[quote.start : quote.end], quote.passage)
        self.assertIn("โปรโมชั่นกลางวัน", quote.passage)

    def test_returns_none_when_no_term_matches(self):
        self.assertIsNone(quote_passage(self.TEXT, ("dinner menu",)))
        self.assertIsNone(quote_passage("", ("lunch set",)))
        self.assertIsNone(quote_passage(self.TEXT, ()))

    def test_long_term_still_exact(self):
        term = "weekday lunch promotions. The lunch set"
        quote = quote_passage(self.TEXT, (term,), max_chars=10)
        self.assertIsNotNone(quote)
        self.assertIn(term, quote.passage)


if __name__ == "__main__":
    unittest.main()
