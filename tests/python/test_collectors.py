"""Collector quality-gate tests: fixtures only, no network, no database."""

import contextlib
import hashlib
import io
import json
import os
import pathlib
import sys
import tempfile
import types
import unittest
from datetime import datetime, timezone
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from collectors import dry_run, store
from collectors import worker as collector_worker
from collectors.adapters import gdelt, gnews
from collectors.contract import QUALITY_RULES_VERSION, CancelledRun, RawRecord
from collectors.dry_run import write_report
from collectors.http import TransportError
from collectors.job import validate_collect_payload
from collectors.quality import canonicalize_url, gate
from collectors.registry import Connector, get_connector

NOW = datetime(2026, 11, 12, 12, 0, tzinfo=timezone.utc)
TEST_CONNECTOR = Connector(
    connector_id="test_search",
    source="example",
    scope="keyword",
    record_kind="content",
    enabled=True,
    dry_run=True,
    rights="test",
)


def raw(**overrides):
    values = {
        "source": "example",
        "connector_id": "test_search",
        "source_item_id": "1001",
        "url": "https://example.com/story",
        "title": "Thailand startup ecosystem update",
        "author_id": "pg",
        "author_display": "pg",
        "published_at": "2026-11-11T00:00:00Z",
        "engagement": {"views": 10, "comments": 2},
        "numeric_signal": 10,
        "signal_unit": "views",
    }
    values.update(overrides)
    return RawRecord(**values)


class QualityTests(unittest.TestCase):
    def setUp(self):
        self.connector = TEST_CONNECTOR

    def gate_one(self, record):
        return gate([record], self.connector, now=NOW)

    def test_accepts_valid_record(self):
        outcome = self.gate_one(raw())
        self.assertEqual(len(outcome.accepted), 1)
        self.assertEqual(outcome.rejected, [])
        self.assertEqual(outcome.accepted[0].language, "en")

    def test_rejects_missing_title(self):
        self.assertEqual(self.gate_one(raw(title="")).rejected[0].reason, "malformed")

    def test_rejects_bad_url(self):
        self.assertEqual(
            self.gate_one(raw(url="javascript:alert(1)")).rejected[0].reason, "bad_url"
        )

    def test_strips_html_and_tracking_params(self):
        outcome = self.gate_one(
            raw(
                title="<b>Thailand</b> startup ecosystem update",
                url="https://example.com/a?utm_source=x",
            )
        )
        record = outcome.accepted[0]
        self.assertEqual(record.title, "Thailand startup ecosystem update")
        self.assertEqual(record.canonical_url, "https://example.com/a")

    def test_rejects_wrong_language(self):
        outcome = self.gate_one(raw(title="泰国创业公司生态更新消息"))
        self.assertEqual(outcome.rejected[0].reason, "unsupported_language")

    def test_rejects_declared_language_outside_the_connector(self):
        # Latin-script Serbian must not pass as English; the provider knows the language.
        outcome = self.gate_one(
            raw(title="Blic story about a young man", raw_source_ref={"language": "Serbian"})
        )
        self.assertEqual(outcome.rejected[0].reason, "unsupported_language")

    def test_declared_english_language_wins_over_script_guess(self):
        outcome = self.gate_one(raw(raw_source_ref={"language": "English"}))
        self.assertEqual(outcome.accepted[0].language, "en")

    def test_declared_thai_language_is_accepted(self):
        outcome = self.gate_one(raw(title="ข่าวธุรกิจออนไลน์วันนี้", raw_source_ref={"language": "Thai"}))
        self.assertEqual(outcome.accepted[0].language, "th")

    def test_rejects_spam(self):
        outcome = self.gate_one(raw(title="Casino bonus crypto giveaway today"))
        self.assertEqual(outcome.rejected[0].reason, "spam")

    def test_rejects_future_date(self):
        outcome = self.gate_one(raw(published_at="2026-11-20T00:00:00Z"))
        self.assertEqual(outcome.rejected[0].reason, "out_of_window")

    def test_rejects_metric_anomaly(self):
        outcome = self.gate_one(raw(numeric_signal=-5))
        self.assertEqual(outcome.rejected[0].reason, "metric_invalid")

    def test_duplicate_source_id_counts_once(self):
        outcome = gate([raw(), raw()], self.connector, now=NOW)
        self.assertEqual(len(outcome.accepted), 1)
        self.assertEqual(outcome.duplicates, 1)

    def test_short_title_is_quarantined(self):
        outcome = self.gate_one(raw(title="Hi"))
        self.assertEqual(outcome.accepted, [])
        self.assertEqual(len(outcome.quarantined), 1)

    def test_canonicalize_rejects_private_host(self):
        with self.assertRaises(ValueError):
            canonicalize_url("http://127.0.0.1/private")


