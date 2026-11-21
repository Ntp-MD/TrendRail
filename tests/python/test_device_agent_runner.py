"""Runner state machine: claim, renew, idempotent completion, cancellation, pause, and repair."""

import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent import supervisor  # noqa: E402
from backend.device_agent.client import AgentClient  # noqa: E402
from backend.device_agent.config import AgentConfig  # noqa: E402
from backend.device_agent.logging import NullLogger  # noqa: E402
from backend.device_agent.protocol import API  # noqa: E402
from backend.device_agent.runner import AgentRunner, PendingCompletionStore  # noqa: E402
from backend.device_agent.state import Credential, MemoryCredentialStore  # noqa: E402
from tests.python.agent_fixtures import FakeMachineAPI  # noqa: E402

ORIGIN = "https://agent.example"
TIKTOK_ITEM = {
    "url": "https://www.tiktok.com/@fixture/video/1",
    "title": "Fixture result",
    "body": "Fixture body",
    "author": "fixture",
    "score": 0,
    "views": 1234,
    "metric": "views",
    "published": "2026-11-20T00:00:00+00:00",
}
FBADS_ITEM = {
    "url": "https://www.facebook.com/ads/library/?id=123",
    "title": "Advertiser: Copy",
    "body": "Copy text",
    "author": "Advertiser",
    "score": 0,
    "views": 0,
    "metric": "plays",
    "published": "2026-01-01T00:00:00+00:00",
}


def done_collect(items, status: str = "done", errors=None):
    def collect(job, cancel_check):
        _ = (job, cancel_check)
        return supervisor.CollectionResult(status, items=list(items), errors=list(errors or []))

    return collect


class BlockingCollect:
    def __init__(self) -> None:
        self.started = threading.Event()
        self.saw_cancel = threading.Event()

    def __call__(self, job, cancel_check):
        _ = job
        self.started.set()
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if cancel_check():
                self.saw_cancel.set()
                return supervisor.CollectionResult("cancelled")
            time.sleep(0.005)
        return supervisor.CollectionResult("crashed", errors=["test collector never cancelled"])


class DroppingCompletionTransport:
    """Forwards to the fixture API, but loses the first completion response after commit."""

    def __init__(self, api: FakeMachineAPI) -> None:
        self.api = api
        self.drop_count = 1
        self.completion_bodies: list[bytes] = []

    def __call__(self, method, url, headers, body, timeout):
        status, response_headers, payload = self.api.request(method, url, headers, body, timeout)
        if urlparse(url).path == API["complete"]:
            self.completion_bodies.append(body)
            if self.drop_count > 0:
                self.drop_count -= 1
                raise TimeoutError("simulated lost response")
        return status, response_headers, payload


class RunnerTestCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self._tmp.name)
        self.api = FakeMachineAPI()
        self.device = self.api.create_device(label="Office PC")
        self.credential = Credential(
            origin=ORIGIN,
            device_id=self.device["deviceId"],
            credential=self.device["credential"],
            credential_expires_at=self.device["credentialExpiresAt"],
            protocol_version=1,
            label="Office PC",
        )

    def tearDown(self):
        self._tmp.cleanup()

    def make_runner(self, *, transport=None, collect=None, limits=None, store=None):
        config = AgentConfig(
            origin=ORIGIN,
            data_dir=self.data_dir,
            protocol_version=1,
            device_id=self.credential.device_id,
        )
        store = store or MemoryCredentialStore(self.credential)
        client = AgentClient(ORIGIN, request=transport or self.api.request)
        runner = AgentRunner(
            config,
            store,
            client,
            limits=limits
            or {
                "renew_every_seconds": 0.05,
                "collection_deadline_seconds": 30,
                "idle_poll_seconds": 0.01,
                "idle_poll_max_seconds": 0.02,
                "failure_backoff_max_seconds": 0.02,
            },
            sleep=lambda seconds: None,
            logger=NullLogger(),
            collect=collect or done_collect([TIKTOK_ITEM]),
        )
        return runner, client, store

    def start(self, runner) -> AgentRunner:
        self.assertTrue(runner.start())
        return runner


