"""Bounded local logging: secret redaction, rotation limits, and no request bodies."""

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.logging import AgentLogger, NullLogger, redact  # noqa: E402

SECRETS = (
    "super-secret-token-value",
    "polling-secret-value",
    "credential-value-123",
    "cookie-value-456",
)


class RedactionTests(unittest.TestCase):
    def test_bearer_tokens_are_redacted(self):
        redacted = redact("Authorization: Bearer super-secret-token-value")
        self.assertNotIn("super-secret-token-value", redacted)
        self.assertIn("[redacted]", redacted)

    def test_key_value_secrets_are_redacted(self):
        for line in (
            "credential=credential-value-123",
            '{"pollingSecret":"polling-secret-value"}',
            "cookie=cookie-value-456",
            "token: super-secret-token-value",
            "password=hunter2",
            "api_key=abc123",
        ):
            redacted = redact(line)
            for secret in SECRETS + ("hunter2", "abc123"):
                self.assertNotIn(secret, redacted, line)
            self.assertIn("[redacted]", redacted, line)

    def test_dpapi_blobs_and_token_urls_are_redacted(self):
        self.assertNotIn("QUJD", redact("stored dpapi:QUJDREVG"))
        redacted = redact("https://agent.example/join?token=super-secret-token-value")
        self.assertNotIn("super-secret-token-value", redacted)

    def test_redaction_is_bounded(self):
        self.assertLessEqual(len(redact("x" * 5000)), 1000)

    def test_benign_text_is_unchanged(self):
        self.assertEqual(redact("job 7 completed with 3 items"), "job 7 completed with 3 items")


class LoggerFileTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_log_lives_under_the_data_dir_and_redacts_secrets(self):
        logger = AgentLogger(self.data_dir)
        logger.info("Authorization: Bearer super-secret-token-value")
        content = logger.path.read_text(encoding="utf-8")
        self.assertNotIn("super-secret-token-value", content)
        self.assertIn("[redacted]", content)
        self.assertEqual(logger.path.parent, self.data_dir / "logs")

    def test_rotation_keeps_a_bounded_number_of_files(self):
        logger = AgentLogger(self.data_dir, max_bytes=512, max_files=3)
        for index in range(200):
            logger.info(f"line {index} " + "x" * 80)
        files = sorted(self.data_dir.joinpath("logs").iterdir())
        self.assertLessEqual(len(files), 3)
        self.assertTrue(any(path.name == "agent.log" for path in files))
        for path in files:
            self.assertLessEqual(path.stat().st_size, 512 + 200)

    def test_events_never_contain_secrets_even_when_rotation_happened(self):
        logger = AgentLogger(self.data_dir, max_bytes=256, max_files=2)
        for _ in range(50):
            logger.error("credential=credential-value-123")
        for path in self.data_dir.joinpath("logs").iterdir():
            self.assertNotIn("credential-value-123", path.read_text(encoding="utf-8"))

    def test_null_logger_writes_nothing(self):
        logger = NullLogger()
        logger.info("anything")
        self.assertIsNone(logger.path)


if __name__ == "__main__":
    unittest.main()
