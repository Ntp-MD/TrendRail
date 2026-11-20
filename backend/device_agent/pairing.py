"""Device pairing: request a human code, poll for approval, persist the credential.

All timing is injected (``clock``/``sleep``) so tests never wait. The human code and
verification URL are handed to an optional callback before polling starts; the polling
secret is never printed or logged by this module.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Callable

from backend.device_agent import client as agent_client
from backend.device_agent.protocol import LIMITS, parse_timestamp_seconds
from backend.device_agent.state import Credential, CredentialStore

VERIFICATION_DEFAULT_PATH = "/join/device"
_POLL_BACKOFF_START_SECONDS = 1.0
_POLL_BACKOFF_MAX_SECONDS = 5.0


class PairingError(RuntimeError):
    """Structured pairing failure. The message never contains the polling secret."""

    code = "pairing_failed"


class PairingExpired(PairingError):
    code = "pairing_expired"


class PairingChallenge(PairingError):
    code = "pairing_challenge"


@dataclass(frozen=True)
class PairingPrompt:
    code: str
    verification_url: str
    expires_at: float | None


@dataclass(frozen=True)
class PairingResult:
    device_id: str
    credential_expires_at: str | int | float | None
    label: str
    origin: str


def _verification_url(origin: str, path: str) -> str:
    if path.startswith("https://") or path.startswith("http://"):
        return path
    if not path.startswith("/"):
        path = "/" + path
    return origin.rstrip("/") + path


def _backoff(attempt: int) -> float:
    return min(_POLL_BACKOFF_START_SECONDS * (1.5**attempt), _POLL_BACKOFF_MAX_SECONDS)


def pair_device(
    client: agent_client.AgentClient,
    label: str,
    store: CredentialStore,
    *,
    clock: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
    max_wait_seconds: float | None = None,
    on_code: Callable[[PairingPrompt], None] | None = None,
    on_poll: Callable[[], None] | None = None,
) -> PairingResult:
    """Pair this installation, poll until the owner approves, and persist the credential."""
    clean_label = str(label or "").strip()[: LIMITS["max_label_chars"]]
    if not clean_label:
        raise ValueError("device label is required")

    started = client.start_pairing(clean_label)
    wait_budget = (
        float(max_wait_seconds)
        if max_wait_seconds is not None
        else float(LIMITS["pairing_expiry_seconds"])
    )
    wait_budget = min(wait_budget, float(LIMITS["pairing_expiry_seconds"]))
    start_wall = float(clock())
    server_expiry = parse_timestamp_seconds(started.expires_at)
    budget_expiry = start_wall + wait_budget
    if server_expiry is not None:
        budget_expiry = min(budget_expiry, max(server_expiry, start_wall))
    prompt_expiry = min(budget_expiry, start_wall + float(started.expires_in_seconds))

    prompt = PairingPrompt(
        code=started.code,
        verification_url=_verification_url(client.origin, started.verification_path),
        expires_at=prompt_expiry,
    )
    if on_code is not None:
        on_code(prompt)

    attempt = 0
    while True:
        if float(clock()) >= budget_expiry:
            raise PairingExpired("pairing expired before the device was approved; start again")
        if on_poll is not None:
            on_poll()
        try:
            credential = client.exchange_pairing(started.polling_secret)
        except agent_client.Unauthorized:
            # Polling before approval (or for an already consumed secret) is expected.
            delay = _backoff(attempt)
            attempt += 1
            sleep(delay)
            continue
        except agent_client.RateLimited as exc:
            delay = max(_backoff(attempt), float(exc.retry_after))
            attempt += 1
            sleep(delay)
            continue
        except agent_client.Transient:
            delay = _backoff(attempt)
            attempt += 1
            sleep(delay)
            continue
        except agent_client.Forbidden:
            raise PairingChallenge("pairing approval was denied; start a new pairing") from None
        except agent_client.AgentError as exc:
            detail = f" ({exc.code})" if exc.code else ""
            raise PairingError(f"pairing request was rejected{detail}") from None

        stored = Credential(
            origin=client.origin,
            device_id=credential.device_id,
            credential=credential.credential,
            credential_expires_at=credential.credential_expires_at,
            protocol_version=credential.protocol_version,
            label=clean_label,
        )
        store.save(stored)
        return PairingResult(
            device_id=credential.device_id,
            credential_expires_at=credential.credential_expires_at,
            label=clean_label,
            origin=client.origin,
        )