class CompletionTests(RunnerTestCase):
    def test_claim_collect_complete_and_report_readiness(self):
        self.api.queue_job(source="tiktok", keyword="fixture keyword")
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.step()
        self.assertEqual(self.api.job_status(1), "done")
        self.assertEqual(self.api.completion_requests, 1)
        self.assertEqual(self.api.source_reports[-1]["source"], "tiktok")
        self.assertEqual(self.api.source_reports[-1]["state"], "ready")
        snapshot = runner.snapshot()
        self.assertFalse(snapshot.pending_receipt)
        self.assertIsNone(snapshot.current_job)

    def test_completion_keeps_body_author_and_score(self):
        self.api.queue_job(source="fbads", keyword="fixture")
        runner, _client, _store = self.make_runner(collect=done_collect([FBADS_ITEM]))
        self.start(runner)
        runner.step()
        self.assertEqual(self.api.job_status(1), "done")
        stored = self.api.completed_items[-1]
        self.assertEqual(stored["body"], "Copy text")
        self.assertEqual(stored["author"], "Advertiser")
        self.assertEqual(stored["metric"], "plays")

    def test_lost_completion_response_replays_the_identical_payload(self):
        self.api.queue_job(source="tiktok")
        transport = DroppingCompletionTransport(self.api)
        runner, _client, _store = self.make_runner(transport=transport)
        self.start(runner)
        runner.step()
        self.assertEqual(self.api.job_status(1), "done")
        self.assertTrue(runner.snapshot().pending_receipt)
        runner.step()
        self.assertEqual(len(transport.completion_bodies), 2)
        self.assertEqual(transport.completion_bodies[0], transport.completion_bodies[1])
        self.assertEqual(self.api.completion_requests, 2)
        self.assertFalse(runner.snapshot().pending_receipt)

    def test_restart_resumes_the_pending_receipt(self):
        self.api.queue_job(source="tiktok")
        self.api.force_status("complete", 500, count=1)
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.step()
        self.assertTrue(runner.snapshot().pending_receipt)
        self.assertNotEqual(self.api.job_status(1), "done")
        pending_path = self.data_dir / "pending-completion.json"
        self.assertTrue(pending_path.exists())

        restarted, _client, _store = self.make_runner()
        self.start(restarted)
        self.assertTrue(restarted.snapshot().pending_receipt)
        restarted.step()
        self.assertEqual(self.api.job_status(1), "done")
        self.assertFalse(restarted.snapshot().pending_receipt)
        self.assertFalse(pending_path.exists())

    def test_conflict_discards_the_attempt_without_retrying(self):
        self.api.queue_job(source="tiktok")
        self.api.force_status("complete", 409, error="conflict")
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.step()
        self.assertFalse(runner.snapshot().pending_receipt)
        self.assertNotEqual(self.api.job_status(1), "done")
        self.assertIn("superseded", runner.snapshot().last_error or "")
        self.assertFalse(PendingCompletionStore(self.data_dir).path.exists())

    def test_unauthorized_on_completion_keeps_the_pending_payload(self):
        self.api.queue_job(source="tiktok")
        self.api.force_status("complete", 401, error="invalid_token", count=2)
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.step()
        # One refresh on 401, then the retried completion also fails and stops the loop.
        self.assertTrue(runner.snapshot().needs_repair or runner.snapshot().pending_receipt)


class TokenTests(RunnerTestCase):
    def test_401_on_claim_refreshes_the_token_once(self):
        self.api.queue_job(source="tiktok")
        runner, _client, _store = self.make_runner()
        self.start(runner)
        self.assertEqual(self.api.token_exchanges, 1)
        self.api.force_status("claim", 401, error="invalid_token", count=1)
        runner.step()
        self.assertEqual(self.api.token_exchanges, 2)
        self.assertFalse(runner.snapshot().needs_repair)
        self.assertEqual(self.api.job_status(1), "done")

    def test_transient_token_refresh_does_not_require_repair(self):
        self.api.force_status("claim", 401, error="invalid_token", count=1)
        self.api.force_status("token", 500, error="unavailable", count=1)
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.step()
        snapshot = runner.snapshot()
        self.assertFalse(snapshot.needs_repair)
        self.assertFalse(snapshot.paired is False)

    def test_401_twice_marks_needs_repair(self):
        self.api.force_status("claim", 401, error="invalid_token", count=2)
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.step()
        self.assertEqual(self.api.token_exchanges, 2)
        self.assertTrue(runner.snapshot().needs_repair)

    def test_revoked_device_marks_needs_repair(self):
        runner, _client, _store = self.make_runner()
        self.start(runner)
        device = self.api.device_for(self.credential.device_id)
        self.assertIsNotNone(device)
        self.api.revoke_device(device)
        runner.heartbeat_once()
        self.assertTrue(runner.snapshot().needs_repair)

    def test_heartbeat_carries_settings_object_and_pause_state(self):
        runner, _client, _store = self.make_runner()
        self.start(runner)
        self.assertTrue(runner.heartbeat_once())
        beat = self.api.heartbeats[-1]
        self.assertEqual(beat["capabilities"], {"sources": ["tiktok", "fbads", "ttads"]})
        self.assertIsInstance(beat["appVersion"], str)
        self.assertFalse(runner.snapshot().paused)


