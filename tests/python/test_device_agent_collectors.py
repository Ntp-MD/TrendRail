"""Phase 4: storage-free local collection slice (TikTok first)."""

import subprocess
import sys
import unittest
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.collectors import (  # noqa: E402
    CollectionInput,
    collect_tiktok_local,
)


@dataclass
class FakeResponse:
    url: str
    payload: object

    def json(self):
        return self.payload


class FakePage:
    def __init__(self, payloads, login_wall=False):
        self.payloads = list(payloads)
        self.handlers = []
        self.closed = False
        self._login_wall = login_wall
        self.visited = None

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
        return None

    def login_wall(self):
        return self._login_wall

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


def page_factory(payloads, login_wall=False):
    pages = []

    def factory():
        page = FakePage(payloads, login_wall=login_wall)
        pages.append(page)
        return page

    return factory, pages


class LocalCollectorTests(unittest.TestCase):
    def test_tiktok_fixture_maps_items_without_storage(self):
        factory, pages = page_factory([fixture_payload()])
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=100),
            factory,
        )
        self.assertEqual(result.status, "done")
        self.assertEqual(len(result.items), 1)
        self.assertEqual(result.items[0]["url"], "https://www.tiktok.com/@fixture_user/video/vid-1")
        self.assertTrue(pages[0].closed)

    def test_cancellation_is_structured_and_stops_before_collection(self):
        factory, _pages = page_factory([fixture_payload()])
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=100),
            factory,
            cancel_check=lambda: True,
        )
        self.assertEqual(result.status, "cancelled")
        self.assertEqual(result.items, [])

    def test_login_wall_is_actionable_not_an_empty_success(self):
        factory, _pages = page_factory([fixture_payload()], login_wall=True)
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=100),
            factory,
        )
        self.assertEqual(result.status, "login_required")
        self.assertEqual(result.items, [])

    def test_max_records_comes_from_the_protocol(self):
        factory, _pages = page_factory([fixture_payload()] * 5)
        result = collect_tiktok_local(
            CollectionInput(source="tiktok", keyword="AI", max_records=2),
            factory,
        )
        self.assertEqual(len(result.items), 2)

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


if __name__ == "__main__":
    unittest.main()
