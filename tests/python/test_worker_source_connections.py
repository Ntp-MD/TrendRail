"""Worker connection status reporting: fixtures only, no Supabase or browser calls."""

from __future__ import annotations

import pathlib
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from collectors import worker

SAFE_KEYS = {
    "workspace_id",
    "source_id",
    "status",
    "setup_kind",
    "connected_at",
    "updated_at",
}


class ReportSourceConnectionsTests(unittest.TestCase):
    def report(self, present_folders):
        calls = []
        checked = []

        def fake_request(method, path, payload=None, prefer="", **_kwargs):
            calls.append((method, path, payload, prefer))
            return None

        def fake_exists(self):
            checked.append(str(self).replace("\\", "/"))
            return self.name in present_folders

        with (
            patch.object(worker.db, "_request", fake_request),
            patch.object(worker.db, "workspace_id", lambda: "ws-1"),
            patch.object(pathlib.Path, "exists", fake_exists),
        ):
            worker.report_source_connections()
        return calls, checked

    @staticmethod
    def rows(calls):
        return [row for call in calls for row in call[2]]

    def row_for(self, calls, source_id):
        return next(row for row in self.rows(calls) if row["source_id"] == source_id)

    def test_maps_sources_to_session_folders(self):
        _, checked = self.report({"tiktok"})

        self.assertTrue(any(path.endswith("sessions/tiktok") for path in checked))
        self.assertTrue(any(path.endswith("sessions/facebook") for path in checked))

    def test_present_session_is_connected_absent_needs_setup(self):
        calls, _ = self.report({"tiktok"})

        tiktok = self.row_for(calls, "tiktok")
        fbads = self.row_for(calls, "fbads")
        self.assertEqual(tiktok["status"], "connected")
        self.assertIsNotNone(tiktok["connected_at"])
        self.assertEqual(fbads["status"], "needs_setup")
        self.assertIsNone(fbads["connected_at"])

    def test_payload_has_only_safe_keys(self):
        calls, _ = self.report({"tiktok", "facebook"})

        rows = self.rows(calls)
        self.assertTrue(rows)
        for row in rows:
            self.assertEqual(set(row), SAFE_KEYS)
            self.assertEqual(row["workspace_id"], "ws-1")
            self.assertEqual(row["setup_kind"], "session")
        self.assertNotIn("cookie", str(calls).lower())
        self.assertNotIn("api_key", str(calls).lower())

    def test_upserts_on_workspace_source_conflict_target(self):
        calls, _ = self.report(set())

        method, path, _rows, prefer = calls[-1]
        self.assertEqual(method, "POST")
        # The PK is a generated id, so merge must target the real unique key.
        self.assertEqual(path, "source_connections?on_conflict=workspace_id%2Csource_id")
        self.assertIn("resolution=merge-duplicates", prefer)


if __name__ == "__main__":
    unittest.main()
