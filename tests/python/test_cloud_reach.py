"""HTTP contract for the on-demand web function, using a disposable local adapter."""

import hashlib
import hmac
import http.client
import json
import os
import sys
import threading
import time
import types
import unittest
from http.server import HTTPServer
from unittest.mock import patch

from apps.web.api import reach_youtube


class CloudReachTests(unittest.TestCase):
    def post(
        self,
        *,
        variant="prod",
        body=None,
        stamp=None,
        signed=True,
        failed=False,
        channel=None,
        web_items=None,
    ):
        body = json.dumps({"keyword": "เที่ยวไทย"} if body is None else body).encode()
        stamp = str(int(time.time()) if stamp is None else stamp)
        sign_channel = channel or "youtube"
        signature = hmac.new(
            b"fixture", f"{sign_channel}-search:{stamp}:".encode() + body, hashlib.sha256
        ).hexdigest()
        server = HTTPServer(("127.0.0.1", 0), reach_youtube.handler)
        self.addCleanup(server.server_close)
        headers = {"X-Reach-Time": stamp, "X-Reach-Signature": signature if signed else "bad"}
        if channel is not None:
            headers["X-Reach-Channel"] = channel
        with (
            patch.dict(
                "os.environ", {"APP_VARIANT": variant, "SUPABASE_SERVICE_ROLE_KEY": "fixture"}
            ),
            patch.object(
                reach_youtube,
                "search",
                return_value=[{"id": "1234567890A"}],
                side_effect=RuntimeError() if failed else None,
            ) as search,
            patch.object(
                reach_youtube,
                "search_web",
                return_value=web_items or [{"url": "https://example.com", "title": "Ex"}],
                side_effect=RuntimeError() if failed else None,
            ) as search_web,
        ):
            thread = threading.Thread(target=server.handle_request)
            thread.start()
            conn = http.client.HTTPConnection(*server.server_address, timeout=5)
            self.addCleanup(conn.close)
            conn.request("POST", "/api/reach_youtube", body, headers)
            response = conn.getresponse()
            payload = json.loads(response.read())
            thread.join(5)
            return response.status, payload, search.call_count + search_web.call_count

    def test_signed_request_and_upstream_failure(self):
        self.assertEqual(self.post(), (200, {"videos": [{"id": "1234567890A"}]}, 1))
        self.assertEqual(
            self.post(channel="web"),
            (200, {"items": [{"url": "https://example.com", "title": "Ex"}]}, 1),
        )
        self.assertEqual(self.post(failed=True), (502, {"error": "UPSTREAM_ERROR"}, 1))

    def test_rejected_requests_never_call_upstream(self):
        for args, status in [
            ({"variant": "mockup"}, 403),
            ({"variant": "live"}, 403),
            ({"signed": False}, 403),
            ({"channel": "tiktok"}, 400),
            ({"stamp": 1}, 400),
            ({"body": {"keyword": ""}}, 400),
            ({"body": {"keyword": "*"}}, 400),
        ]:
            with self.subTest(args=args):
                got, _, calls = self.post(**args)
                self.assertEqual((got, calls), (status, 0))

    def test_search_web_filters_invalid_urls_and_shapes_items(self):
        fake_channel = types.SimpleNamespace(
            _exa_search=lambda **_kw: [
                {"url": "ftp://bad.example/file", "title": "Skip"},
                {
                    "url": "https://example.com/a",
                    "title": "Title A",
                    "text": "Body A",
                    "author": "Auth",
                },
                {"url": "https://example.org/b", "title": "", "text": "Body B"},
            ]
        )
        fake_web_mod = types.ModuleType("agent_reach.channels.web")
        fake_web_mod.WebChannel = lambda: fake_channel
        fake_channels_mod = types.ModuleType("agent_reach.channels")
        fake_ar_mod = types.ModuleType("agent_reach")
        with patch.dict(
            sys.modules,
            {
                "agent_reach": fake_ar_mod,
                "agent_reach.channels": fake_channels_mod,
                "agent_reach.channels.web": fake_web_mod,
            },
        ):
            got = reach_youtube.search_web("เที่ยวไทย")
        self.assertEqual(len(got), 2)
        self.assertEqual(
            got[0],
            {
                "url": "https://example.com/a",
                "title": "Title A",
                "body": "Body A",
                "author": "Auth",
                "published": "",
            },
        )
        self.assertEqual(got[1]["title"], "example.org")

    def test_ensure_absolute_pythonpath_resolves_relative_vendor(self):
        fake_root = os.path.abspath(os.path.join("fake_vendor"))
        fake_ytdlp = types.ModuleType("yt_dlp")
        fake_ytdlp.__file__ = os.path.join(fake_root, "yt_dlp", "__init__.py")
        with (
            patch.dict(sys.modules, {"yt_dlp": fake_ytdlp}),
            patch.dict(os.environ, {"PYTHONPATH": "_vendor"}, clear=False),
        ):
            reach_youtube._ensure_absolute_pythonpath()
            entries = os.environ["PYTHONPATH"].split(os.pathsep)
            self.assertEqual(entries[0], fake_root)
            self.assertIn(os.path.abspath("_vendor"), entries)
            self.assertTrue(all(os.path.isabs(p) for p in entries))
