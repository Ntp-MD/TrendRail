"""Core tests for server.py — stdlib unittest, no network."""

import pathlib
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

import runtime
import server
import services.items as items_service
from api import server as api_server


class CoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        # Unit tests must never touch Supabase — force the local file adapter.
        self._db_configured = server.db.configured
        self._db_save = server.db.save
        server.db.configured = lambda: False
        server.db.save = lambda *args, **kwargs: False
        self.orig = {
            k: getattr(runtime, k)
            for k in (
                "ITEMS_FILE",
                "INDEX_FILE",
                "ANALYSIS_FILE",
                "ASSETS",
                "ARCHIVE_FILE",
                "TRASH_FILE",
                "SOURCE_LOG_FILE",
                "PROFILES_FILE",
            )
        }
        runtime.ITEMS_FILE = self.tmp / "items.json"
        runtime.INDEX_FILE = self.tmp / "index.json"
        runtime.ANALYSIS_FILE = self.tmp / "analysis.json"
        runtime.ARCHIVE_FILE = self.tmp / "archive.json"
        runtime.TRASH_FILE = self.tmp / "trash.json"
        runtime.SOURCE_LOG_FILE = self.tmp / "sources.json"
        runtime.PROFILES_FILE = self.tmp / "profiles.json"
        runtime.ASSETS = self.tmp / "assets"
        runtime.ASSETS.mkdir()

    def tearDown(self):
        for key, value in self.orig.items():
            setattr(runtime, key, value)
        server.db.configured = self._db_configured
        server.db.save = self._db_save
        shutil.rmtree(self.tmp, ignore_errors=True)

    def item(self, url, title, source="gnews", keyword="kw"):
        return {
            "url": url,
            "title": title,
            "body": "",
            "source": source,
            "keyword": keyword,
            "author": "",
            "score": 0,
            "created": "",
            "published": "",
            "created_at": server.now_iso(),
            "asset": None,
        }

    def test_drive_by_guard_accepts_json_and_rejects_simple_types(self):
        class FakeHandler:
            def __init__(self, content_type):
                self.headers = {"Content-Type": content_type} if content_type else {}

        statuses = []
        original = api_server._send_json
        api_server._send_json = lambda handler, payload, status=200: statuses.append(status)
        try:
            self.assertTrue(api_server._blocks_drive_by(FakeHandler(None)))
            self.assertTrue(api_server._blocks_drive_by(FakeHandler("text/plain")))
            self.assertFalse(api_server._blocks_drive_by(FakeHandler("application/json")))
        finally:
            api_server._send_json = original
        self.assertEqual(statuses, [415, 415])

    def test_legacy_mutation_callers_send_json_content_type(self):
        # Regression: headerless legacy Cancel/Empty Trash were rejected with 415, and Cancel
        # hid the progress modal without checking the response.
        html = (
            pathlib.Path(api_server.__file__).resolve().parents[2] / "legacy/live/index.html"
        ).read_text(encoding="utf-8")
        self.assertRegex(
            html,
            r'fetch\("/api/cancel", \{\s*method: "POST",\s*headers: \{ "Content-Type": "application/json" \}',
        )
        self.assertRegex(
            html,
            r'fetch\("/api/trash", \{\s*method: "DELETE",\s*headers: \{ "Content-Type": "application/json" \}',
        )

    def test_gdelt_source_survives_legacy_row_normalization(self):
        # Regression: GDELT was absent from the normalization allowlist, so legacy persistence
        # rewrote the source to manual and corrupted attribution.
        row = server.db._item_row(
            {"url": "https://example.com/gdelt", "keyword": "kw", "source": "gdelt"}, "active"
        )
        self.assertIsNotNone(row)
        self.assertEqual(row["source"], "gdelt")
        unknown = server.db._item_row(
            {"url": "https://example.com/unknown", "keyword": "kw", "source": "hackernews"},
            "active",
        )
        self.assertEqual(unknown["source"], "manual")

    def test_canonical_url_variants(self):
        want = "https://www.youtube.com/watch?v=abc123"
        for url in (
            "https://youtu.be/abc123?t=30",
            "https://m.youtube.com/watch?v=abc123&utm_source=x",
            "https://www.youtube.com/shorts/abc123",
        ):
            self.assertEqual(server.canonical_url(url), want)
        self.assertEqual(
            server.canonical_url("https://www.facebook.com/ads/library/?active=1&id=99&fbclid=x"),
            "https://www.facebook.com/ads/library/?id=99",
        )
        self.assertEqual(
            server.canonical_url("https://www.tiktok.com/@u/video/7123?is_from_webapp=1"),
            "https://www.tiktok.com/video/7123",
        )

    def test_dedup_layers(self):
        added, skipped, _ = server.merge_items(
            [
                self.item("https://example.com/a?utm_source=x", "ข่าวเดียวกัน"),
                self.item("https://example.com/a", "ข่าวเดียวกัน"),
            ],
            "kw",
            0,
            fetch_thumbs=False,
        )
        self.assertEqual((added, skipped), (1, 1))

        added, skipped, _ = server.merge_items(
            [
                self.item(
                    "https://example.com/t1",
                    "โปรโมชั่นสินค้าใหม่ลดราคาพิเศษสำหรับลูกค้าทุกท่านวันนี้และพรุ่งนี้เท่านั้น",
                    "tiktok",
                ),
                self.item(
                    "https://example.com/t2",
                    "โปรโมชั่นสินค้าใหม่ลดราคาพิเศษสำหรับลูกค้าทุกท่านวันนี้และพรุ่งนี้เท่านั้นครับ",
                    "tiktok",
                ),
            ],
            "kw",
            0,
            fetch_thumbs=False,
        )
        self.assertEqual((added, skipped), (1, 1))

    def test_same_url_other_keyword_allowed(self):
        url = "https://example.com/same"
        server.merge_items(
            [self.item(url, "เรื่องเดียวกัน", keyword="one")], "one", 0, fetch_thumbs=False
        )
        added, skipped, _ = server.merge_items(
            [self.item(url, "เรื่องเดียวกัน", keyword="two")], "two", 0, fetch_thumbs=False
        )
        self.assertEqual((added, skipped), (1, 0))

    def test_import_roundtrip(self):
        server.merge_items(
            [self.item("https://example.com/i1", "นำเข้า")], "kw", 0, fetch_thumbs=False
        )
        payload = server.export_payload()
        self.assertEqual(payload["format"], server.EXPORT_FORMAT)
        self.assertEqual(payload["count"], 1)

        before = len(server.load_json(runtime.ITEMS_FILE, []))
        result, err = server.import_payload(payload)
        self.assertIsNone(err)
        self.assertEqual(result["added"], 0)
        self.assertEqual(result["duplicates"], 1)
        self.assertEqual(len(server.load_json(runtime.ITEMS_FILE, [])), before)

    def test_import_rejects_bad_format(self):
        result, err = server.import_payload({"items": []})
        self.assertEqual(result, {})
        self.assertTrue(err)

    def test_clear_keyword(self):
        server.merge_items([self.item("https://example.com/c1", "ลบ")], "kw", 0, fetch_thumbs=False)
        server.merge_items(
            [self.item("https://example.com/c2", "เก็บ", keyword="keep")],
            "keep",
            0,
            fetch_thumbs=False,
        )
        out = server.clear_keyword("kw")
        self.assertEqual(out["removed"], 1)
        left = server.load_json(runtime.ITEMS_FILE, [])
        self.assertEqual([i["keyword"] for i in left], ["keep"])

    def test_prune_old_dated_items(self):
        old = self.item("https://example.com/old", "เก่า")
        old["published"] = "2025-01-01T00:00:00+00:00"
        new = self.item("https://example.com/new", "ใหม่")
        new["published"] = server.now_iso()
        server.merge_items([old], "kw", 0, fetch_thumbs=False)
        server.merge_items([new], "kw", 0, fetch_thumbs=False)
        out = server.prune_old(90)
        self.assertEqual(out["removed"], 1)
        left = server.load_json(runtime.ITEMS_FILE, [])
        self.assertEqual([i["url"] for i in left], ["https://example.com/new"])

    def test_item_crud(self):
        payload = self.item("https://example.com/crud", "ชื่อเดิม")
        result, err = server.create_item(payload)
        self.assertIsNone(err)
        self.assertEqual(result["added"], 1)

        result, err = server.update_item(
            "kw", "https://example.com/crud", {"title": "ชื่อใหม่", "score": 42}
        )
        self.assertIsNone(err)
        self.assertEqual(result["item"]["title"], "ชื่อใหม่")
        self.assertEqual(result["item"]["score"], 42)

        result, err = server.delete_item("kw", "https://example.com/crud")
        self.assertIsNone(err)
        self.assertEqual(server.load_json(runtime.ITEMS_FILE, []), [])

    def test_archive_restore_and_bulk(self):
        server.merge_items(
            [
                self.item("https://example.com/ar1", "เก็บก่อน"),
                self.item("https://example.com/ar2", "ย้าย keyword"),
            ],
            "kw",
            0,
            fetch_thumbs=False,
        )
        keys = [{"keyword": "kw", "url": "https://example.com/ar1"}]
        out = server.archive_items(keys)
        self.assertEqual(out["archived"], 1)
        self.assertEqual(len(server.load_archive()), 1)
        self.assertEqual(len(server.load_json(runtime.ITEMS_FILE, [])), 1)

        out = server.restore_archived(keys)
        self.assertEqual(out["restored"], 1)
        self.assertEqual(len(server.load_json(runtime.ITEMS_FILE, [])), 2)
        self.assertEqual(len(server.load_archive()), 0)

        out, err = server.bulk_items(
            "move", [{"keyword": "kw", "url": "https://example.com/ar2"}], "moved"
        )
        self.assertIsNone(err)
        self.assertEqual(out["changed"], 1)
        keywords = [i["keyword"] for i in server.load_json(runtime.ITEMS_FILE, [])]
        self.assertIn("moved", keywords)

    def test_export_import_archive(self):
        server.merge_items(
            [self.item("https://example.com/ex1", "ส่งออก")], "kw", 0, fetch_thumbs=False
        )
        server.archive_items([{"keyword": "kw", "url": "https://example.com/ex1"}])
        payload = server.export_payload()
        self.assertEqual(len(payload["archive"]), 1)
        result, err = server.import_payload(payload)
        self.assertIsNone(err)
        self.assertEqual(result["archived_added"], 0)

    def test_clear_all_keeps_profiles(self):
        server.merge_items(
            [self.item("https://example.com/all", "ทั้งหมด")], "kw", 0, fetch_thumbs=False
        )
        result = server.clear_all_data()
        self.assertEqual(result["removed"], 1)
        self.assertEqual(server.load_json(runtime.ITEMS_FILE, []), [])
        self.assertEqual(server.load_json(runtime.INDEX_FILE, {}), {})
        self.assertEqual(server.load_json(runtime.ANALYSIS_FILE, {}), {})

    def test_trash_delete_restore(self):
        server.merge_items(
            [
                self.item("https://example.com/t1", "ลบชั่วคราว"),
                self.item("https://example.com/t2", "อยู่ต่อ"),
            ],
            "kw",
            0,
            fetch_thumbs=False,
        )
        out, err = server.bulk_items("delete", [{"keyword": "kw", "url": "https://example.com/t1"}])
        self.assertIsNone(err)
        self.assertEqual(out["trashed"], 1)
        self.assertEqual(len(server.load_json(runtime.ITEMS_FILE, [])), 1)
        self.assertEqual(len(server.load_trash()), 1)
        self.assertEqual(server.load_trash()[0]["url"], "https://example.com/t1")
        r = server.restore_trash([{"keyword": "kw", "url": "https://example.com/t1"}])
        self.assertEqual(r["restored"], 1)
        self.assertEqual(len(server.load_json(runtime.ITEMS_FILE, [])), 2)
        self.assertEqual(len(server.load_trash()), 0)

    def test_trash_restore_conflict_skipped(self):
        server.merge_items(
            [self.item("https://example.com/dup", "ซ้ำ")], "kw", 0, fetch_thumbs=False
        )
        server.bulk_items("delete", [{"keyword": "kw", "url": "https://example.com/dup"}])
        server.merge_items(
            [self.item("https://example.com/dup", "ซ้ำใหม่")], "kw", 0, fetch_thumbs=False
        )
        r = server.restore_trash([{"keyword": "kw", "url": "https://example.com/dup"}])
        self.assertEqual(r["restored"], 0)
        self.assertEqual(r["skipped"], 1)
        self.assertEqual(len(server.load_trash()), 0)

    def test_trash_purge_expired(self):
        server.merge_items(
            [self.item("https://example.com/old", "เก่า")], "kw", 0, fetch_thumbs=False
        )
        server.bulk_items("delete", [{"keyword": "kw", "url": "https://example.com/old"}])
        trash = server.load_trash()
        trash[0]["deleted_at"] = (
            server.datetime.now(server.timezone.utc)
            - server.timedelta(days=server.TRASH_RETENTION_DAYS + 1)
        ).isoformat()
        server.atomic_write(runtime.TRASH_FILE, trash)
        self.assertEqual(server.purge_trash(), 1)
        self.assertEqual(len(server.load_trash()), 0)

    def test_export_import_trash(self):
        server.merge_items(
            [self.item("https://example.com/ex2", "ส่งออก")], "kw", 0, fetch_thumbs=False
        )
        server.bulk_items("delete", [{"keyword": "kw", "url": "https://example.com/ex2"}])
        payload = server.export_payload()
        self.assertEqual(len(payload["trash"]), 1)
        result, err = server.import_payload(payload)
        self.assertIsNone(err)
        self.assertEqual(result["trash_added"], 0)

    def test_keyword_list(self):
        server.merge_items(
            [
                self.item("https://example.com/k1", "หนึ่ง", keyword="alpha"),
                self.item("https://example.com/k2", "สอง", keyword="beta"),
            ],
            "alpha",
            0,
            fetch_thumbs=False,
        )
        server.merge_items(
            [self.item("https://example.com/k3", "สาม", keyword="alpha")],
            "alpha",
            0,
            fetch_thumbs=False,
        )
        kws = {k["keyword"]: k for k in server.keyword_list()["keywords"]}
        self.assertEqual(kws["alpha"]["count"], 2)
        self.assertEqual(kws["beta"]["count"], 1)

    def test_refresh_stats_selected_filter(self):
        server.merge_items(
            [
                self.item("https://example.com/r1", "หนึ่ง", source="youtube", keyword="kw"),
                self.item("https://example.com/r2", "สอง", source="youtube", keyword="kw"),
            ],
            "kw",
            0,
            fetch_thumbs=False,
        )
        out = server.refresh_stats(
            "kw",
            ["youtube"],
            items=[{"keyword": "kw", "url": "https://example.com/nope"}],
        )
        self.assertEqual(out["total"], 0)

    def test_refresh_stats_all_without_keyword(self):
        server.merge_items(
            [
                self.item(
                    "https://www.youtube.com/watch?v=r3", "all", source="youtube", keyword="kw2"
                )
            ],
            "kw2",
            0,
            fetch_thumbs=False,
        )
        original = items_service.youtube_video_stats
        items_service.youtube_video_stats = lambda _vid: (321, None, None)
        try:
            out = server.refresh_stats("", ["youtube"])
        finally:
            items_service.youtube_video_stats = original
        self.assertEqual(out["updated"], 1)
        self.assertEqual(out["total"], 1)


if __name__ == "__main__":
    unittest.main()
