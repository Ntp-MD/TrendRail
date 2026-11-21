"""Pilot tests: discovery outcomes and the offline fixture run end to end, no network."""

import json
import pathlib
import socket
import sys
import tempfile
import unittest
import urllib.request
from contextlib import contextmanager
from dataclasses import replace
from datetime import datetime, timezone
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from collectors.contract import RawRecord  # noqa: E402
from collectors.http import TransportError  # noqa: E402
from research import cases, discovery  # noqa: E402
from research.discovery import run_discovery  # noqa: E402
from research.extraction import ExtractedPage, extract_page  # noqa: E402
from research.pilot import render_markdown, run_pilot  # noqa: E402
from research.planner import Competitor, plan_queries  # noqa: E402

NOW = datetime(2026, 11, 20, 15, 0, tzinfo=timezone.utc)


@contextmanager
def blocking_network():
    """Fail instead of silently reaching a service, in the device-agent fixture style."""

    def _blocked(*args, **kwargs):
        raise AssertionError("network access is not allowed in research fixtures")

    with (
        patch.object(socket.socket, "connect", _blocked),
        patch.object(urllib.request, "urlopen", _blocked),
    ):
        yield


def raw(
    url: str,
    title: str = "Fixture story headline about a Bangkok lunch set",
    published: str | None = "2026-11-18T00:00:00+00:00",
) -> RawRecord:
    return RawRecord(
        source="gnews",
        connector_id="gnews_search",
        source_item_id=url,
        url=url,
        title=title,
        published_at=published,
    )


def planned_queries():
    return plan_queries(cases.fixture_context(), cases.fixture_question())


class DiscoveryTests(unittest.TestCase):
    def test_canonical_dedupe_keeps_per_query_links(self):
        planned = planned_queries()
        feeds = {
            planned[0].query: [raw("https://news.example/a?utm_source=gnews")],
            planned[1].query: [raw("https://news.example/a", "Same document via second query")],
        }

        def fetch(keyword, limit):
            return feeds.get(keyword, [])

        result = run_discovery(planned, fetch)
        first_row, second_row = result.rows[0], result.rows[1]
        self.assertIsNone(first_row.results[0].skip_reason)
        self.assertEqual(second_row.results[0].skip_reason, "duplicate_across_queries")
        self.assertEqual(len(result.documents), 1)
        self.assertEqual(second_row.results[0].canonical_url, result.documents[0].canonical_url)

    def test_duplicate_within_one_query_is_skipped_once(self):
        planned = planned_queries()
        feeds = {
            planned[0].query: [
                raw("https://news.example/a"),
                raw("https://news.example/a?utm_source=x", "Duplicate in the same query"),
            ]
        }
        result = run_discovery(planned, lambda keyword, limit: feeds.get(keyword, []))
        row = result.rows[0]
        self.assertEqual(len(row.results), 2)
        self.assertIsNone(row.results[0].skip_reason)
        self.assertEqual(row.results[1].skip_reason, "duplicate_in_query")
        self.assertEqual(len(result.documents), 1)

    def test_provider_failure_is_a_coverage_outcome(self):
        planned = planned_queries()

        def fetch(keyword, limit):
            if keyword == planned[1].query:
                raise TransportError("HTTP Error 429: Too Many Requests")
            return [raw("https://news.example/a")]

        result = run_discovery(planned, fetch)
        failed = result.rows[1]
        self.assertFalse(failed.ok)
        self.assertEqual(failed.provider_error_kind, "rate_limited")
        self.assertIn("429", failed.provider_error)
        self.assertEqual(failed.results, ())
        self.assertTrue(result.rows[0].ok)

    def test_unknown_provider_failure_is_normalized(self):
        planned = planned_queries()
        result = run_discovery(
            planned, lambda keyword, limit: (_ for _ in ()).throw(OSError("boom"))
        )
        self.assertFalse(result.rows[0].ok)
        self.assertEqual(result.rows[0].provider_error_kind, "provider_error")

    def test_provider_limit_bounds_results(self):
        planned = planned_queries()
        records = [
            raw(f"https://news.example/{index}", f"Fixture story headline number {index}")
            for index in range(10)
        ]
        result = run_discovery(planned, lambda keyword, limit: records)
        self.assertEqual(len(result.rows[0].results), planned[0].max_results)

    def test_malformed_and_invalid_links_get_skip_reasons(self):
        planned = planned_queries()
        result = run_discovery(
            planned,
            lambda keyword, limit: [
                raw("", "Missing link fixture headline"),
                raw("javascript:alert(1)", "Invalid url fixture headline"),
            ],
        )
        reasons = [link.skip_reason for link in result.rows[0].results]
        self.assertEqual(reasons, ["malformed", "invalid_url"])

    def test_gnews_transport_is_importable_but_not_called(self):
        self.assertTrue(callable(discovery.gnews_fetch))
        self.assertEqual(discovery.run_discovery.__defaults__, (None,))


class FixturePilotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with blocking_network():
            cls.report = run_pilot(
                cases.fixture_case(),
                cases.fixture_discovery_fetch(),
                cases.fixture_page_fetch,
                now=NOW,
            )
        cls.data = cls.report.as_dict()

    def test_runs_four_queries_and_reports_coverage(self):
        self.assertEqual(len(self.data["queries"]), 4)
        self.assertEqual(self.data["overall"], "partial")
        self.assertEqual(
            self.data["coverage"],
            {
                "Sushi House Sukhumvit": "covered",
                "Ramen Taro": "partial",
                "Kome Kitchen": "insufficient",
            },
        )
        self.assertEqual(self.data["market_signal"], "covered")

    def test_evidence_has_a_competitor_observation_and_an_external_signal(self):
        kinds = [item["kind"] for item in self.data["evidence"]]
        self.assertEqual(kinds.count("competitor_observation"), 2)
        self.assertEqual(kinds.count("external_signal"), 1)

    def test_quotes_match_the_original_publisher_page(self):
        pages = cases.fixture_pages()
        fetched = pages[cases.PUBLISHER_ARTICLE_URL]
        extracted = extract_page(
            cases.PUBLISHER_ARTICLE_URL,
            fetched.body,
            fetched.content_type,
            extracted_at=NOW.isoformat(),
        )
        self.assertIsInstance(extracted, ExtractedPage)
        observation = next(
            item
            for item in self.data["evidence"]
            if item["kind"] == "competitor_observation"
            and item["entity"] == "Sushi House Sukhumvit"
        )
        self.assertIn(observation["passage"], extracted.text)
        self.assertIn("lunch set", observation["passage"].lower())
        self.assertEqual(observation["original_url"], cases.PUBLISHER_ARTICLE_URL)
        self.assertEqual(observation["publisher_date"], "2026-11-18T03:00:00+00:00")
        self.assertEqual(observation["retrieval_time"], NOW.isoformat())

    def test_unknown_date_stays_unknown_on_the_competitor_page(self):
        observation = next(
            item
            for item in self.data["evidence"]
            if item["kind"] == "competitor_observation" and item["entity"] == "Ramen Taro"
        )
        self.assertIsNone(observation["publisher_date"])
        self.assertTrue(observation["first_party"])
        self.assertEqual(observation["original_url"], cases.COMPETITOR_OFFERS_URL)

    def test_external_signal_is_dated_market_evidence(self):
        signal = next(item for item in self.data["evidence"] if item["kind"] == "external_signal")
        self.assertEqual(signal["original_url"], cases.MARKET_ARTICLE_URL)
        self.assertEqual(signal["publisher_date"], "2026-11-19T05:00:00+00:00")
        self.assertIn("lunch", signal["passage"].lower())

    def test_skip_reasons_cover_syndication_geography_and_unsupported_page(self):
        reasons = [page["skip_reason"] for page in self.data["pages"]]
        self.assertIn("syndicated_duplicate", reasons)
        self.assertIn("same_name_outside_market:chiang mai", reasons)
        self.assertIn("unsupported_content_type", reasons)
        self.assertIn("evidence", [page["status"] for page in self.data["pages"]])

    def test_discovery_marks_the_cross_query_duplicate(self):
        duplicated = [
            link
            for row in self.data["discovery"]["rows"]
            for link in row["results"]
            if link["skip_reason"] == "duplicate_across_queries"
        ]
        self.assertEqual(len(duplicated), 1)

    def test_provider_failure_is_recorded_not_raised(self):
        failed = [row for row in self.data["discovery"]["rows"] if not row["ok"]]
        self.assertEqual(len(failed), 1)
        self.assertEqual(failed[0]["entity"], "Kome Kitchen")
        self.assertEqual(failed[0]["provider_error_kind"], "rate_limited")

    def test_missing_coverage_statement_names_the_gaps(self):
        missing = self.data["missing_coverage"]
        self.assertTrue(any("Kome Kitchen" in statement for statement in missing))
        self.assertTrue(any("Ramen Taro" in statement for statement in missing))
        self.assertFalse(any("Sushi House Sukhumvit" in statement for statement in missing))

    def test_report_json_round_trips(self):
        round_tripped = json.loads(json.dumps(self.data, ensure_ascii=False))
        self.assertEqual(round_tripped, self.data)
        self.assertEqual(round_tripped["evidence"], self.data["evidence"])

    def test_render_markdown_is_a_standalone_fixture_report(self):
        markdown = render_markdown(self.report)
        self.assertIn("# Research pilot coverage report", markdown)
        self.assertIn("## The generated queries", markdown)
        self.assertNotIn("four discovery queries", markdown)
        self.assertNotIn("its three competitors", markdown)
        self.assertIn("## Coverage verdict", markdown)
        self.assertIn("Overall coverage: partial", markdown)
        self.assertIn(cases.PUBLISHER_ARTICLE_URL, markdown)
        self.assertIn("Publisher date: unknown", markdown)
        self.assertIn("The real owner-confirmed live run is still required", markdown)
        self.assertIn("python scripts/run_research_pilot.py --case fixtures", markdown)
        self.assertNotIn("](../", markdown)
        self.assertIn("same-name business outside the target market", markdown)
        self.assertIn("syndicated copy", markdown)
        self.assertIn("unsupported non-HTML page", markdown)
        self.assertNotIn("\n|", markdown)

    def test_fixture_run_is_deterministic(self):
        with blocking_network():
            again = run_pilot(
                cases.fixture_case(),
                cases.fixture_discovery_fetch(),
                cases.fixture_page_fetch,
                now=NOW,
            )
        self.assertEqual(again.as_dict(), self.data)

    def test_page_transport_failure_leaves_no_evidence(self):
        def failing_page_fetch(url):
            raise TransportError("fixture page transport failed")

        with blocking_network():
            report = run_pilot(
                cases.fixture_case(),
                cases.fixture_discovery_fetch(),
                failing_page_fetch,
                now=NOW,
            )
        self.assertEqual(report.overall, "insufficient")
        self.assertEqual(report.market_signal, "missing")
        self.assertEqual(report.evidence, ())
        self.assertTrue(all(page["skip_reason"] == "page_fetch_failed" for page in report.pages))