class GdeltAdapterTests(unittest.TestCase):
    connector = get_connector("gdelt_doc")

    def fetch(self, articles, limit=10):
        with patch(
            "collectors.adapters.gdelt.fetch_json", return_value={"articles": articles}
        ) as fake:
            records = gdelt.fetch("Thailand", limit, self.connector)
        return records, fake.call_args[0][0]

    def test_maps_articles_to_raw_records(self):
        records, url = self.fetch(
            [
                {
                    "url": "https://example.com/a?utm=1",
                    "title": "Thailand startup raises fund",
                    "seendate": "20261111T004500Z",
                    "domain": "example.com",
                    "language": "English",
                    "sourcecountry": "Thailand",
                },
                {"title": "missing url"},
            ]
        )
        self.assertIn("query=%22Thailand%22", url)
        self.assertIn("maxrecords=10", url)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record.source, "gdelt")
        self.assertEqual(
            record.source_item_id, hashlib.sha256(b"https://example.com/a?utm=1").hexdigest()
        )
        self.assertEqual(record.published_at, "2026-11-11T00:45:00+00:00")
        self.assertEqual(record.author_display, "example.com")

    def test_bad_seendate_is_none(self):
        records, _ = self.fetch(
            [{"url": "https://example.com/b", "title": "A story", "seendate": "bad"}]
        )
        self.assertIsNone(records[0].published_at)

    def test_caps_max_records(self):
        _, url = self.fetch([], limit=500)
        self.assertIn("maxrecords=250", url)

    def test_gate_accepts_adapter_output(self):
        records, _ = self.fetch(
            [
                {
                    "url": "https://example.com/a",
                    "title": "Thailand startup raises fund",
                    "seendate": "20261111T004500Z",
                    "domain": "example.com",
                }
            ]
        )
        outcome = gate(records, self.connector, now=NOW)
        self.assertEqual(len(outcome.accepted), 1)
        self.assertEqual(outcome.accepted[0].language, "en")

    def test_query_is_a_sanitized_exact_phrase(self):
        with patch("collectors.adapters.gdelt.fetch_json", return_value={"articles": []}) as fake:
            gdelt.fetch('digital marketing" OR sourcelang:serbian', 5, self.connector)
        query = parse_qs(urlparse(fake.call_args[0][0]).query)["query"][0]
        self.assertEqual(query, '"digital marketing OR sourcelang:serbian"')

    def test_single_word_query_requires_repeated_mentions(self):
        with patch("collectors.adapters.gdelt.fetch_json", return_value={"articles": []}) as fake:
            gdelt.fetch("SEO", 5, self.connector)
        query = parse_qs(urlparse(fake.call_args[0][0]).query)["query"][0]
        self.assertEqual(query, '"SEO" repeat2:"SEO"')

    def test_retries_a_throttle_once(self):
        with (
            patch(
                "collectors.adapters.gdelt.fetch_json",
                side_effect=[TransportError("HTTP Error 429: Too Many Requests"), {"articles": []}],
            ) as fake,
            patch("collectors.adapters.gdelt.time.sleep") as sleep,
        ):
            records = gdelt.fetch("x", 1, self.connector)
        self.assertEqual(records, [])
        self.assertEqual(fake.call_count, 2)
        sleep.assert_called_once()

    def test_retries_a_transient_transport_error_once(self):
        with (
            patch(
                "collectors.adapters.gdelt.fetch_json",
                side_effect=[TransportError("handshake operation timed out"), {"articles": []}],
            ) as fake,
            patch("collectors.adapters.gdelt.time.sleep"),
        ):
            records = gdelt.fetch("x", 1, self.connector)
        self.assertEqual(records, [])
        self.assertEqual(fake.call_count, 2)


