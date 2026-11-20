"""Attribution tests: same-name geography guard and syndication are not corroboration."""

import pathlib
import sys
import unittest
from dataclasses import replace

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from research.attribution import attribute, syndication_keys  # noqa: E402
from research.cases import fixture_context  # noqa: E402
from research.extraction import ExtractedPage, extract_page  # noqa: E402
from research.planner import Competitor  # noqa: E402


def extract(
    url: str,
    title: str,
    body: str,
    *,
    canonical: str | None = None,
    description: str = "",
    published: str | None = None,
) -> ExtractedPage:
    head = [f"<title>{title}</title>"]
    if description:
        head.append(f'<meta name="description" content="{description}">')
    if canonical:
        head.append(f'<link rel="canonical" href="{canonical}">')
    if published:
        head.append(f'<meta property="article:published_time" content="{published}">')
    markup = (
        f"<!doctype html><html lang='en'><head>{''.join(head)}</head>"
        f"<body><article><p>{body}</p></article></body></html>"
    ).encode("utf-8")
    result = extract_page(url, markup, "text/html", extracted_at="2026-11-20T15:00:00+00:00")
    assert isinstance(result, ExtractedPage)
    return result


class EntityMatchTests(unittest.TestCase):
    def setUp(self):
        self.context = fixture_context()

    def test_matches_confirmed_competitor_name_in_title(self):
        page = extract(
            "https://www.bangkokpost.example/lunch-set",
            "Sushi House Sukhumvit adds a weekday lunch set - Bangkok Post",
            "The Bangkok restaurant now serves a lunch set on weekdays.",
            description="Bangkok lunch news.",
        )
        result = attribute(page, self.context)
        self.assertEqual(result.entity, "Sushi House Sukhumvit")
        self.assertFalse(result.first_party)
        self.assertEqual(result.confidence, "medium")
        self.assertEqual(result.reason, "confirmed_competitor_mention")
        self.assertFalse(result.syndicated)

    def test_confirmed_competitor_page_is_first_party_high_confidence(self):
        page = extract(
            "https://www.ramen-taro.example/offers/lunch",
            "Lunch offers | Ramen Taro Bangkok",
            "Ramen Taro serves a weekday lunch set from 199 baht.",
        )
        result = attribute(page, self.context)
        self.assertEqual(result.entity, "Ramen Taro")
        self.assertTrue(result.first_party)
        self.assertEqual(result.confidence, "high")
        self.assertEqual(result.reason, "confirmed_competitor_first_party")

    def test_alias_matching_is_case_insensitive(self):
        page = extract(
            "https://www.example.com/news",
            "TARO RAMEN launches a lunch set",
            "The Bangkok shop serves a weekday lunch set.",
        )
        result = attribute(page, self.context)
        self.assertEqual(result.entity, "Ramen Taro")

    def test_thai_name_and_alias_match(self):
        thai_context = replace(
            self.context,
            language="th",
            competitors=(
                Competitor("ซูชิเฮาส์", ("ซูชิ",), ("https://sushi-house.example",)),
                *self.context.competitors[1:],
            ),
        )
        page = extract(
            "https://www.example.com/th/news",
            "ซูชิเฮาส์ สุขุมวิท เปิดเซตกลางวัน",
            "ร้านซูชิเฮาส์เปิดเซตกลางวันราคา 299 บาท",
        )
        result = attribute(page, thai_context)
        self.assertEqual(result.entity, "ซูชิเฮาส์")
        self.assertFalse(result.syndicated)

    def test_unrelated_page_stays_unassigned(self):
        page = extract(
            "https://www.example.com/market",
            "Bangkok lunch trends",
            "Bangkok restaurants test weekday lunch promotions.",
        )
        result = attribute(page, self.context)
        self.assertIsNone(result.entity)
        self.assertEqual(result.reason, "no_confirmed_entity")
        self.assertEqual(result.confidence, "none")


