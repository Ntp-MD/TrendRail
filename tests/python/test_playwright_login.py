"""Completion sentinel + non-interactive login: fakes only, no real browser or stdin."""

from __future__ import annotations

import importlib.util
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from collectors import worker  # noqa: E402

_spec = importlib.util.spec_from_file_location(
    "playwright_login", ROOT / "backend" / "playwright_login.py"
)
playwright_login = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(playwright_login)


class FakePage:
    def __init__(self, closed=True, fail_goto=False):
        self._closed = closed
        self.fail_goto = fail_goto

    def goto(self, _url, timeout=None):
        if self.fail_goto:
            raise RuntimeError("navigation failed")

    def is_closed(self):
        return self._closed

    def wait_for_timeout(self, _ms):
        pass


class FakeContext:
    def __init__(self, page):
        self.page = page
        self.closed = False

    def new_page(self):
        return self.page

    def close(self):
        self.closed = True


class FakePlaywright:
    def __init__(self, context):
        self.chromium = types.SimpleNamespace(launch_persistent_context=lambda *_a, **_k: context)

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


class LoginSentinelTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.sessions = pathlib.Path(tmp.name)
        self.sentinel = self.sessions / "tiktok" / playwright_login.LOGIN_SENTINEL

    def _run(self, page, flag=True, argv=None):
        """Run main() with a fake Playwright; stdin is forbidden in worker mode."""
        context = FakeContext(page)
        fake_pkg = types.ModuleType("playwright")
        fake_api = types.ModuleType("playwright.sync_api")
        fake_api.sync_playwright = lambda: FakePlaywright(context)
        fake_pkg.sync_api = fake_api
        args = (
            argv
            if argv is not None
            else (["tiktok", playwright_login.WORKER_FLAG] if flag else ["tiktok"])
        )
        with (
            patch.dict(sys.modules, {"playwright": fake_pkg, "playwright.sync_api": fake_api}),
            patch.object(playwright_login, "PW_SESSIONS", self.sessions),
            patch("builtins.input", side_effect=AssertionError("worker mode used stdin")),
        ):
            playwright_login.main(args)
        return context

    def test_worker_and_worker_share_the_sentinel_and_flag_contract(self):
        self.assertEqual(playwright_login.LOGIN_SENTINEL, worker.LOGIN_SENTINEL)
        self.assertEqual(playwright_login.WORKER_FLAG, worker.LOGIN_WORKER_FLAG)

    def test_worker_mode_writes_sentinel_only_after_window_close(self):
        context = self._run(FakePage(closed=True))
        self.assertTrue(context.closed, "context is closed cleanly before the sentinel")
        self.assertEqual(self.sentinel.read_text(encoding="utf-8"), "ok\n")

    def test_failed_login_leaves_no_sentinel(self):
        with self.assertRaises(RuntimeError):
            self._run(FakePage(fail_goto=True))
        self.assertFalse(self.sentinel.exists(), "a crash must not report success")

    def test_stale_sentinel_is_removed_before_a_new_attempt(self):
        self.sentinel.parent.mkdir(parents=True, exist_ok=True)
        self.sentinel.write_text("ok\n", encoding="utf-8")
        with self.assertRaises(RuntimeError):
            self._run(FakePage(fail_goto=True))
        self.assertFalse(self.sentinel.exists(), "an old sentinel must not survive a new run")

    def test_interactive_mode_does_not_write_sentinel_on_eof(self):
        fake_pkg = types.ModuleType("playwright")
        fake_api = types.ModuleType("playwright.sync_api")
        fake_api.sync_playwright = lambda: FakePlaywright(FakeContext(FakePage(closed=True)))
        fake_pkg.sync_api = fake_api
        with (
            patch.dict(sys.modules, {"playwright": fake_pkg, "playwright.sync_api": fake_api}),
            patch.object(playwright_login, "PW_SESSIONS", self.sessions),
            patch("builtins.input", side_effect=EOFError),
            self.assertRaises(SystemExit),
        ):
            playwright_login.main(["tiktok"])
        self.assertFalse(self.sentinel.exists(), "EOF on input() must not report success")


if __name__ == "__main__":
    unittest.main()
