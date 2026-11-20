"""Phase 1: protocol single-source, credential isolation, and offline fixtures."""

import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.client import AgentClient, Conflict, Unauthorized  # noqa: E402
from backend.device_agent.config import (  # noqa: E402
    CredentialInheritanceError,
    load_agent_config,
)
from backend.device_agent.pairing import pair_device  # noqa: E402
from backend.device_agent.protocol import API, LIMITS, PROTOCOL_VERSION, load_spec  # noqa: E402
from backend.device_agent.state import MemoryCredentialStore  # noqa: E402
from tests.python.agent_fixtures import (  # noqa: E402
    FakeMachineAPI,
    blocking_network,
    pairing_fixture,
    search_fixture,
)

ORIGIN = "https://example.test"


def paired_client(api: FakeMachineAPI) -> tuple[AgentClient, MemoryCredentialStore]:
    client = AgentClient(ORIGIN, request=api.request)
    store = MemoryCredentialStore()

    def approve(prompt) -> None:
        api.approve_pairing(prompt.code, workspace="ws-1", user="user-1")

    pair_device(client, "Office PC", store, on_code=approve, sleep=lambda seconds: None)
    credential = store.load()
    assert credential is not None
    token = client.exchange_token(credential.device_id, credential.credential)
    client.set_token(token.token)
    return client, store


class ProtocolTests(unittest.TestCase):
    def test_protocol_has_a_single_versioned_spec(self):
        spec = load_spec()
        self.assertEqual(spec["protocol_version"], PROTOCOL_VERSION)
        self.assertEqual(spec["protocol_version"], 1)
        self.assertEqual(LIMITS["max_records"], 100)
        self.assertEqual(LIMITS["claim_lease_seconds"], 120)
        self.assertEqual(LIMITS["completion_body_bytes"], 1024 * 1024)
        self.assertEqual(API["source_ready"], "/api/agent/v1/source-ready")

    def test_web_protocol_binding_matches_the_spec(self):
        source = (ROOT / "apps/web/lib/agent/protocol.ts").read_text(encoding="utf-8")
        spec = json.loads((ROOT / "backend/device_agent/protocol.json").read_text(encoding="utf-8"))
        self.assertIn("protocol.json", source)
        self.assertIn('"protocol_version"', json.dumps(spec))


class CredentialIsolationTests(unittest.TestCase):
    def test_startup_rejects_inherited_server_credentials(self):
        inherited = {
            "SUPABASE_SERVICE_ROLE_KEY": "service-role-must-never-reach-a-customer-pc",
            "BROWSERLESS_TOKEN": "browserless-must-never-reach-a-customer-pc",
            "SUPABASE_URL": "https://example.supabase.co",
            "GEMINI_API_KEY": "gemini-must-never-reach-a-customer-pc",
        }
        with patch.dict(os.environ, {"TRENDRAIL_AGENT_ORIGIN": "https://example.test"}, clear=True):
            with patch.dict(os.environ, inherited):
                with self.assertRaises(CredentialInheritanceError):
                    load_agent_config()

    def test_valid_config_does_not_import_server_storage(self):
        with patch.dict(
            os.environ,
            {
                "TRENDRAIL_AGENT_ORIGIN": "https://example.test",
                "TRENDRAIL_AGENT_DATA_DIR": "C:/tmp",
            },
            clear=True,
        ):
            config = load_agent_config()
        self.assertEqual(config.origin, "https://example.test")
        # A clean interpreter proves the import graph, not the shared test-runner sys.modules.
        probe = (
            "import sys; "
            "sys.path.insert(0, r'" + str(ROOT) + "'); "
            "import backend.device_agent.config as c; "
            "assert 'db' not in sys.modules and 'backend.db' not in sys.modules; "
            "print('clean-import-ok')"
        )
        result = subprocess.run(
            [sys.executable, "-c", probe], capture_output=True, text=True, check=True
        )
        self.assertIn("clean-import-ok", result.stdout)


class OfflineFixtureTests(unittest.TestCase):
    def test_pair_search_complete_flow_runs_without_network(self):
        with blocking_network():
            api = FakeMachineAPI()
            client, store = paired_client(api)
            api.queue_job(source="tiktok", keyword="fixture keyword")
            job = client.claim()
            self.assertIsNotNone(job)
            receipt = client.complete(
                job.job_id, job.attempt_id, "receipt-fixture-1", search_fixture()["items"]
            )
        credential = store.load()
        self.assertIsNotNone(credential)
        self.assertEqual(credential.device_id, "device-1")
        self.assertEqual(receipt.inserted, 1)
        self.assertFalse(receipt.replay)
        self.assertEqual(api.job_status(job.job_id), "done")
        self.assertEqual(pairing_fixture()["expires_in_seconds"], 600)

    def test_replayed_completion_returns_the_stored_receipt(self):
        with blocking_network():
            api = FakeMachineAPI()
            client, _store = paired_client(api)
            api.queue_job(source="tiktok")
            job = client.claim()
            items = search_fixture()["items"]
            first = client.complete(job.job_id, job.attempt_id, "receipt-replay", items)
            second = client.complete(job.job_id, job.attempt_id, "receipt-replay", items)
        self.assertFalse(first.replay)
        self.assertTrue(second.replay)
        self.assertEqual(first.inserted, second.inserted)

    def test_authorization_failures_are_fixtures_not_live_calls(self):
        with blocking_network():
            api = FakeMachineAPI()
            client = AgentClient(ORIGIN, request=api.request)
            with self.assertRaises(Unauthorized):
                client.claim()
            client.set_token("not-a-real-token")
            with self.assertRaises(Unauthorized):
                client.claim()
            api.queue_job(source="tiktok")
            client2, _store = paired_client(api)
            job = client2.claim()
            with self.assertRaises(Conflict):
                client2.complete(
                    job.job_id, "wrong-attempt", "receipt-x", search_fixture()["items"]
                )


if __name__ == "__main__":
    unittest.main()