class OwnerInputsTests(unittest.TestCase):
    def write_inputs(self, payload) -> pathlib.Path:
        directory = tempfile.mkdtemp()
        path = pathlib.Path(directory) / "owner-inputs.json"
        path.write_text(json.dumps(payload), encoding="utf-8")
        return path

    def test_example_inputs_round_trip_to_the_same_plan(self):
        payload = cases.example_inputs_payload()
        context, question = cases.load_inputs(self.write_inputs(payload))
        self.assertEqual(context.workspace, cases.FIXTURE_WORKSPACE)
        self.assertEqual(question.topic_id, "lunch_offers")
        self.assertEqual(
            [query.as_dict() for query in plan_queries(context, question)],
            [query.as_dict() for query in planned_queries()],
        )

    def test_loader_accepts_topic_only_inputs(self):
        payload = cases.example_inputs_payload()
        payload["business_context"]["competitors"] = []
        context, question = cases.load_inputs(self.write_inputs(payload))
        self.assertEqual(context.competitors, ())
        queries = plan_queries(context, question)
        self.assertEqual(len(queries), 1)
        self.assertEqual(queries[0].purpose, "market")

    def test_loader_uses_the_known_topic_catalogue(self):
        payload = cases.example_inputs_payload()
        payload["business_context"]["topics"] = [{"id": "menu_pricing"}]
        payload["question"] = {
            "text": "Are our menu prices above the nearby market?",
            "topic_id": "menu_pricing",
        }
        context, question = cases.load_inputs(self.write_inputs(payload))
        queries = plan_queries(context, question)
        self.assertTrue(all(query.topic_id == "menu_pricing" for query in queries))
        self.assertIn("menu price", queries[0].query)

    def test_loader_rejects_incomplete_inputs(self):
        payload = cases.example_inputs_payload()
        payload["business_context"].pop("competitors")
        with self.assertRaises(ValueError):
            cases.load_inputs(self.write_inputs(payload))

        payload = cases.example_inputs_payload()
        payload["business_context"]["language"] = "fr"
        with self.assertRaises(ValueError):
            cases.load_inputs(self.write_inputs(payload))

        payload = cases.example_inputs_payload()
        payload["business_context"]["topics"] = [{"id": "lunch_offers", "terms_en": []}]
        with self.assertRaises(ValueError):
            cases.load_inputs(self.write_inputs(payload))


