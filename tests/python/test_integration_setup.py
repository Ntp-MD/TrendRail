"""Worker consumes integration setup requests: fixtures only, no Supabase or browser calls."""

from __future__ import annotations

import pathlib
import re
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from collectors import worker

USER = "user+1@example.com"


class FakeProcess:
    """Minimal Popen stand-in: poll() returns None until the test ends the process."""

    def __init__(self, pid: int):
        self.pid = pid
        self.returncode = None
        self.terminated = False

    def poll(self):
        return self.returncode

    def terminate(self):
        self.terminated = True
        self.returncode = -15


class SetupRequestTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.sessions_root = pathlib.Path(tmp.name) / "sessions"
        self.rows: list[dict] = []
        self.patches: list[tuple[str, dict]] = []
        self.spawns: list[list[str]] = []
        self.get_paths: list[str] = []
        self.active: dict[str, FakeProcess] = {}
        self._pid = 4000

    def _request(self, method, path, payload=None, prefer="", **_kwargs):
        if method == "GET" and path.startswith("integration_setup_requests?"):
            self.get_paths.append(path)
            return [dict(row) for row in self.rows]
        if method == "PATCH" and path.startswith("integration_setup_requests?"):
            match = re.search(r"id=eq\.([^&]+)", path)
            assert match, path
            request_id = match.group(1)
            self.patches.append((request_id, dict(payload or {})))
            for row in self.rows:
                if str(row.get("id")) == request_id:
                    row.update(payload or {})
            return None
        return None

    def _popen(self, args, **_kwargs):
        self.spawns.append(list(args))
        self._pid += 1
        return FakeProcess(self._pid)

    def run_setup(self):
        with (
            patch.object(worker.db, "user_id", lambda: USER),
            patch.object(worker.db, "_request", self._request),
            patch("subprocess.Popen", side_effect=self._popen),
            patch.object(worker, "SESSIONS_ROOT", self.sessions_root),
        ):
            worker.process_setup_requests(self.active)
        return self

    @staticmethod
    def _pending(source_id="tiktok", request_id="req-1", updated_at=None):
        return {
            "id": request_id,
            "source_id": source_id,
            "status": "pending",
            "action": "open_browser",
            "updated_at": updated_at or datetime.now(timezone.utc).isoformat(),
        }

    def row(self, request_id="req-1"):
        return next(r for r in self.rows if r["id"] == request_id)

    def save_session(self, platform="tiktok"):
        """Simulate the login script's completion sentinel after a clean close."""
        session_dir = self.sessions_root / platform
        session_dir.mkdir(parents=True, exist_ok=True)
        (session_dir / worker.LOGIN_SENTINEL).write_text("ok\n", encoding="utf-8")

    def test_pending_request_spawns_tiktok_login_and_stays_running(self):
        self.rows = [self._pending("tiktok")]
        self.run_setup()

        self.assertEqual(len(self.spawns), 1)
        args = self.spawns[0]
        self.assertEqual(len(args), 4)
        self.assertEqual(args[0], sys.executable)
        self.assertEqual(pathlib.Path(args[1]).name, "playwright_login.py")
        self.assertEqual(args[2], "tiktok")
        self.assertEqual(args[3], worker.LOGIN_WORKER_FLAG)
        self.assertIn("req-1", self.active)
        row = self.row()
        self.assertEqual(row["status"], "running")
        self.assertEqual(row["worker_pid"], self.active["req-1"].pid)
        self.assertIsNone(row.get("result_message"))

    def test_fbads_spawns_facebook_login(self):
        self.rows = [self._pending("fbads")]
        self.run_setup()

        self.assertEqual(len(self.spawns), 1)
        self.assertEqual(self.spawns[0][2], "facebook")
        self.assertEqual(self.row()["status"], "running")

    def test_second_request_processes_while_first_still_running(self):
        self.rows = [self._pending("tiktok", "req-1")]
        self.run_setup()
        first_process = self.active["req-1"]
        self.assertIsNone(first_process.poll())  # still alive

        self.rows.append(self._pending("fbads", "req-2"))
        self.run_setup()

        self.assertEqual(len(self.spawns), 2)
        self.assertEqual(self.spawns[1][2], "facebook")
        self.assertIs(self.active["req-1"], first_process)
        self.assertIn("req-2", self.active)
        self.assertEqual(self.row("req-1")["status"], "running")
        self.assertEqual(self.row("req-2")["status"], "running")

    def test_exited_process_with_session_becomes_done(self):
        self.rows = [self._pending("tiktok")]
        self.run_setup()
        self.save_session("tiktok")

        self.active["req-1"].returncode = 0
        self.run_setup()

        self.assertNotIn("req-1", self.active)
        row = self.row()
        self.assertEqual(row["status"], "done")
        self.assertTrue(row["result_message"])
        self.assertLessEqual(len(row["result_message"]), 120)
        self.assertIn("tiktok", row["result_message"].lower())
        self.assertNotIn("cookie", row["result_message"].lower())

    def test_exited_process_without_session_becomes_failed(self):
        self.rows = [self._pending("fbads")]
        self.run_setup()

        self.active["req-1"].returncode = 1
        self.run_setup()

        self.assertNotIn("req-1", self.active)
        self.assertEqual(self.row()["status"], "failed")
        self.assertTrue(self.row()["result_message"])

    def test_reads_only_open_browser_pending_and_running_requests(self):
        self.rows = []
        self.run_setup()

        self.assertEqual(len(self.get_paths), 1)
        path = self.get_paths[0]
        self.assertIn("action=eq.open_browser", path)
        self.assertIn("status=in.(pending,running)", path)
        self.assertIn("select=id,source_id,status,updated_at", path)
        self.assertIn("user_id=eq.", path)

    def test_orphan_running_request_is_not_respawned(self):
        self.rows = [
            {
                "id": "req-1",
                "source_id": "tiktok",
                "status": "running",
                "action": "open_browser",
            }
        ]
        self.run_setup()

        self.assertEqual(self.spawns, [])
        self.assertEqual(self.active, {})

    def test_no_credential_or_key_is_passed_to_worker(self):
        self.rows = [self._pending("tiktok"), self._pending("fbads", "req-2")]
        self.run_setup()

        # Exact argv: interpreter, script, platform, non-interactive flag — nothing else.
        for args in self.spawns:
            self.assertEqual(len(args), 4)
            self.assertEqual(args[0], sys.executable)
            self.assertEqual(pathlib.Path(args[1]).name, "playwright_login.py")
            self.assertIn(args[2], worker.SESSION_DIRS.values())
            self.assertEqual(args[3], worker.LOGIN_WORKER_FLAG)
            self.assertEqual(
                set(args) & {"--key", "--api-key", "--secret", "--cookie", "--token"}, set()
            )
        for _request_id, payload in self.patches:
            for field in payload:
                lowered = field.lower()
                self.assertNotIn("key", lowered)
                self.assertNotIn("secret", lowered)
                self.assertNotIn("cookie", lowered)

    def test_directory_without_sentinel_is_failed(self):
        """A pre-existing session folder must not be mistaken for a successful login."""
        self.rows = [self._pending("tiktok")]
        self.run_setup()
        # Persistent context creates this directory at launch, before any login.
        (self.sessions_root / "tiktok").mkdir(parents=True, exist_ok=True)

        self.active["req-1"].returncode = 0
        self.run_setup()

        self.assertEqual(self.row()["status"], "failed")
        self.assertNotEqual(self.row()["result_message"], worker.TIMEOUT_MESSAGE)

    def test_stale_orphan_running_request_is_failed(self):
        old = (
            datetime.now(timezone.utc) - timedelta(seconds=worker.SETUP_TIMEOUT_S + 60)
        ).isoformat()
        self.rows = [
            {
                "id": "req-1",
                "source_id": "tiktok",
                "status": "running",
                "action": "open_browser",
                "updated_at": old,
            }
        ]
        self.run_setup()

        self.assertEqual(self.spawns, [])
        self.assertEqual(self.active, {})
        self.assertEqual(self.row()["status"], "failed")
        self.assertEqual(self.row()["result_message"], worker.TIMEOUT_MESSAGE)

    def test_fresh_orphan_running_request_is_not_failed_yet(self):
        self.rows = [
            {
                "id": "req-1",
                "source_id": "tiktok",
                "status": "running",
                "action": "open_browser",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        ]
        self.run_setup()
        self.assertEqual(self.patches, [])
        self.assertEqual(self.spawns, [])

    def test_active_past_timeout_is_terminated_and_failed(self):
        self.rows = [self._pending("tiktok")]
        self.run_setup()
        process = self.active["req-1"]
        self.assertIsNone(process.poll())

        old = (
            datetime.now(timezone.utc) - timedelta(seconds=worker.SETUP_TIMEOUT_S + 60)
        ).isoformat()
        self.row()["updated_at"] = old
        self.run_setup()

        self.assertTrue(process.terminated)
        self.assertNotIn("req-1", self.active)
        self.assertEqual(self.row()["status"], "failed")
        self.assertEqual(self.row()["result_message"], worker.TIMEOUT_MESSAGE)


if __name__ == "__main__":
    unittest.main()
