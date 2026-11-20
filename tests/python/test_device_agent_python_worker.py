"""Phase 3: the owner Python worker must ignore device jobs and fence its patches."""

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "backend/collectors/worker.py"


class PythonWorkerTargetingTests(unittest.TestCase):
    def setUp(self):
        self.src = SOURCE.read_text(encoding="utf-8")

    def test_claim_query_excludes_device_jobs(self):
        self.assertIn("execution_target=eq.server", self.src)

    def test_job_patches_are_lease_guarded(self):
        self.assertIn("lease_owner=eq.", self.src)


if __name__ == "__main__":
    unittest.main()
