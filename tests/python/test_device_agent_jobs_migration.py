"""Phase 3: job targeting and fenced operations migration."""

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "supabase/migrations/20261120000001_device_agent_jobs.sql"


class DeviceAgentJobsMigrationTests(unittest.TestCase):
    def setUp(self):
        self.sql = MIGRATION.read_text(encoding="utf-8")

    def test_jobs_gain_targeting_columns_with_server_default(self):
        lowered = self.sql.lower()
        self.assertIn("execution_target", lowered)
        self.assertIn("default 'server'", lowered)
        for column in ("device_id", "requested_by", "attempt_id", "completion_receipt"):
            self.assertIn(column, lowered)

    def test_device_jobs_require_scope_and_are_indexed(self):
        lowered = self.sql.lower()
        self.assertIn("queued device jobs", lowered)
        self.assertIn("one running job per device", lowered)
        self.assertIn("execution_target = 'device'", lowered)

    def test_privileged_functions_are_revoked_from_public(self):
        lowered = self.sql.lower()
        self.assertIn("security definer", lowered)
        self.assertIn("set search_path = public, pg_temp", lowered)
        self.assertIn("revoke all on function", lowered)
        self.assertIn("grant execute on function", lowered)


if __name__ == "__main__":
    unittest.main()