class VariableCoverageTests(unittest.TestCase):
    def run_case(self, case):
        with blocking_network():
            return run_pilot(
                case, cases.fixture_discovery_fetch(), cases.fixture_page_fetch, now=NOW
            )

    def test_one_competitor_plan_completes_through_the_pilot(self):
        base = cases.fixture_case()
        case = replace(
            base, context=replace(base.context, competitors=base.context.competitors[:1])
        )
        report = self.run_case(case)
        self.assertEqual(len(report.queries), 2)
        self.assertEqual(list(report.coverage), [base.context.competitors[0].name])

    def test_four_competitor_plan_adds_a_bounded_query(self):
        base = cases.fixture_case()
        extra = Competitor("Extra Place", urls=("https://extra.example",))
        case = replace(
            base, context=replace(base.context, competitors=base.context.competitors + (extra,))
        )
        report = self.run_case(case)
        self.assertEqual(len(report.queries), 5)
        self.assertEqual(list(report.coverage)[-1], "Extra Place")
        for query in report.queries:
            self.assertEqual(query["page"], 1)
            self.assertLessEqual(query["max_results"], 10)

    def test_topic_only_run_keeps_the_market_signal(self):
        base = cases.fixture_case()
        case = replace(base, context=replace(base.context, competitors=()))
        report = self.run_case(case)
        self.assertEqual(len(report.queries), 1)
        self.assertEqual(report.coverage, {})
        self.assertIn(report.market_signal, ("covered", "partial"))
        self.assertIn("## The generated queries", render_markdown(report))

    def test_thai_topic_only_query_keeps_thai_terms(self):
        base = cases.fixture_case()
        context = replace(
            base.context,
            language="th",
            city="กรุงเทพมหานคร",
            industry="ร้านอาหารญี่ปุ่น",
            competitors=(),
        )
        question = replace(base.question, text="ควรตอบสนองโปรโมชั่นกลางวันไหนดี")
        queries = plan_queries(context, question)
        self.assertEqual(len(queries), 1)
        self.assertIn("โปรโมชั่นกลางวัน", queries[0].query)
        self.assertNotIn("lunch special", queries[0].query)


if __name__ == "__main__":
    unittest.main()
