"""Offline fixtures and fake machine API for the customer device agent.

Test support only: no Supabase, no HTTP, no browser. The blocking_network guard makes
any accidental outbound connection fail the test instead of silently reaching a service.
"""

from __future__ import annotations

import socket
import urllib.request
from contextlib import contextmanager
from dataclasses import dataclass
from unittest.mock import patch


@contextmanager
def blocking_network():
    def _blocked(*args, **kwargs):
        raise AssertionError("network access is not allowed in device agent fixtures")

    with (
        patch.object(socket.socket, "connect", _blocked),
        patch.object(urllib.request, "urlopen", _blocked),
    ):
        yield


def pairing_fixture() -> dict:
    return {
        "expires_in_seconds": 600,
        "code_length": 8,
        "polling_secret_bytes": 32,
        "verification_path": "/join/device",
    }


def search_fixture() -> dict:
    return {
        "items": [
            {
                "url": "https://www.tiktok.com/@example/video/1",
                "title": "Fixture result",
                "source": "tiktok",
                "keyword": "fixture keyword",
                "published": "2026-11-20T00:00:00.000Z",
                "score": 0,
                "views": None,
            }
        ],
        "errors": [],
    }


@dataclass
class _Pairing:
    code: str
    polling_secret: str
    label: str
    workspace: str | None = None
    user: str | None = None
    approved: bool = False
    consumed: bool = False


class FakeMachineAPI:
    """In-memory stand-in for /api/agent/v1 used by Phase 1 fixtures."""

    def __init__(self) -> None:
        self._pairings: dict[str, _Pairing] = {}
        self._tokens: dict[str, tuple[str, str]] = {}
        self._jobs: dict[str, dict] = {}
        self._counter = 0

    def start_pairing(self, label: str) -> _Pairing:
        self._counter += 1
        pairing = _Pairing(
            code=f"{self._counter:08d}",
            polling_secret=f"secret-{self._counter}",
            label=label,
        )
        self._pairings[pairing.polling_secret] = pairing
        return pairing

    def approve_pairing(self, code: str, *, workspace: str, user: str) -> _Pairing:
        for pairing in self._pairings.values():
            if pairing.code == code and not pairing.approved and not pairing.consumed:
                pairing.workspace = workspace
                pairing.user = user
                pairing.approved = True
                return pairing
        raise PermissionError("pairing code is invalid, expired, or already consumed")

    def exchange_token(self, polling_secret: str) -> str:
        pairing = self._pairings.get(polling_secret)
        if pairing is None or not pairing.approved or pairing.consumed:
            raise PermissionError("pairing cannot be exchanged")
        pairing.consumed = True
        token = f"token-{self._counter}"
        self._tokens[token] = (pairing.workspace, pairing.user)
        return token

    def claim(self, token: str, *, source: str) -> dict:
        if token not in self._tokens:
            raise PermissionError("device token is invalid or revoked")
        workspace, _user = self._tokens[token]
        self._counter += 1
        job = {
            "id": self._counter,
            "attempt_id": f"attempt-{self._counter}",
            "source": source,
            "workspace": workspace,
            "supported_sources": ["tiktok"],
        }
        self._jobs[token] = job
        return job

    def complete(self, token: str, job: dict, result: dict) -> dict:
        if token not in self._tokens or self._jobs.get(token) != job:
            raise PermissionError("device is not authorized for this attempt")
        return {"attempt_id": job["attempt_id"], "inserted": len(result["items"])}
