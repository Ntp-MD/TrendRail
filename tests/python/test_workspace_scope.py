"""Workspace scope helpers for the Python collector (no Supabase calls)."""

from __future__ import annotations

import os
import unittest

from backend import db


class WorkspaceScopeTest(unittest.TestCase):
    def setUp(self) -> None:
        self._saved = os.environ.get("SUPABASE_WORKSPACE_ID")
        db.set_workspace_id(None)

    def tearDown(self) -> None:
        db.set_workspace_id(self._saved)

    def test_legacy_owner_mode_has_no_filter_and_old_conflict_key(self) -> None:
        self.assertIsNone(db.workspace_id())
        self.assertEqual(db.workspace_filter(), "")
        self.assertEqual(
            db.scope_conflict("user_id,keyword,canonical_url"), "user_id,keyword,canonical_url"
        )

    def test_workspace_mode_scopes_filters_and_conflict_keys(self) -> None:
        db.set_workspace_id("11111111-1111-1111-1111-111111111111")
        self.assertEqual(db.workspace_id(), "11111111-1111-1111-1111-111111111111")
        self.assertEqual(
            db.workspace_filter(),
            "&workspace_id=eq.11111111-1111-1111-1111-111111111111",
        )
        self.assertEqual(
            db.scope_conflict("user_id,keyword,canonical_url"),
            "workspace_id,keyword,canonical_url",
        )

    def test_setting_workspace_back_to_none_restores_legacy_mode(self) -> None:
        db.set_workspace_id("22222222-2222-2222-2222-222222222222")
        db.set_workspace_id(None)
        self.assertIsNone(db.workspace_id())
        self.assertEqual(db.workspace_filter(), "")


class RequestWorkspaceTest(unittest.TestCase):
    """Header resolution for one request: the legacy UI sends no workspace header."""

    def setUp(self) -> None:
        self._saved = os.environ.get("SUPABASE_WORKSPACE_ID")
        db.set_workspace_id(None)

    def tearDown(self) -> None:
        db.set_workspace_id(None)
        if self._saved is None:
            os.environ.pop("SUPABASE_WORKSPACE_ID", None)
        else:
            os.environ["SUPABASE_WORKSPACE_ID"] = self._saved

    def test_headerless_request_falls_back_to_the_configured_default(self) -> None:
        os.environ["SUPABASE_WORKSPACE_ID"] = "ws-default"
        self.assertEqual(db.request_workspace_id(None), "ws-default")
        # What parse_request installs must read as scoped rather than empty.
        db.set_workspace_id(db.request_workspace_id(None))
        self.assertEqual(db.workspace_id(), "ws-default")
        self.assertEqual(db.workspace_filter(), "&workspace_id=eq.ws-default")

    def test_header_wins_and_an_empty_header_stays_fail_closed(self) -> None:
        os.environ["SUPABASE_WORKSPACE_ID"] = "ws-default"
        self.assertEqual(db.request_workspace_id("ws-request"), "ws-request")
        self.assertIsNone(db.request_workspace_id(""))
        self.assertIsNone(db.request_workspace_id("  "))


if __name__ == "__main__":
    unittest.main()
