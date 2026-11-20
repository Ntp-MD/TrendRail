"""Phase 2: device identity migration must stay service-role only."""

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "supabase/migrations/20261120000000_device_agent.sql"


class DeviceAgentMigrationTests(unittest.TestCase):
    def setUp(self):
        self.sql = MIGRATION.read_text(encoding="utf-8")

    def test_creates_identity_tables_with_rls(self):
        for table in ("agent_pairings", "agent_devices", "agent_access_tokens"):
            self.assertIn(f"create table if not exists public.{table}", self.sql)
            self.assertIn(f"alter table public.{table} enable row level security", self.sql)

    def test_has_no_anon_or_authenticated_grants(self):
        lowered = self.sql.lower()
        self.assertNotIn("to anon", lowered)
        self.assertNotIn("to authenticated", lowered)
        self.assertNotIn("grant select", lowered)

    def test_enforces_single_use_pairing_and_one_active_device(self):
        lowered = self.sql.lower()
        self.assertIn("code_hash text not null unique", lowered)
        self.assertIn("agent_pairings_active_device_idx", lowered)
        self.assertIn("consumed_at", lowered)
        self.assertIn("revoked_at", lowered)


if __name__ == "__main__":
    unittest.main()
