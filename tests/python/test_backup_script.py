"""Backup script: pagination, manifest completeness, and checksums, with every Supabase call faked."""

import json
import pathlib
import re
import sys
import tempfile
import unittest
from unittest.mock import patch

REPO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(REPO / "backend"))

from scripts import backup_supabase  # noqa: E402

CREATE_TABLE_RE = re.compile(
    r"^\s*create table (?:if not exists )?(?:public\.)?([a-z_]+)",
    re.IGNORECASE | re.MULTILINE,
)


class BackupScriptTests(unittest.TestCase):
    def setUp(self):
        self.orig = {
            "request": backup_supabase.db._request,
            "configured": backup_supabase.db.configured,
            "page": backup_supabase.PAGE,
        }
        backup_supabase.db.configured = lambda: True
        backup_supabase.PAGE = 2

    def tearDown(self):
        backup_supabase.db._request = self.orig["request"]
        backup_supabase.db.configured = self.orig["configured"]
        backup_supabase.PAGE = self.orig["page"]

    def fake_request(self, method, path, *args, **kwargs):
        table = path.split("?")[0]
        if table == "items":
            return [{"id": 1}, {"id": 2}] if "offset=0" in path else [{"id": 3}]
        if table == "profiles":
            return []
        return []

    def test_exports_rows_counts_and_checksum(self):
        backup_supabase.db._request = self.fake_request
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(sys, "stdout"):
                code = backup_supabase.main(["--dir", tmp])
            backups = list(pathlib.Path(tmp).iterdir())
            self.assertEqual(code, 0)
            self.assertEqual(len(backups), 1)
            manifest = json.loads((backups[0] / "manifest.json").read_text(encoding="utf-8"))
            items = json.loads((backups[0] / "items.json").read_text(encoding="utf-8"))
            self.assertEqual([row["id"] for row in items], [1, 2, 3])
            self.assertEqual(manifest["tables"]["items"]["rows"], 3)
            self.assertEqual(len(manifest["tables"]["items"]["sha256"]), 64)
            self.assertEqual(manifest["tables"]["profiles"]["rows"], 0)
            self.assertTrue(manifest["complete"])
            self.assertEqual(manifest["failed_tables"], [])
            self.assertEqual(set(manifest["tables"]), set(backup_supabase.TABLES))

    def test_tables_cover_every_table_created_in_migrations(self):
        migrated = set()
        for migration in sorted((REPO / "supabase" / "migrations").glob("*.sql")):
            migrated.update(CREATE_TABLE_RE.findall(migration.read_text(encoding="utf-8")))
        self.assertEqual(
            set(backup_supabase.TABLES),
            migrated,
            "backup TABLES must cover every application table in supabase/migrations",
        )

    def test_missing_config_fails(self):
        backup_supabase.db.configured = lambda: False
        with patch.object(sys, "stderr"):
            self.assertEqual(backup_supabase.main([]), 1)

    def test_table_error_marks_backup_incomplete_and_fails(self):
        def boom(method, path, *args, **kwargs):
            if path.startswith("items"):
                raise RuntimeError("offline")
            return []

        backup_supabase.db._request = boom
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(sys, "stdout"), patch.object(sys, "stderr"):
                code = backup_supabase.main(["--dir", tmp])
            self.assertEqual(code, 1)
            backup = list(pathlib.Path(tmp).iterdir())[0]
            manifest = json.loads((backup / "manifest.json").read_text(encoding="utf-8"))
            self.assertFalse(manifest["complete"])
            self.assertEqual(manifest["failed_tables"], ["items"])
            self.assertIn("error", manifest["tables"]["items"])
            self.assertTrue((backup / "profiles.json").exists())


if __name__ == "__main__":
    unittest.main()
