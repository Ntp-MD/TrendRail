"""Phase 4: storage-free local collection for tiktok, fbads, and ttads."""

import subprocess
import sys
import unittest
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.collectors import (  # noqa: E402
    CollectionInput,
    collect_fbads_local,
    collect_tiktok_local,
    collect_ttads_local,
)


@dataclass
class FakeResponse:
    url: str
    payload: object

    def json(self):
        return self.payload


class FakeMouse:
    def __init__(self):
        self.wheels = []

    def wheel(self, x, y):
        self.wheels.append((x, y))


class FakeKeyboard:
    def __init__(self):
        self.pressed = []

    def press(self, key):
        self.pressed.append(key)


class FakePage:
    def __init__(
        self,
        payloads=(),
        login_wall=False,
        challenge=False,
        rows=None,
        evaluate_error=False,
    ):
        self.payloads = list(payloads)
        self.handlers = []
        self.closed = False
        self._login_wall = login_wall
        self._challenge = challenge
        self._rows = list(rows or [])
        self._evaluate_error = evaluate_error
        self.visited = None
        self.mouse = FakeMouse()
        self.keyboard = FakeKeyboard()
        self.progress = []

    def on(self, event, handler):
        if event == "response":
            self.handlers.append(handler)

    def goto(self, url, **kwargs):
        self.visited = url
        for payload in self.payloads:
            for handler in self.handlers:
                handler(
                    FakeResponse("https://www.tiktok.com/api/search/general/full/?x=1", payload)
                )

    def wait_for_timeout(self, ms):
        self.progress.append(("wait", ms))

    def login_wall(self):
        return self._login_wall

    def challenge(self):
        return self._challenge

    def evaluate(self, script, *args):
        _ = args
        if self._evaluate_error:
            raise RuntimeError("page markup changed")
        return list(self._rows)

    def close(self):
        self.closed = True


def fixture_payload():
    return {
        "data": {
            "items": [
                {
                    "id": "vid-1",
                    "desc": "Fixture result",
                    "author": {"uniqueId": "fixture_user"},
                    "createTime": 1763587200,
                    "stats": {"playCount": 1234},
                }
            ]
        }
    }


def page_factory(page_cls=FakePage, *args, **kwargs):
    pages = []

    def factory():
        page = page_cls(*args, **kwargs)
        pages.append(page)
        return page

    return factory, pages


class TiktokCollectorTests(unittest.TestCase):
    def test_tiktok_fixture_maps_items_without_storage(self):
        factory, pages = page_factory(FakePage, payloads=[fixture_payload()])
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=100), factory
        )
        self.assertEqual(result.status, "done")
        self.assertEqual(len(result.items), 1)
        self.assertEqual(result.items[0]["url"], "https://www.tiktok.com/@fixture_user/video/vid-1")
        self.assertTrue(pages[0].closed)

    def test_cancellation_is_structured_and_stops_before_collection(self):
        factory, _pages = page_factory(FakePage, payloads=[fixture_payload()])
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=100),
            factory,
            cancel_check=lambda: True,
        )
        self.assertEqual(result.status, "cancelled")
        self.assertEqual(result.items, [])

    def test_login_wall_is_actionable_not_an_empty_success(self):
        factory, _pages = page_factory(FakePage, payloads=[fixture_payload()], login_wall=True)
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=100), factory
        )
        self.assertEqual(result.status, "login_required")
        self.assertEqual(result.items, [])

    def test_max_records_comes_from_the_protocol(self):
        factory, _pages = page_factory(FakePage, payloads=[fixture_payload()] * 5)
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=2), factory
        )
        self.assertEqual(len(result.items), 2)

    def test_page_failure_is_structured_not_raised(self):
        factory, _pages = page_factory(FakePage, payloads=[fixture_payload()])

        def failing_factory():
            raise RuntimeError("browser failed")

        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI"), failing_factory
        )
        _ = factory
        self.assertEqual(result.status, "crashed")
        self.assertTrue(result.errors)


FBADS_ROWS = [
    {
        "id": "123456789",
        "adv": "Fixture Advertiser",
        "copy": "Fixture ad copy",
        "started": "1 Jan 2026",
    }
]

FBADS_URL_ITEM = "https://www.facebook.com/ads/library/?id=123456789"


