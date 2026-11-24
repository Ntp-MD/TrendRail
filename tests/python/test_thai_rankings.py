import unittest
from unittest.mock import patch

from backend.collectors.adapters import thai_trends
from backend.collectors.job import validate_collect_payload
from backend.collectors.registry import get_connector


class ThaiRankingsTest(unittest.TestCase):
    @patch.object(thai_trends, "fetch_rss")
    def test_search_filters_titles_and_builds_distinct_links(self, rss):
        rss.return_value = b"<rss><channel><item><title>Blue Whale</title></item><item><title>Orca</title></item></channel></rss>"
        connector = get_connector("google_trends_th")
        rows = thai_trends.fetch("*", 2, connector)
        self.assertNotEqual(rows[0].url, rows[1].url)
        self.assertEqual(thai_trends.fetch("whale", 1, connector), rows[:1])
        self.assertEqual(thai_trends.fetch("missing", 1, connector), [])

    @patch.object(thai_trends, "fetch_json")
    def test_article_metrics_and_limit(self, api):
        api.return_value = {
            "items": [
                {
                    "articles": [
                        {"article": "Main_Page", "views": 20, "rank": 1},
                        {"article": "Blue_whale", "views": 12, "rank": 2},
                    ]
                }
            ]
        }
        payload = validate_collect_payload(
            {"connector_id": "wikipedia_top_th", "scope": {"keyword": "*"}}
        )
        rows = thai_trends.fetch("*", 1, get_connector(payload["connector_id"]))
        self.assertEqual(
            [(r.title, r.numeric_signal, r.signal_unit) for r in rows],
            [("Blue whale", 12, "views")],
        )
