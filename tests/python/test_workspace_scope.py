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


if __name__ == "__main__":
    unittest.main()
