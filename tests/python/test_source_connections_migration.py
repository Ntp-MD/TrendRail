"""Static checks for the source connections migration (no Supabase calls)."""

from __future__ import annotations

import pathlib
import unittest

MIGRATION = (
    pathlib.Path(__file__).resolve().parents[2]
    / "supabase"
    / "migrations"
    / "20261118000000_source_connections.sql"
)


class SourceConnectionsMigrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sql = MIGRATION.read_text(encoding="utf-8")

    def test_creates_workspace_scoped_table(self) -> None:
        self.assertIn("create table public.source_connections", self.sql)
        self.assertIn("references public.workspaces", self.sql)
        self.assertIn("unique (workspace_id, source_id)", self.sql)

    def test_enables_rls_with_no_authenticated_write_policy(self) -> None:
        self.assertIn("alter table public.source_connections enable row level security", self.sql)
        self.assertIn("is_workspace_member(workspace_id)", self.sql)
        self.assertNotIn("for insert to authenticated", self.sql)
        self.assertNotIn("for update to authenticated", self.sql)
        self.assertNotIn("for delete to authenticated", self.sql)

    def test_status_check_values(self) -> None:
        for value in ("connected", "needs_setup", "disconnected"):
            with self.subTest(value=value):
                self.assertIn(f"'{value}'", self.sql)


if __name__ == "__main__":
    unittest.main()