GNEWS_FEED = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>"SEO" - Google News</title>
<item><title>ทำไมบริการรับทำ SEO ถึงสำคัญกับธุรกิจ - Brand Inside</title>
<link>https://news.google.com/rss/articles/abc</link>
<pubDate>Sat, 14 Nov 2026 10:00:00 GMT</pubDate>
<source url="https://www.brandinside.asia">Brand Inside</source></item>
<item><title>Second marketing story - Example</title>
<link>https://news.google.com/rss/articles/def</link>
<pubDate>Fri, 13 Nov 2026 09:00:00 GMT</pubDate>
<source url="https://example.com">Example</source></item>
<item><title>missing link</title></item>
</channel></rss>"""


class GnewsAdapterTests(unittest.TestCase):
    connector = get_connector("gnews_search")

    def fetch(self, xml, limit=10):
        with patch("collectors.adapters.gnews._fetch", return_value=xml.encode("utf-8")) as fake:
            return gnews.fetch("SEO", limit, self.connector), fake

    def test_maps_feed_items(self):
        records, _ = self.fetch(GNEWS_FEED)
        self.assertEqual(len(records), 2)
        first = records[0]
        self.assertEqual(first.source, "gnews")
        self.assertEqual(first.title, "ทำไมบริการรับทำ SEO ถึงสำคัญกับธุรกิจ - Brand Inside")
        self.assertEqual(first.published_at, "2026-11-14T10:00:00+00:00")
        self.assertEqual(first.author_display, "Brand Inside")
        self.assertEqual(first.author_id, "https://www.brandinside.asia")
        self.assertEqual(first.raw_source_ref["channel_url"], "https://www.brandinside.asia")
        self.assertEqual(len(first.source_item_id), 64)

    def test_respects_limit_and_dedupes_urls(self):
        records, _ = self.fetch(GNEWS_FEED, limit=1)
        self.assertEqual(len(records), 1)

        duplicated = GNEWS_FEED.replace("articles/def", "articles/abc")
        records, _ = self.fetch(duplicated)
        self.assertEqual(len(records), 1)

    def test_bad_pub_date_is_none(self):
        xml = GNEWS_FEED.replace("Sat, 14 Nov 2026 10:00:00 GMT", "not a date")
        records, _ = self.fetch(xml)
        self.assertIsNone(records[0].published_at)

    def test_invalid_xml_raises_transport_error(self):
        with patch("collectors.adapters.gnews._fetch", return_value=b"<rss"):
            with self.assertRaises(TransportError):
                gnews.fetch("SEO", 10, self.connector)

    def test_gate_accepts_feed_titles(self):
        records, _ = self.fetch(GNEWS_FEED)
        outcome = gate(
            records, self.connector, now=datetime(2026, 11, 15, 12, 0, tzinfo=timezone.utc)
        )
        self.assertEqual({record.language for record in outcome.accepted}, {"th", "en"})

    def test_feed_request_uses_headline_locale(self):
        with patch("collectors.adapters.gnews.urllib.request.urlopen") as urlopen:
            urlopen.return_value.__enter__.return_value.read.return_value = GNEWS_FEED.encode(
                "utf-8"
            )
            gnews.fetch("SEO", 5, self.connector)
        url = urlopen.call_args[0][0].full_url
        self.assertIn("q=SEO", url)
        self.assertIn("hl=th", url)
        self.assertIn("ceid=TH%3Ath", url)


class ReportTests(unittest.TestCase):
    def test_report_contains_hashes_not_titles(self):
        connector = TEST_CONNECTOR
        outcome = gate([raw(title="Secret title that should not be stored")], connector, now=NOW)
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "report.jsonl"
            write_report(path, outcome)
            text = path.read_text(encoding="utf-8")
        self.assertNotIn("Secret title", text)
        expected = hashlib.sha256(b"https://example.com/story").hexdigest()
        self.assertIn(expected, text)
        line = json.loads(text.splitlines()[0])
        self.assertEqual(line["status"], "accepted")
        self.assertNotIn("title", line)

    def test_second_run_appends_to_report(self):
        outcome = gate([raw()], TEST_CONNECTOR, now=NOW)
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "report.jsonl"
            write_report(path, outcome)
            write_report(path, outcome)
            lines = path.read_text(encoding="utf-8").splitlines()
        self.assertEqual(len(lines), 2)


class JobPayloadTests(unittest.TestCase):
    def validate(self, payload):
        return validate_collect_payload(payload, lambda _: TEST_CONNECTOR)

    def test_valid_payload(self):
        payload = self.validate(
            {
                "connector_id": "test_search",
                "scope": {"keyword": "Thailand"},
                "mode": "manual",
                "dry_run": True,
                "max_records": 50,
            }
        )
        self.assertEqual(payload["scope"]["keyword"], "Thailand")
        self.assertTrue(payload["dry_run"])

    def test_rejects_unknown_fields(self):
        with self.assertRaises(ValueError):
            self.validate({"connector_id": "test_search", "scope": {"keyword": "x"}, "surprise": 1})

    def test_rejects_disabled_connector(self):
        with self.assertRaises(ValueError):
            validate_collect_payload(
                {"connector_id": "google_trends_th", "scope": {"keyword": "x"}, "dry_run": True}
            )

    def test_rejects_writes(self):
        with patch.dict(os.environ, {"COLLECTOR_WRITE_ENABLED": "0"}):
            with self.assertRaises(ValueError):
                self.validate(
                    {"connector_id": "test_search", "scope": {"keyword": "x"}, "dry_run": False}
                )

    def test_allows_writes_when_enabled(self):
        with patch.dict(os.environ, {"COLLECTOR_WRITE_ENABLED": "1"}):
            payload = self.validate(
                {"connector_id": "test_search", "scope": {"keyword": "x"}, "dry_run": False}
            )
        self.assertFalse(payload["dry_run"])

    def test_rejects_bad_limits_and_modes(self):
        for payload in (
            {"connector_id": "test_search", "scope": {"keyword": "x"}, "max_records": 0},
            {"connector_id": "test_search", "scope": {"keyword": "x"}, "max_records": 101},
            {"connector_id": "test_search", "scope": {"keyword": "x"}, "mode": "cron"},
            # Collections are manual-only; the scheduled mode was removed 2026-11-14.
            {"connector_id": "test_search", "scope": {"keyword": "x"}, "mode": "scheduled"},
            {"connector_id": "test_search", "scope": {}},
        ):
            with self.assertRaises(ValueError):
                self.validate(payload)

    def test_quality_rules_version_must_match(self):
        payload = {"connector_id": "test_search", "scope": {"keyword": "x"}}
        self.assertEqual(
            self.validate({**payload, "quality_rules_version": QUALITY_RULES_VERSION})[
                "quality_rules_version"
            ],
            QUALITY_RULES_VERSION,
        )
        with self.assertRaises(ValueError):
            self.validate({**payload, "quality_rules_version": "2026-01-01.1"})

    def test_accepts_positive_job_id(self):
        payload = self.validate(
            {"connector_id": "test_search", "scope": {"keyword": "x"}, "job_id": 42}
        )
        self.assertEqual(payload["job_id"], 42)

    def test_rejects_bad_job_id(self):
        base = {"connector_id": "test_search", "scope": {"keyword": "x"}}
        for value in (0, -1, "42", True, 1.5):
            with self.assertRaises(ValueError):
                self.validate({**base, "job_id": value})

    def test_job_id_is_optional(self):
        payload = self.validate({"connector_id": "test_search", "scope": {"keyword": "x"}})
        self.assertNotIn("job_id", payload)


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.orig = {
            "env": os.environ.get(store.WRITE_ENV),
            "configured": store.db.configured,
            "user_id": store.db.user_id,
            "request": store.db._request,
        }
        self.calls = []
        self.existing_records = []
        self.existing_items = []
        self.fail_on = set()
        self.job_row = None
        os.environ[store.WRITE_ENV] = "1"
        store.db.configured = lambda: True
        store.db.user_id = lambda: "user-1"
        store.db._request = self.fake_request

    def tearDown(self):
        if self.orig["env"] is None:
            os.environ.pop(store.WRITE_ENV, None)
        else:
            os.environ[store.WRITE_ENV] = self.orig["env"]
        store.db.configured = self.orig["configured"]
        store.db.user_id = self.orig["user_id"]
        store.db._request = self.orig["request"]

    def fake_request(self, method, path, payload=None, prefer="", **kwargs):
        self.calls.append((method, path, payload, prefer))
        table = path.split("?")[0]
        if method == "PATCH":
            return None
        if method == "POST" and table in self.fail_on:
            raise RuntimeError(f"boom: {table}")
        if method == "GET":
            if table == "jobs":
                return [self.job_row] if self.job_row else []
            if table == "collector_records":
                return self.existing_records
            if table == "items":
                return self.existing_items
            if table == "workspaces":
                return [{"owner_id": "owner-2"}]
            return []
        if table == "collector_records":
            return [
                {"id": f"rec-{row['source_item_id']}", "source_item_id": row["source_item_id"]}
                for row in payload
            ]
        if table == "items":
            return [
                {"id": f"item-{row['canonical_url']}", "canonical_url": row["canonical_url"]}
                for row in payload
            ]
        return None

    def save(self, cancel_check=None):
        outcome = gate([raw()], TEST_CONNECTOR, now=NOW)
        return store.save_accepted(
            TEST_CONNECTOR,
            "Thailand",
            outcome.accepted,
            outcome.counters(1),
            cancel_check=cancel_check,
        )

    def posts(self, table, resolution=""):
        return [
            payload
            for method, path, payload, prefer in self.calls
            if method == "POST" and path.startswith(table) and resolution in prefer
        ]

    def test_writes_disabled_by_default(self):
        os.environ.pop(store.WRITE_ENV, None)
        with self.assertRaises(RuntimeError):
            store.save_accepted(TEST_CONNECTOR, "Thailand", [], {})

    def test_save_upserts_records_items_links_state(self):
        result = self.save()

        paths = [call[1].split("?")[0] for call in self.calls]
        self.assertIn("collector_records", paths)
        self.assertIn("items", paths)
        self.assertIn("collector_item_links", paths)
        self.assertIn("collector_state", paths)
        self.assertFalse(any(call[0] == "DELETE" for call in self.calls))

        item_call = next(
            call for call in self.calls if call[0] == "POST" and call[1].startswith("items?")
        )
        self.assertEqual(item_call[2][0]["metric"], "views")
        self.assertEqual(item_call[2][0]["body"], "")
        self.assertEqual(item_call[2][0]["score"], 10)
        self.assertEqual(item_call[2][0]["record_id"], "rec-1001")
        self.assertEqual(result["written"], 1)
        self.assertEqual(result["inserted"], 1)
        self.assertEqual(result["updated"], 0)

    def test_uses_two_batched_reads_per_run(self):
        self.save()
        gets = [path for method, path, _, _ in self.calls if method == "GET"]
        self.assertEqual(len(gets), 2)
        self.assertTrue(gets[0].startswith("collector_records?"))
        self.assertTrue(gets[1].startswith("items?"))

    def test_repeat_run_merges_keywords(self):
        self.existing_records = [{"source_item_id": "1001", "keywords_matched": ["old"]}]

        result = self.save()

        self.assertEqual(result["inserted"], 0)
        self.assertEqual(result["updated"], 1)
        record = self.posts("collector_records")[0][0]
        self.assertEqual(record["keywords_matched"], ["old", "Thailand"])

    def test_existing_item_refreshes_metric_columns_only(self):
        self.existing_items = [
            {
                "id": "item-x",
                "canonical_url": "https://example.com/story",
                "deleted_at": None,
                "record_id": "rec-old",
            }
        ]

        self.save()

        self.assertEqual(self.posts("items", "ignore-duplicates"), [])
        self.assertEqual(self.posts("items"), [])
        patches = [
            call for call in self.calls if call[0] == "PATCH" and call[1].startswith("items?")
        ]
        self.assertEqual(len(patches), 1)
        self.assertEqual(patches[0][2], {"score": 10, "metric": "views"})
        self.assertIn("canonical_url=in.(", patches[0][1])
        self.assertIn("deleted_at=is.null", patches[0][1])

    def test_existing_item_without_record_id_gets_lineage(self):
        self.existing_items = [
            {
                "id": "item-x",
                "canonical_url": "https://example.com/story",
                "deleted_at": None,
                "record_id": None,
            }
        ]

        self.save()

        lineage = [
            call
            for call in self.calls
            if call[0] == "PATCH" and call[2] == {"record_id": "rec-1001"}
        ]
        self.assertEqual(len(lineage), 1)
        self.assertIn("record_id=is.null", lineage[0][1])

    def test_workspace_owned_by_another_user_scopes_reads_by_workspace(self):
        # The configured platform owner is user-1; this customer workspace belongs to owner-2.
        outcome = gate(
            [raw(), raw(source_item_id="1002", url="https://example.com/second")],
            TEST_CONNECTOR,
            now=NOW,
        )
        self.existing_items = [
            {
                "id": "item-x",
                "canonical_url": "https://example.com/story",
                "deleted_at": None,
                "record_id": None,
            }
        ]

        with patch.object(store.db, "workspace_id", lambda: "ws-1"):
            store.save_accepted(TEST_CONNECTOR, "Thailand", outcome.accepted, {})

        record_get = next(
            call[1]
            for call in self.calls
            if call[0] == "GET" and call[1].startswith("collector_records?")
        )
        item_get = next(
            call[1] for call in self.calls if call[0] == "GET" and call[1].startswith("items?")
        )
        for path in (record_get, item_get):
            self.assertIn("workspace_id=eq.ws-1", path)
            self.assertNotIn("user_id=eq.user-1", path)

        metric = next(
            call
            for call in self.calls
            if call[0] == "PATCH" and call[2] == {"score": 10, "metric": "views"}
        )
        self.assertIn("workspace_id=eq.ws-1", metric[1])
        self.assertNotIn("user_id=eq.user-1", metric[1])

        # The existing URL was resolved, so it is not inserted again.
        inserted = self.posts("items", "ignore-duplicates")[0]
        self.assertEqual([row["canonical_url"] for row in inserted], ["https://example.com/second"])

        lineage = [
            call
            for call in self.calls
            if call[0] == "PATCH" and call[2] == {"record_id": "rec-1001"}
        ]
        self.assertEqual(len(lineage), 1)

        # New rows carry the workspace owner in the legacy user column, not the platform owner.
        self.assertEqual(self.posts("collector_records")[0][0]["user_id"], "owner-2")
        self.assertEqual(self.posts("items", "ignore-duplicates")[0][0]["user_id"], "owner-2")
        self.assertEqual(self.posts("collector_item_links")[0][0]["user_id"], "owner-2")
        state = self.posts("collector_state")[0][0]
        self.assertEqual((state["user_id"], state["workspace_id"]), ("owner-2", "ws-1"))

    def test_metric_refresh_batches_equal_values(self):
        outcome = gate(
            [raw(), raw(source_item_id="1002", url="https://example.com/second")],
            TEST_CONNECTOR,
            now=NOW,
        )
        store._update_items("user-1", "Thailand", outcome.accepted)
        patches = [call for call in self.calls if call[0] == "PATCH"]
        self.assertEqual(len(patches), 1)
        self.assertIn("example.com%2Fstory", patches[0][1])
        self.assertIn("example.com%2Fsecond", patches[0][1])

    def test_trashed_item_is_not_relinked_or_refreshed(self):
        self.existing_items = [
            {
                "id": "item-x",
                "canonical_url": "https://example.com/story",
                "deleted_at": "2026-11-01T00:00:00Z",
            }
        ]

        self.save()

        self.assertEqual(self.posts("collector_item_links"), [])
        self.assertEqual(self.posts("items"), [])
        self.assertEqual([call for call in self.calls if call[0] == "PATCH"], [])

    def test_success_updates_source_status(self):
        self.save()
        status = self.posts("source_status")[0][0]
        self.assertEqual(status["source"], "example")
        self.assertTrue(status["ok"])
        self.assertEqual(status["count"], 1)

    def test_failed_write_records_error_state_and_reraises(self):
        self.fail_on = {"collector_records"}

        with self.assertRaises(RuntimeError):
            self.save()

        state = self.posts("collector_state")[-1][0]
        self.assertEqual(state["last_status"], "error")
        self.assertNotIn("cursor", state)
        self.assertNotIn("counters", state)

    @staticmethod
    def cancel_after(allowed):
        calls = {"count": 0}

        def check():
            calls["count"] += 1
            return calls["count"] > allowed

        return check

    def test_cancel_before_persist_writes_nothing(self):
        with self.assertRaises(CancelledRun) as raised:
            self.save(cancel_check=lambda: True)

        self.assertEqual([call for call in self.calls if call[0] == "POST"], [])
        self.assertEqual(raised.exception.counters["written"], 0)

    def test_cancel_after_records_stops_before_items(self):
        with self.assertRaises(CancelledRun) as raised:
            self.save(cancel_check=self.cancel_after(1))

        paths = [call[1].split("?")[0] for call in self.calls if call[0] == "POST"]
        self.assertEqual(paths, ["collector_records"])
        self.assertEqual(raised.exception.counters["written"], 1)

    def test_cancel_after_all_writes_skips_health_state(self):
        with self.assertRaises(CancelledRun):
            self.save(cancel_check=self.cancel_after(4))

        paths = [call[1].split("?")[0] for call in self.calls if call[0] == "POST"]
        self.assertIn("collector_item_links", paths)
        self.assertNotIn("collector_state", paths)
        self.assertNotIn("source_status", paths)

    def test_job_cancel_check_reads_owner_scoped_row(self):
        self.job_row = {"cancel_requested": True}

        self.assertTrue(store.job_cancel_check(7, interval=0)())

        path = next(call[1] for call in self.calls if call[1].startswith("jobs?"))
        self.assertIn("id=eq.7", path)
        self.assertIn("user_id=eq.user-1", path)

    def test_job_cancel_check_throttles_and_survives_failures(self):
        self.job_row = {"cancel_requested": False}
        check = store.job_cancel_check(7)
        self.assertFalse(check())
        self.job_row = {"cancel_requested": True}
        self.assertFalse(check())
        self.assertEqual(len([call for call in self.calls if call[1].startswith("jobs?")]), 1)

        def boom(*_args, **_kwargs):
            raise RuntimeError("offline")

        store.db._request = boom
        self.assertFalse(store.job_cancel_check(7, interval=0)())

    def test_job_progress_writes_bounded_steps(self):
        report = store.job_progress(7)
        report(9)

        method, path, payload, _ = self.calls[-1]
        self.assertEqual(method, "PATCH")
        self.assertIn("id=eq.7", path)
        self.assertIn("user_id=eq.user-1", path)
        self.assertEqual(payload, {"progress": 4, "total": 4})

    def test_job_progress_survives_write_failure(self):
        report = store.job_progress(7)

        def boom(*_args, **_kwargs):
            raise RuntimeError("offline")

        store.db._request = boom
        report(2)


class PythonWorkerTests(unittest.TestCase):
    """The in-process collect worker; every Supabase call is faked."""

    def setUp(self):
        self.calls = []
        self.jobs = []
        self.patches = []
        self.orig = {
            "request": collector_worker.db._request,
            "user_id": collector_worker.db.user_id,
            "configured": collector_worker.db.configured,
            "writes": collector_worker.writes_enabled,
            "validate": collector_worker.validate_collect_payload,
            "run": collector_worker.dry_run.run,
            "cancel": collector_worker.job_cancel_check,
            "progress": collector_worker.job_progress,
        }
        collector_worker.db._request = self.fake_request
        collector_worker.db.user_id = lambda: "user-1"
        collector_worker.db.configured = lambda: True
        collector_worker.writes_enabled = lambda: True
        collector_worker.validate_collect_payload = lambda payload: payload
        collector_worker.dry_run.run = lambda *args, **kwargs: {
            "cancelled": False,
            "counters": {"written": 1},
        }
        collector_worker.job_cancel_check = lambda _job_id: lambda: False
        collector_worker.job_progress = lambda _job_id: lambda _step: None

    def tearDown(self):
        collector_worker.db._request = self.orig["request"]
        collector_worker.db.user_id = self.orig["user_id"]
        collector_worker.db.configured = self.orig["configured"]
        collector_worker.writes_enabled = self.orig["writes"]
        collector_worker.validate_collect_payload = self.orig["validate"]
        collector_worker.dry_run.run = self.orig["run"]
        collector_worker.job_cancel_check = self.orig["cancel"]
        collector_worker.job_progress = self.orig["progress"]

    def fake_request(self, method, path, payload=None, prefer="", **_kwargs):
        self.calls.append((method, path, payload, prefer))
        if method == "GET" and path.startswith("jobs?"):
            return list(self.jobs)
        if method == "PATCH" and "id=eq." in path:
            self.patches.append(payload)
            return [
                {
                    "id": 7,
                    "payload": {"connector_id": "gnews_search", "scope": {"keyword": "SEO"}},
                    "attempts": 1,
                }
            ]
        return None

    def job(self, attempts=0):
        return {
            "id": 7,
            "payload": {
                "connector_id": "gnews_search",
                "scope": {"keyword": "SEO"},
                "mode": "manual",
                "dry_run": True,
                "max_records": 20,
            },
            "attempts": attempts,
        }

    def test_idle_tick_only_claims_collect_jobs(self):
        self.assertFalse(collector_worker.tick())
        gets = [call for call in self.calls if call[0] == "GET" and call[1].startswith("jobs?")]
        self.assertEqual(len(gets), 1)
        self.assertIn("kind=eq.collect", gets[0][1])

    def test_claim_sets_running_lease_and_attempt(self):
        self.jobs = [self.job()]
        claimed = collector_worker.claim()
        self.assertEqual(claimed["id"], 7)
        claimed_patch = self.patches[-1]
        self.assertEqual(claimed_patch["status"], "running")
        self.assertEqual(claimed_patch["attempts"], 1)
        self.assertGreater(claimed_patch["lease_until"], collector_worker._now())

    def test_run_job_marks_done_at_four_of_four(self):
        collector_worker.run_job(self.job())
        done = self.patches[-1]
        self.assertEqual(done["status"], "done")
        self.assertEqual((done["progress"], done["total"]), (4, 4))
        self.assertIsNone(done["error"])

    def test_run_job_records_cancellation_without_retry(self):
        collector_worker.dry_run.run = lambda *args, **kwargs: {
            "cancelled": True,
            "counters": {"written": 0},
        }
        collector_worker.run_job(self.job())
        cancelled = self.patches[-1]
        self.assertEqual(cancelled["status"], "cancelled")
        self.assertIn("0 written", cancelled["error"])

    def test_run_job_requeues_then_errors_at_max_attempts(self):
        def boom(*_args, **_kwargs):
            raise RuntimeError("HTTP Error 429: Too Many Requests")

        collector_worker.dry_run.run = boom
        collector_worker.run_job(self.job(attempts=1))
        self.assertEqual(self.patches[-1]["status"], "queued")

        collector_worker.run_job(self.job(attempts=collector_worker.MAX_ATTEMPTS))
        self.assertEqual(self.patches[-1]["status"], "error")
        self.assertIn("429", self.patches[-1]["error"])

    def test_run_job_cancels_before_fetch_when_requested(self):
        ran = []
        collector_worker.job_cancel_check = lambda _job_id: lambda: True
        collector_worker.dry_run.run = lambda *args, **kwargs: ran.append(1) or {}
        collector_worker.run_job(self.job())
        self.assertEqual(ran, [])
        self.assertEqual(self.patches[-1]["status"], "cancelled")


class DryRunCancellationTests(unittest.TestCase):
    def setUp(self):
        self.fetched = []
        self.orig_adapters = dry_run.ADAPTERS
        self.orig_connector = dry_run.get_connector
        dry_run.ADAPTERS = {"test_search": types.SimpleNamespace(fetch=self.fetch)}
        dry_run.get_connector = lambda _connector_id: TEST_CONNECTOR

    def tearDown(self):
        dry_run.ADAPTERS = self.orig_adapters
        dry_run.get_connector = self.orig_connector

    def fetch(self, keyword, _limit, _connector):
        self.fetched.append(keyword)
        return [raw()]

    def run_dry(self, cancel_check, directory, **kwargs):
        with contextlib.redirect_stdout(io.StringIO()):
            return dry_run.run(
                "test_search",
                "Thailand",
                5,
                pathlib.Path(directory),
                0,
                cancel_check=cancel_check,
                **kwargs,
            )

    def test_cancel_before_fetch_skips_provider_and_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            summary = self.run_dry(lambda: True, tmp)
            files = list(pathlib.Path(tmp).iterdir())

        self.assertTrue(summary["cancelled"])
        self.assertEqual(self.fetched, [])
        self.assertEqual(summary["counters"]["fetched"], 0)
        self.assertEqual(files, [])

    def test_cancel_after_gate_keeps_counters_and_report(self):
        checks = iter([False, True])

        with tempfile.TemporaryDirectory() as tmp:
            summary = self.run_dry(lambda: next(checks), tmp)
            files = list(pathlib.Path(tmp).iterdir())
            report_lines = len(files[0].read_text(encoding="utf-8").splitlines()) if files else 0

        self.assertTrue(summary["cancelled"])
        self.assertEqual(self.fetched, ["Thailand"])
        self.assertEqual(summary["counters"]["accepted"], 1)
        self.assertEqual(len(files), 1)
        self.assertEqual(report_lines, 1)

    def test_no_cancel_returns_normal_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            summary = self.run_dry(lambda: False, tmp)

        self.assertFalse(summary["cancelled"])
        self.assertEqual(summary["counters"]["accepted"], 1)

    def test_progress_reports_fetch_gate_and_done(self):
        steps = []

        with tempfile.TemporaryDirectory() as tmp:
            summary = self.run_dry(lambda: False, tmp, progress=steps.append)

        self.assertFalse(summary["cancelled"])
        self.assertEqual(steps, [0, 1, 2, 4])

    def test_legacy_console_code_page_does_not_abort_output(self):
        # Windows consoles/logs default to cp1252; a Thai keyword must still print.
        raw = io.BytesIO()
        stream = io.TextIOWrapper(raw, encoding="cp1252")

        with tempfile.TemporaryDirectory() as tmp:
            with contextlib.redirect_stdout(stream):
                summary = dry_run.run("test_search", "ค้นหา", 5, pathlib.Path(tmp), 1)
            stream.flush()

        self.assertEqual(summary["keyword"], "ค้นหา")
        self.assertIn("ค้นหา", raw.getvalue().decode("utf-8"))


if __name__ == "__main__":
    unittest.main()