class GeographyTests(unittest.TestCase):
    def setUp(self):
        self.context = fixture_context()

    def test_same_name_outside_market_is_unassigned(self):
        page = extract(
            "https://www.chiangmaieats.example/ramen-taro-chiang-mai",
            "Ramen Taro opens a Chiang Mai lunch counter",
            "Ramen Taro now serves a lunch set from its new Chiang Mai counter.",
        )
        result = attribute(page, self.context)
        self.assertIsNone(result.entity)
        self.assertEqual(result.reason, "same_name_outside_market:chiang mai")
        self.assertEqual(result.confidence, "none")

    def test_page_naming_the_target_city_stays_assigned(self):
        page = extract(
            "https://www.example.com/bangkok-news",
            "Ramen Taro adds a Chiang Mai-style lunch set in Bangkok",
            "Ramen Taro in Bangkok now serves a Chiang Mai-style lunch set.",
        )
        result = attribute(page, self.context)
        self.assertEqual(result.entity, "Ramen Taro")


class SyndicationTests(unittest.TestCase):
    def setUp(self):
        self.context = fixture_context()

    def test_same_title_across_hosts_is_one_source(self):
        original = extract(
            "https://www.bangkokpost.example/lunch-set",
            "Sushi House Sukhumvit adds a weekday lunch set - Bangkok Post",
            "Sushi House Sukhumvit serves a weekday lunch set in Bangkok.",
        )
        copy = extract(
            "https://www.siamnews.example/lunch-set",
            "Sushi House Sukhumvit adds a weekday lunch set - Bangkok Post",
            "Sushi House Sukhumvit serves a weekday lunch set in Bangkok.",
        )
        seen: set[str] = set()
        first = attribute(original, self.context, seen)
        second = attribute(copy, self.context, seen)
        self.assertFalse(first.syndicated)
        self.assertEqual(first.entity, "Sushi House Sukhumvit")
        self.assertTrue(second.syndicated)
        self.assertEqual(second.reason, "syndicated_duplicate")
        self.assertEqual(second.confidence, "none")

    def test_same_canonical_url_is_one_source(self):
        first = extract(
            "https://www.bangkokpost.example/lunch-set",
            "Sushi House Sukhumvit adds a weekday lunch set",
            "Sushi House Sukhumvit serves a weekday lunch set in Bangkok.",
            canonical="https://www.bangkokpost.example/lunch-set",
        )
        second = extract(
            "https://www.siamnews.example/copy",
            "Siam News morning briefing",
            "Sushi House Sukhumvit serves a weekday lunch set in Bangkok.",
            canonical="https://www.bangkokpost.example/lunch-set",
        )
        seen: set[str] = set()
        attribute(first, self.context, seen)
        result = attribute(second, self.context, seen)
        self.assertTrue(result.syndicated)

    def test_different_pages_are_independent(self):
        first = extract(
            "https://www.bangkokpost.example/lunch-set",
            "Sushi House Sukhumvit adds a weekday lunch set",
            "Sushi House Sukhumvit serves a weekday lunch set in Bangkok.",
        )
        second = extract(
            "https://www.example.com/ramen",
            "Ramen Taro launches a new lunch promotion",
            "Ramen Taro in Bangkok starts a weekday lunch promotion.",
        )
        seen: set[str] = set()
        attribute(first, self.context, seen)
        result = attribute(second, self.context, seen)
        self.assertFalse(result.syndicated)
        self.assertEqual(result.entity, "Ramen Taro")

    def test_syndication_keys_include_canonical_and_title(self):
        page = extract(
            "https://www.bangkokpost.example/lunch-set",
            "Sushi House Sukhumvit adds a weekday lunch set",
            "Sushi House Sukhumvit serves a weekday lunch set in Bangkok.",
            canonical="https://www.bangkokpost.example/lunch-set",
        )
        keys = syndication_keys(page)
        self.assertIn("canonical:https://www.bangkokpost.example/lunch-set", keys)
        self.assertTrue(any(key.startswith("title:") for key in keys))


if __name__ == "__main__":
    unittest.main()
