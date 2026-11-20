"""Credential persistence: DPAPI round trip on Windows, clean re-pair outcomes, no plaintext."""

import base64
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent import state as state_module  # noqa: E402
from backend.device_agent.state import (  # noqa: E402
    Credential,
    CredentialStateError,
    DpapiCredentialStore,
    MemoryCredentialStore,
    UnsupportedPlatform,
)

CREDENTIAL_TEXT = "device-credential-must-stay-secret"
ORIGIN = "https://agent.example"


def sample_credential() -> Credential:
    return Credential(
        origin=ORIGIN,
        device_id="device-1",
        credential=CREDENTIAL_TEXT,
        credential_expires_at="2027-01-01T00:00:00.000Z",
        protocol_version=1,
        label="Office PC",
    )


class MemoryStoreTests(unittest.TestCase):
    def test_round_trip_and_clear(self):
        store = MemoryCredentialStore()
        self.assertIsNone(store.load())
        store.save(sample_credential())
        loaded = store.load()
        self.assertEqual(loaded.device_id, "device-1")
        self.assertEqual(loaded.credential, CREDENTIAL_TEXT)
        store.clear()
        self.assertIsNone(store.load())

    def test_repr_never_contains_the_secret(self):
        self.assertNotIn(CREDENTIAL_TEXT, repr(sample_credential()))


@unittest.skipUnless(sys.platform == "win32", "DPAPI is Windows-only")
class DpapiStoreTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self._tmp.name)
        self.store = DpapiCredentialStore(self.data_dir)

    def tearDown(self):
        self._tmp.cleanup()

    def test_round_trip_under_the_current_windows_user(self):
        self.assertIsNone(self.store.load())
        self.store.save(sample_credential())
        loaded = self.store.load()
        self.assertIsNotNone(loaded)
        self.assertEqual(loaded, sample_credential())
        raw = self.store.path.read_text(encoding="utf-8")
        self.assertNotIn(CREDENTIAL_TEXT, raw)
        payload = json.loads(raw)
        self.assertEqual(
            set(payload),
            {
                "version",
                "origin",
                "deviceId",
                "credential",
                "credentialExpiresAt",
                "protocolVersion",
                "label",
            },
        )
        self.assertTrue(payload["credential"].startswith("dpapi:"))

    def test_clear_removes_the_state_file(self):
        self.store.save(sample_credential())
        self.store.clear()
        self.assertFalse(self.store.path.exists())
        self.assertIsNone(self.store.load())

    def test_corrupt_json_returns_a_clean_repair_outcome(self):
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.store.path.write_text('{"credential": "' + CREDENTIAL_TEXT + '"', encoding="utf-8")
        with self.assertRaises(CredentialStateError) as caught:
            self.store.load()
        self.assertIn("re-pair", str(caught.exception))
        self.assertNotIn(CREDENTIAL_TEXT, str(caught.exception))

    def test_tampered_secret_returns_a_clean_repair_outcome(self):
        self.store.save(sample_credential())
        payload = json.loads(self.store.path.read_text(encoding="utf-8"))
        payload["credential"] = "dpapi:AAAAAAAA"
        self.store.path.write_text(json.dumps(payload), encoding="utf-8")
        with self.assertRaises(CredentialStateError) as caught:
            self.store.load()
        self.assertIn("re-pair", str(caught.exception))
        self.assertNotIn(CREDENTIAL_TEXT, str(caught.exception))

    def test_unsupported_or_future_state_version_is_rejected(self):
        self.store.save(sample_credential())
        payload = json.loads(self.store.path.read_text(encoding="utf-8"))
        payload["version"] = 99
        self.store.path.write_text(json.dumps(payload), encoding="utf-8")
        with self.assertRaises(CredentialStateError):
            self.store.load()

    def test_oversized_state_file_is_rejected(self):
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.store.path.write_text("x" * (70 * 1024), encoding="utf-8")
        with self.assertRaises(CredentialStateError):
            self.store.load()


class NonWindowsTests(unittest.TestCase):
    def test_refuses_to_store_plaintext_without_dpapi(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = DpapiCredentialStore(Path(tmp))
            booby_trapped = Path(tmp) / "agent-state.json"
            with patch.object(state_module.sys, "platform", "linux"):
                with self.assertRaises(UnsupportedPlatform):
                    store.save(sample_credential())
            self.assertFalse(booby_trapped.exists())

    def test_refuses_to_load_without_dpapi(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = DpapiCredentialStore(Path(tmp))
            payload = {
                "version": 1,
                "origin": ORIGIN,
                "deviceId": "device-1",
                "credential": "dpapi:" + base64.b64encode(b"not-a-dpapi-blob").decode("ascii"),
                "credentialExpiresAt": None,
                "protocolVersion": 1,
                "label": "",
            }
            store.path.write_text(json.dumps(payload), encoding="utf-8")
            with patch.object(state_module.sys, "platform", "linux"):
                with self.assertRaises(CredentialStateError):
                    store.load()


if __name__ == "__main__":
    unittest.main()