class FbadsCollectorTests(unittest.TestCase):
    def test_fbads_fixture_maps_legacy_fields(self):
        factory, pages = page_factory(FakePage, rows=FBADS_ROWS)
        stages = []
        result = collect_fbads_local(
            CollectionInput(source="fbads", keyword="shoes", max_records=100),
            factory,
            on_progress=stages.append,
        )
        self.assertEqual(result.status, "done")
        self.assertEqual(len(result.items), 1)
        item = result.items[0]
        self.assertEqual(item["url"], FBADS_URL_ITEM)
        self.assertEqual(item["title"], "Fixture Advertiser: Fixture ad copy")
        self.assertEqual(item["body"], "Fixture ad copy")
        self.assertEqual(item["source"], "fbads")
        self.assertEqual(item["keyword"], "shoes")
        self.assertEqual(item["author"], "Fixture Advertiser")
        self.assertEqual(item["metric"], "none")
        self.assertEqual(item["published"], "2026-01-01T00:00:00+00:00")
        self.assertIn("loading ad library", stages)
        self.assertIn("reading ad cards", stages)
        self.assertTrue(pages[0].closed)
        self.assertEqual(len(pages[0].mouse.wheels), 3)

    def test_fbads_login_wall_is_login_required(self):
        factory, _pages = page_factory(FakePage, login_wall=True)
        result = collect_fbads_local(CollectionInput(source="fbads", keyword="shoes"), factory)
        self.assertEqual(result.status, "login_required")
        self.assertEqual(result.items, [])

    def test_fbads_challenge_is_challenge(self):
        factory, _pages = page_factory(FakePage, challenge=True)
        result = collect_fbads_local(CollectionInput(source="fbads", keyword="shoes"), factory)
        self.assertEqual(result.status, "challenge")

    def test_fbads_provider_failure_is_structured(self):
        factory, _pages = page_factory(FakePage, evaluate_error=True)
        result = collect_fbads_local(CollectionInput(source="fbads", keyword="shoes"), factory)
        self.assertEqual(result.status, "crashed")
        self.assertTrue(result.errors)

    def test_fbads_zero_rows_reports_an_error_not_an_empty_success(self):
        factory, _pages = page_factory(FakePage, rows=[])
        result = collect_fbads_local(CollectionInput(source="fbads", keyword="shoes"), factory)
        self.assertEqual(result.status, "done")
        self.assertEqual(result.items, [])
        self.assertTrue(result.errors)

    def test_fbads_respects_max_records(self):
        rows = [dict(FBADS_ROWS[0], id=str(1000 + index)) for index in range(5)]
        factory, _pages = page_factory(FakePage, rows=rows)
        result = collect_fbads_local(
            CollectionInput(source="fbads", keyword="shoes", max_records=2), factory
        )
        self.assertEqual(len(result.items), 2)


TTADS_ROWS = [
    {
        "url": "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en/detail?x=1",
        "text": "Fixture top ad 1,234 Likes Sale now",
    },
    {
        "url": "https://evil.example/not-a-tiktok-ad",
        "text": "Wrong-source row 5 Likes",
    },
]


class TtadsCollectorTests(unittest.TestCase):
    def test_ttads_fixture_maps_legacy_fields_and_rejects_wrong_source_urls(self):
        factory, pages = page_factory(FakePage, rows=TTADS_ROWS)
        result = collect_ttads_local(
            CollectionInput(source="ttads", keyword="AI", max_records=100, max_age_days=7),
            factory,
        )
        self.assertEqual(result.status, "done")
        self.assertEqual(len(result.items), 1)
        item = result.items[0]
        self.assertTrue(item["url"].startswith("https://ads.tiktok.com/"))
        self.assertEqual(item["source"], "ttads")
        # Legacy parity: the likes regex stops at the thousands separator in "1,234 Likes".
        self.assertEqual(item["score"], 234)
        self.assertEqual(item["metric"], "likes")
        self.assertNotIn("evil.example", str(result.items))
        self.assertTrue(any("unsupported item urls" in error for error in result.errors))
        self.assertTrue(pages[0].closed)
        self.assertEqual(pages[0].keyboard.pressed, ["Escape"])

    def test_ttads_period_follows_the_freshness_window(self):
        factory, pages = page_factory(FakePage, rows=[])
        collect_ttads_local(CollectionInput(source="ttads", keyword="AI", max_age_days=7), factory)
        self.assertIn("period=7", pages[0].visited)

    def test_ttads_login_wall_and_challenge(self):
        factory, _pages = page_factory(FakePage, login_wall=True)
        self.assertEqual(
            collect_ttads_local(CollectionInput(source="ttads", keyword="AI"), factory).status,
            "login_required",
        )
        factory, _pages = page_factory(FakePage, challenge=True)
        self.assertEqual(
            collect_ttads_local(CollectionInput(source="ttads", keyword="AI"), factory).status,
            "challenge",
        )

    def test_ttads_provider_failure_is_structured(self):
        factory, _pages = page_factory(FakePage, evaluate_error=True)
        result = collect_ttads_local(CollectionInput(source="ttads", keyword="AI"), factory)
        self.assertEqual(result.status, "crashed")


class CollectorBoundaryTests(unittest.TestCase):
    def test_importing_the_collector_does_not_load_server_modules(self):
        probe = (
            "import sys; "
            f"sys.path.insert(0, r'{ROOT}'); "
            "import backend.device_agent.collectors as c; "
            "forbidden = {'db', 'backend.db', 'runtime', 'services.sources', 'api.server'}; "
            "assert forbidden.isdisjoint(sys.modules), forbidden & set(sys.modules); "
            "print('clean')"
        )
        result = subprocess.run([sys.executable, "-c", probe], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("clean", result.stdout)

    def test_a_collector_cannot_run_another_source(self):
        for collector in (collect_fbads_local, collect_ttads_local, collect_tiktok_local):
            other = "fbads" if collector is not collect_fbads_local else "tiktok"
            with self.assertRaises(ValueError):
                collector(CollectionInput(source=other, keyword="AI"), lambda: FakePage())


if __name__ == "__main__":
    unittest.main()