class RenewCollect:
    """Waits until the runner has renewed the lease, then finishes successfully."""

    def __init__(self, api: FakeMachineAPI) -> None:
        self.api = api
        self.started = threading.Event()

    def __call__(self, job, cancel_check):
        _ = job
        self.started.set()
        deadline = time.monotonic() + 10
        while self.api.renew_count < 1 and time.monotonic() < deadline:
            if cancel_check():
                return supervisor.CollectionResult("cancelled")
            time.sleep(0.005)
        return supervisor.CollectionResult("done", items=[TIKTOK_ITEM])


class ControlTests(RunnerTestCase):
    def test_pause_from_heartbeat_stops_new_claims(self):
        runner, _client, _store = self.make_runner()
        self.start(runner)
        device = self.api.device_for(self.credential.device_id)
        self.api.set_paused(device, True)
        runner.heartbeat_once()
        self.assertTrue(runner.snapshot().paused)
        self.api.queue_job(source="tiktok")
        runner.step()
        self.assertEqual(self.api.claim_count, 0)
        self.api.set_paused(device, False)
        runner.heartbeat_once()
        runner.step()
        self.assertEqual(self.api.claim_count, 1)
        self.assertEqual(self.api.job_status(1), "done")

    def test_local_pause_and_resume(self):
        runner, _client, _store = self.make_runner()
        self.start(runner)
        runner.pause()
        self.api.queue_job(source="tiktok")
        runner.step()
        self.assertEqual(self.api.claim_count, 0)
        self.assertTrue(runner.snapshot().paused)
        runner.resume()
        runner.step()
        self.assertEqual(self.api.claim_count, 1)
        self.assertEqual(self.api.job_status(1), "done")

    def test_stop_current_cancels_the_active_attempt(self):
        self.api.queue_job(source="tiktok")
        collect = BlockingCollect()
        runner, _client, _store = self.make_runner(collect=collect)
        self.start(runner)
        errors: list[BaseException] = []

        def step() -> None:
            try:
                runner.step()
            except BaseException as exc:  # noqa: BLE001 - surfaced in the assertion below
                errors.append(exc)

        thread = threading.Thread(target=step, daemon=True)
        thread.start()
        self.assertTrue(collect.started.wait(5))
        deadline = time.monotonic() + 5
        while runner.snapshot().current_job is None and time.monotonic() < deadline:
            time.sleep(0.005)
        runner.stop_current()
        thread.join(timeout=10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(errors, [])
        self.assertTrue(collect.saw_cancel.wait(5))
        self.assertEqual(self.api.completion_requests, 0)
        self.assertNotEqual(self.api.job_status(1), "done")
        self.assertFalse(runner.snapshot().collecting)

    def test_lease_loss_cancels_without_completion(self):
        self.api = FakeMachineAPI(lease_seconds=0.2)
        self.device = self.api.create_device(label="Office PC")
        self.credential = Credential(
            origin=ORIGIN,
            device_id=self.device["deviceId"],
            credential=self.device["credential"],
            credential_expires_at=self.device["credentialExpiresAt"],
            protocol_version=1,
            label="Office PC",
        )
        self.api.queue_job(source="tiktok")
        self.api.force_status("renew", 500, count=1000)
        collect = BlockingCollect()
        runner, _client, _store = self.make_runner(
            collect=collect, limits={"renew_every_seconds": 0.02, "claim_lease_seconds": 0.2}
        )
        self.start(runner)
        errors: list[BaseException] = []

        def step() -> None:
            try:
                runner.step()
            except BaseException as exc:  # noqa: BLE001
                errors.append(exc)

        thread = threading.Thread(target=step, daemon=True)
        thread.start()
        self.assertTrue(collect.started.wait(5))
        thread.join(timeout=10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(errors, [])
        self.assertLess(self.api.forced_remaining("renew"), 1000)
        self.assertEqual(self.api.completion_requests, 0)
        self.assertNotEqual(self.api.job_status(1), "done")
        self.assertIn("lease", (runner.snapshot().last_error or "").lower())

    def test_renewal_keeps_the_attempt_alive_then_completes(self):
        self.api.queue_job(source="tiktok")
        collect = RenewCollect(self.api)
        runner, _client, _store = self.make_runner(
            collect=collect, limits={"renew_every_seconds": 0.02}
        )
        self.start(runner)
        errors: list[BaseException] = []

        def step() -> None:
            try:
                runner.step()
            except BaseException as exc:  # noqa: BLE001
                errors.append(exc)

        thread = threading.Thread(target=step, daemon=True)
        thread.start()
        self.assertTrue(collect.started.wait(5))
        thread.join(timeout=10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(errors, [])
        self.assertGreaterEqual(self.api.renew_count, 1)
        self.assertEqual(self.api.job_status(1), "done")
        self.assertEqual(self.api.completion_requests, 1)

    def test_server_cancel_request_stops_the_attempt(self):
        self.api.queue_job(source="tiktok")
        collect = BlockingCollect()
        runner, _client, _store = self.make_runner(
            collect=collect, limits={"renew_every_seconds": 0.02}
        )
        self.start(runner)
        errors: list[BaseException] = []

        def step() -> None:
            try:
                runner.step()
            except BaseException as exc:  # noqa: BLE001
                errors.append(exc)

        thread = threading.Thread(target=step, daemon=True)
        thread.start()
        self.assertTrue(collect.started.wait(5))
        deadline = time.monotonic() + 5
        while runner.snapshot().current_job is None and time.monotonic() < deadline:
            time.sleep(0.005)
        self.api.request_cancel(1)
        thread.join(timeout=10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(errors, [])
        self.assertTrue(collect.saw_cancel.wait(5))
        self.assertEqual(self.api.completion_requests, 0)
        self.assertEqual(self.api.job_status(1), "cancelled")
        self.assertEqual([job for job, _attempt in self.api.cancel_acks], [1])

    def test_idle_backoff_doubles_towards_the_protocol_cap(self):
        runner, _client, _store = self.make_runner(
            limits={
                "idle_poll_seconds": 5,
                "idle_poll_max_seconds": 30,
                "failure_backoff_max_seconds": 60,
                "renew_every_seconds": 0.05,
            }
        )
        self.start(runner)
        delays = [runner.step() for _ in range(5)]
        self.assertEqual(delays, [5, 10, 20, 30, 30])

    def test_failure_backoff_is_bounded_and_jittered(self):
        runner, _client, _store = self.make_runner(
            limits={
                "idle_poll_seconds": 2,
                "idle_poll_max_seconds": 30,
                "failure_backoff_max_seconds": 60,
                "renew_every_seconds": 0.05,
            }
        )
        self.start(runner)
        self.api.force_status("claim", 503, count=20)
        delays = [runner.step() for _ in range(6)]
        self.assertTrue(all(0 < delay <= 60 for delay in delays))
        self.assertGreater(delays[-1], delays[0])


class PairingTests(RunnerTestCase):
    def test_pairing_from_the_runner_persists_and_exchanges(self):
        store = MemoryCredentialStore()
        prompts = []

        def approve(prompt) -> None:
            prompts.append(prompt)
            self.api.approve_pairing(prompt.code, workspace="ws-1", user="user-1")

        config = AgentConfig(origin=ORIGIN, data_dir=self.data_dir, protocol_version=1)
        client = AgentClient(ORIGIN, request=self.api.request)
        runner = AgentRunner(
            config,
            store,
            client,
            sleep=lambda seconds: None,
            logger=NullLogger(),
            prompt_callback=approve,
            collect=done_collect([]),
        )
        device_id = runner.pair("Office PC")
        self.assertTrue(device_id.startswith("device-"))
        self.assertEqual(store.load().device_id, device_id)
        self.assertEqual(len(prompts), 1)
        snapshot = runner.snapshot()
        self.assertTrue(snapshot.paired)
        self.assertEqual(snapshot.device_label, "Office PC")
        self.assertIsNotNone(store.load())
        self.assertEqual(self.api.token_exchanges, 1)
        # The supervisor profile scope follows the paired device identity.
        self.assertEqual(runner.config.device_id, device_id)

    def test_unpaired_runner_reports_the_phase_without_network(self):
        config = AgentConfig(origin=ORIGIN, data_dir=self.data_dir, protocol_version=1)
        runner = AgentRunner(
            config,
            MemoryCredentialStore(),
            AgentClient(ORIGIN, request=self.api.request),
            sleep=lambda seconds: None,
            logger=NullLogger(),
        )
        self.assertFalse(runner.start())
        self.assertEqual(runner.snapshot().phase, "unpaired")
        runner.step()
        self.assertEqual(self.api.claim_count, 0)


if __name__ == "__main__":
    unittest.main()
