"""Worker connection status reporting: fixtures only, no Supabase or browser calls."""

from __future__ import annotations

import pathlib
import sys
import unittest
from unittest.mock import patch
from urllib.parse import quote

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from collectors import worker

USER_ID = "user+1@example.com"
MEMBERSHIPS_PATH = (
    f"workspace_members?select=workspace_id&user_id=eq.{quote(USER_ID)}&status=eq.active"
)
SAFE_KEYS = {
    "workspace_id",
    "source_id",
    "status",
    "setup_kind",
    "connected_at",
    "updated_at",
}


class ReportSourceConnectionsTests(unittest.TestCase):
    def report(self, memberships, present_folders=()):
        requests = []
        upserts = []
        checked = []

        def fake_request(method, path, payload=None, prefer="", **_kwargs):
            requests.append((method, path, payload, prefer))
            return memberships if path.startswith("workspace_members?") else None

        def fake_upsert(table, rows, on_conflict):
            upserts.append((table, rows, on_conflict))

        def fake_exists(self):
            checked.append(str(self).replace("\\", "/"))
            return self.name in present_folders

        with (
            patch.object(worker.db, "_request", fake_request),
            patch.object(worker.db, "_upsert", fake_upsert),
            patch.object(worker.db, "user_id", lambda: USER_ID),
            patch.object(pathlib.Path, "exists", fake_exists),
        ):
            worker.report_source_connections()
        return {"requests": requests, "upserts": upserts, "checked": checked}

    @staticmethod
    def rows(upserts):
        return [row for _table, rows, _conflict in upserts for row in rows]

    def test_two_memberships_produce_upserts_for_both_workspaces(self):
        result = self.report(
            [{"workspace_id": "ws-1"}, {"workspace_id": "ws-2"}],
            present_folders={"tiktok"},
        )

        upserts = result["upserts"]
        self.assertTrue(upserts, "expected a source_connections upsert")
        rows = self.rows(upserts)
        self.assertEqual(len(rows), 4)
        pairs = {(row["workspace_id"], row["source_id"]) for row in rows}
        self.assertEqual(
            pairs,
            {
                ("ws-1", "tiktok"),
                ("ws-1", "fbads"),
                ("ws-2", "tiktok"),
                ("ws-2", "fbads"),
            },
        )
        for table, _rows, conflict in upserts:
            self.assertEqual(table, "source_connections")
            self.assertEqual(conflict, "workspace_id,source_id")

    def test_no_memberships_produces_no_upsert(self):
        result = self.report([])

        self.assertEqual(result["upserts"], [])
        # The worker still queries memberships; it just has nothing to write.
        request_paths = [path for _method, path, _payload, _prefer in result["requests"]]
        self.assertIn(MEMBERSHIPS_PATH, request_paths)

    def test_queries_active_memberships_for_configured_user(self):
        result = self.report([{"workspace_id": "ws-1"}])

        self.assertEqual(result["requests"], [("GET", MEMBERSHIPS_PATH, None, "")])

    def test_maps_sources_to_session_folders(self):
        result = self.report([{"workspace_id": "ws-1"}], present_folders={"tiktok"})

        self.assertTrue(any(p.endswith("sessions/tiktok") for p in result["checked"]))
        self.assertTrue(any(p.endswith("sessions/facebook") for p in result["checked"]))

    def test_present_session_is_connected_absent_needs_setup(self):
        result = self.report([{"workspace_id": "ws-1"}], present_folders={"tiktok"})
        rows = self.rows(result["upserts"])

        tiktok = next(row for row in rows if row["source_id"] == "tiktok")
        fbads = next(row for row in rows if row["source_id"] == "fbads")
        self.assertEqual(tiktok["status"], "connected")
        self.assertIsNotNone(tiktok["connected_at"])
        self.assertEqual(fbads["status"], "needs_setup")
        self.assertIsNone(fbads["connected_at"])

    def test_payload_has_only_safe_keys(self):
        result = self.report([{"workspace_id": "ws-1"}], present_folders={"tiktok", "facebook"})
        rows = self.rows(result["upserts"])

        self.assertEqual(len(rows), 2)
        for row in rows:
            self.assertEqual(set(row), SAFE_KEYS)
            self.assertEqual(row["workspace_id"], "ws-1")
            self.assertEqual(row["setup_kind"], "session")
        self.assertNotIn("cookie", str(result["upserts"]).lower())
        self.assertNotIn("api_key", str(result["upserts"]).lower())


if __name__ == "__main__":
    unittest.main()
