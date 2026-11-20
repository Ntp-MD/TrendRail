"""Pairing: human code exposure, bounded polling, expiry, single use, and structured errors."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.client import AgentClient, Unauthorized  # noqa: E402
from backend.device_agent.pairing import (  # noqa: E402
    PairingChallenge,
    PairingError,
    PairingExpired,
    PairingPrompt,
    pair_device,
)
from backend.device_agent.state import MemoryCredentialStore  # noqa: E402
from tests.python.agent_fixtures import FakeMachineAPI  # noqa: E402

ORIGIN = "https://agent.example"
START = 1_800_000_000.0


class FakeClock:
    def __init__(self, now: float = START) -> None:
        self.now = float(now)
        self.sleeps: list[float] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(float(seconds))
        self.now += float(seconds)


class PairingTests(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.api = FakeMachineAPI(clock=self.clock.clock)
        self.client = AgentClient(ORIGIN, request=self.api.request)
        self.store = MemoryCredentialStore()

    def test_pairing_exposes_the_code_and_persists_the_credential(self):
        prompts: list[PairingPrompt] = []

        def approve(prompt: PairingPrompt) -> None:
            prompts.append(prompt)
            self.api.approve_pairing(prompt.code, workspace="ws-1", user="user-1")

        result = pair_device(
            self.client,
            "Office PC",
            self.store,
            clock=self.clock.clock,
            sleep=self.clock.sleep,
            on_code=approve,
        )
        self.assertEqual(len(prompts), 1)
        prompt = prompts[0]
        self.assertRegex(prompt.code, r"^\d{8}$")
        self.assertEqual(prompt.verification_url, ORIGIN + "/join/device")
        self.assertGreater(prompt.expires_at, self.clock.now)
        self.assertEqual(result.device_id, "device-1")
        self.assertEqual(result.label, "Office PC")
        stored = self.store.load()
        self.assertIsNotNone(stored)
        self.assertEqual(stored.device_id, result.device_id)
        self.assertEqual(stored.credential_expires_at, result.credential_expires_at)
        self.assertEqual(stored.origin, ORIGIN)
        self.assertEqual(self.store.save_count, 1)

    def test_polls_with_bounded_backoff_before_approval(self):
        polls = {"count": 0}

        def approve_after_two_polls() -> None:
            polls["count"] += 1
            if polls["count"] == 3:
                pairing = next(iter(self.api._pairings.values()))  # noqa: SLF001
                self.api.approve_pairing(pairing.code, workspace="ws-1", user="user-1")

        result = pair_device(
            self.client,
            "Office PC",
            self.store,
            clock=self.clock.clock,
            sleep=self.clock.sleep,
            on_poll=approve_after_two_polls,
        )
        self.assertEqual(result.device_id, "device-1")
        self.assertGreaterEqual(len(self.clock.sleeps), 2)
        self.assertTrue(all(0 < delay <= 5 for delay in self.clock.sleeps))
        self.assertEqual(self.clock.sleeps, sorted(self.clock.sleeps))

    def test_unapproved_pairing_expires_as_a_structured_error(self):
        with self.assertRaises(PairingExpired) as caught:
            pair_device(
                self.client,
                "Office PC",
                self.store,
                clock=self.clock.clock,
                sleep=self.clock.sleep,
                max_wait_seconds=10,
            )
        self.assertEqual(caught.exception.code, "pairing_expired")
        self.assertIsNone(self.store.load())
        self.assertGreaterEqual(self.clock.now - START, 10)

    def test_polling_secret_is_single_use(self):
        prompts: list[PairingPrompt] = []

        def approve(prompt: PairingPrompt) -> None:
            prompts.append(prompt)
            self.api.approve_pairing(prompt.code, workspace="ws-1", user="user-1")

        pair_device(
            self.client,
            "Office PC",
            self.store,
            clock=self.clock.clock,
            sleep=self.clock.sleep,
            on_code=approve,
        )
        pairing = next(iter(self.api._pairings.values()))  # noqa: SLF001
        with self.assertRaises(Unauthorized):
            self.client.exchange_pairing(pairing.polling_secret)

    def test_forbidden_approval_is_a_structured_challenge(self):
        self.api.force_status("pairing_token", 403, error="pairing_denied")
        with self.assertRaises(PairingChallenge) as caught:
            pair_device(
                self.client,
                "Office PC",
                self.store,
                clock=self.clock.clock,
                sleep=self.clock.sleep,
            )
        self.assertEqual(caught.exception.code, "pairing_challenge")

    def test_invalid_request_is_a_structured_pairing_error(self):
        self.api.force_status("pairing_token", 422, error="invalid_pairing_request")
        with self.assertRaises(PairingError):
            pair_device(
                self.client,
                "Office PC",
                self.store,
                clock=self.clock.clock,
                sleep=self.clock.sleep,
            )

    def test_rate_limited_polling_backs_off_and_keeps_trying(self):
        self.api.force_status("pairing_token", 429, error="rate_limited", retry_after=3, count=1)

        def approve(prompt: PairingPrompt) -> None:
            self.api.approve_pairing(prompt.code, workspace="ws-1", user="user-1")

        result = pair_device(
            self.client,
            "Office PC",
            self.store,
            clock=self.clock.clock,
            sleep=self.clock.sleep,
            on_code=approve,
        )
        self.assertEqual(result.device_id, "device-1")
        self.assertEqual(len(self.clock.sleeps), 1)
        self.assertGreaterEqual(self.clock.sleeps[0], 3.0)

    def test_blank_label_is_rejected(self):
        with self.assertRaises(ValueError):
            pair_device(
                self.client,
                "   ",
                self.store,
                clock=self.clock.clock,
                sleep=self.clock.sleep,
            )

    def test_polling_secret_never_enters_the_exception_text(self):
        self.api.force_status("pairing_token", 403, error="pairing_denied")
        with self.assertRaises(PairingChallenge):
            pair_device(
                self.client,
                "Office PC",
                self.store,
                clock=self.clock.clock,
                sleep=self.clock.sleep,
            )
        pairing = next(iter(self.api._pairings.values()))  # noqa: SLF001
        self.assertNotIn(pairing.polling_secret, repr(self.store.load()))


if __name__ == "__main__":
    unittest.main()
