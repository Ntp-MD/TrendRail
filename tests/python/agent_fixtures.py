"""Offline fixtures and fake machine API for the customer device agent.

Test support only: no Supabase, no browser. ``FakeMachineAPI`` implements the shared wire
contract as an in-process transport, so the real client runs without a socket. The
``blocking_network`` guard makes any accidental outbound connection fail the test instead of
silently reaching a service.
"""

from __future__ import annotations

import hashlib
import json
import re
import socket
import time
import urllib.parse
import urllib.request
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from unittest.mock import patch

from backend.device_agent.protocol import (
    API,
    LIMITS,
    PROTOCOL_VERSION,
    SOURCE_READINESS_STATES,
    SUPPORTED_SOURCES,
)

COMPLETION_LIMIT_BYTES = LIMITS["completion_body_bytes"]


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
        "expires_in_seconds": LIMITS["pairing_expiry_seconds"],
        "code_length": 8,
        "verification_path": "/join/device",
    }


def search_fixture() -> dict:
    return {
        "items": [
            {
                "url": "https://www.tiktok.com/@example/video/1",
                "title": "Fixture result",
            }
        ],
        "errors": [],
    }


@dataclass
class _Pairing:
    code: str
    polling_secret: str
    label: str
    expires_at: float
    workspace: str | None = None
    user: str | None = None
    approved: bool = False
    consumed: bool = False


@dataclass
class _Device:
    device_id: str
    credential: str
    label: str
    workspace: str
    user: str
    expires_at: float
    paused: bool = False
    revoked: bool = False


@dataclass
class _Token:
    token: str
    device_id: str
    expires_at: float


@dataclass
class _Attempt:
    job_id: int
    attempt_id: str
    lease_until: float


@dataclass
class _QueuedJob:
    job_id: int
    source: str
    keyword: str
    mode: str
    max_age_days: int
    max_records: int
    deadline_seconds: float

    def envelope(self, attempt_id: str, lease_until: float) -> dict:
        return {
            "jobId": self.job_id,
            "attemptId": attempt_id,
            "protocolVersion": PROTOCOL_VERSION,
            "leaseUntil": _iso(lease_until),
            "source": self.source,
            "keyword": self.keyword,
            "mode": self.mode,
            "maxAgeDays": self.max_age_days,
            "maxRecords": self.max_records,
            "deadlineSeconds": self.deadline_seconds,
        }


def _iso(timestamp: float) -> str:
    return (
        time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(float(timestamp)))
        + f".{int((float(timestamp) % 1) * 1000):03d}Z"
    )


@dataclass
class _Response:
    status: int
    payload: object = None
    retry_after: float | None = None


class FakeMachineAPI:
    """In-memory stand-in for /api/agent/v1 that speaks the v1 wire contract."""

    def __init__(self, *, clock=None, lease_seconds: float | None = None) -> None:
        self._clock = clock or time.time
        self._lease_seconds = (
            float(lease_seconds)
            if lease_seconds is not None
            else float(LIMITS["claim_lease_seconds"])
        )
        self._pairings: dict[str, _Pairing] = {}
        self._devices: dict[str, _Device] = {}
        self._tokens: dict[str, _Token] = {}
        self._queue: list[_QueuedJob] = []
        self._claimed_jobs: dict[int, _QueuedJob] = {}
        self._attempts: dict[int, _Attempt] = {}
        self._job_status: dict[int, str] = {}
        self._receipts: dict[str, dict] = {}
        self._inserted_urls: set[str] = set()
        self._cancel_requests: set[int] = set()
        self._forced: dict[str, list[_Response]] = {}
        self._job_counter = 0
        self._pairing_counter = 0
        self._device_counter = 0
        self._attempt_counter = 0
        self._request_log: list[tuple[str, int]] = []
        self.source_reports: list[dict] = []
        self.heartbeats: list[dict] = []
        self.completed_items: list[dict] = []
        self.token_exchanges = 0
        self.claim_count = 0
        self.renew_count = 0
        self.completion_requests = 0
        self.cancel_acks: list[tuple[int, str]] = []

    # Fixture setup helpers --------------------------------------------------------------

    def now(self) -> float:
        return float(self._clock())

    def start_pairing(self, label: str) -> _Pairing:
        self._pairing_counter += 1
        pairing = _Pairing(
            code=f"{self._pairing_counter:08d}",
            polling_secret=f"poll-{self._pairing_counter}-{uuid.uuid4().hex[:12]}",
            label=str(label)[: LIMITS["max_label_chars"]],
            expires_at=self.now() + LIMITS["pairing_expiry_seconds"],
        )
        self._pairings[pairing.polling_secret] = pairing
        return pairing

    def approve_pairing(self, code: str, *, workspace: str, user: str) -> _Pairing:
        pairing = self._find_pairing(code)
        pairing.workspace = workspace
        pairing.user = user
        pairing.approved = True
        return pairing

    def _find_pairing(self, code: str) -> _Pairing:
        for pairing in self._pairings.values():
            if pairing.code == code and not pairing.consumed:
                if pairing.expires_at <= self.now():
                    raise PermissionError("pairing code is expired")
                return pairing
        raise PermissionError("pairing code is invalid, expired, or already consumed")

    def create_device(
        self, *, workspace: str = "ws-1", user: str = "user-1", label: str = "Office PC"
    ) -> dict:
        pairing = self.start_pairing(label)
        self.approve_pairing(pairing.code, workspace=workspace, user=user)
        return self._exchange_pairing(pairing)

    def device_for(self, credential_or_id: str) -> _Device | None:
        for device in self._devices.values():
            if device.credential == credential_or_id or device.device_id == credential_or_id:
                return device
        return None

    def set_paused(self, device: _Device, paused: bool) -> None:
        device.paused = bool(paused)

    def revoke_device(self, device: _Device) -> None:
        device.revoked = True

    def queue_job(
        self,
        *,
        source: str = "tiktok",
        keyword: str = "fixture keyword",
        mode: str = "public",
        max_age_days: int = 0,
        max_records: int = LIMITS["max_records"],
        deadline_seconds: float = LIMITS["collection_deadline_seconds"],
    ) -> _QueuedJob:
        self._job_counter += 1
        job = _QueuedJob(
            job_id=self._job_counter,
            source=source,
            keyword=keyword,
            mode=mode,
            max_age_days=max_age_days,
            max_records=max_records,
            deadline_seconds=deadline_seconds,
        )
        self._queue.append(job)
        self._job_status[job.job_id] = "queued"
        return job

    def request_cancel(self, job_id: int) -> None:
        self._cancel_requests.add(int(job_id))

    def force_status(
        self,
        endpoint: str,
        status: int,
        *,
        error: str | None = None,
        retry_after: float | None = None,
        count: int = 1,
    ) -> None:
        """Force the next ``count`` responses for one endpoint name ("claim", "renew", ...)."""
        key = endpoint if endpoint in API else endpoint
        queued = self._forced.setdefault(key, [])
        for _ in range(max(1, int(count))):
            payload = {"error": error} if error else None
            queued.append(_Response(status=status, payload=payload, retry_after=retry_after))

    def last_inserted_urls(self) -> set[str]:
        return set(self._inserted_urls)

    def forced_remaining(self, endpoint: str) -> int:
        return len(self._forced.get(endpoint, []))

    def job_status(self, job_id: int) -> str:
        return self._job_status.get(int(job_id), "unknown")

    # Transport entry point --------------------------------------------------------------

    def request(self, method: str, url: str, headers: dict, body: bytes, timeout: float = 30):
        """Transport-compatible request handler: returns (status, headers, body_bytes)."""
        _ = timeout
        path = urllib.parse.urlparse(str(url)).path
        name = self._endpoint_name(path)
        normalized_headers = {str(key).lower(): str(value) for key, value in headers.items()}
        forced = self._forced.get(name) or self._forced.get("*")
        if forced:
            forced_response = forced.pop(0)
            return self._respond(forced_response)
        try:
            payload = json.loads(body.decode("utf-8")) if body else {}
        except (UnicodeDecodeError, json.JSONDecodeError):
            payload = None
        if not isinstance(payload, dict):
            return self._respond(_Response(422, {"error": "invalid_body"}))
        status, response_payload, retry_after = self._route(name, normalized_headers, payload, body)
        response = _Response(status, response_payload, retry_after)
        self._request_log.append((name, status))
        return self._respond(response)

    def _respond(self, response: _Response) -> tuple[int, dict, bytes]:
        headers = {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
        }
        if response.retry_after is not None:
            headers["Retry-After"] = str(int(response.retry_after))
        if response.status == 204 or response.payload is None:
            return response.status, headers, b""
        return (
            response.status,
            headers,
            json.dumps(response.payload, separators=(",", ":")).encode("utf-8"),
        )

    @staticmethod
    def _endpoint_name(path: str) -> str:
        for name, value in API.items():
            if path == value:
                return name
        return path

    # Routing ----------------------------------------------------------------------------

    def _route(
        self, name: str, headers: dict, payload: dict, raw_body: bytes
    ) -> tuple[int, object, float | None]:
        routes = {
            "pairing_start": self._handle_pairing_start,
            "pairing_token": self._handle_pairing_token,
            "token": self._handle_token,
            "heartbeat": self._handle_heartbeat,
            "source_ready": self._handle_sources,
            "claim": self._handle_claim,
            "renew": self._handle_renew,
            "cancel_ack": self._handle_cancel_ack,
            "complete": self._handle_complete,
        }
        handler = routes.get(name)
        if handler is None:
            return 404, {"error": "not_found"}, None
        if name in ("pairing_start", "pairing_token", "token"):
            return handler(headers, payload, raw_body)
        device, error = self._authenticate(headers)
        if error is not None:
            return error
        return handler(device, payload, raw_body)

    def _authenticate(self, headers: dict) -> tuple[_Device | None, tuple | None]:
        authorization = headers.get("authorization", "")
        if not authorization.lower().startswith("bearer "):
            return None, (401, {"error": "missing_token"}, None)
        token_value = authorization[7:].strip()
        token = self._tokens.get(token_value)
        if token is None or token.expires_at <= self.now():
            return None, (401, {"error": "invalid_token"}, None)
        device = next(
            (dev for dev in self._devices.values() if dev.device_id == token.device_id), None
        )
        if device is None or device.revoked:
            return None, (403, {"error": "revoked_device"}, None)
        return device, None

    def _handle_pairing_start(self, headers: dict, payload: dict, raw_body: bytes):
        _ = (headers, raw_body)
        label = payload.get("label")
        if not isinstance(label, str) or not label.strip():
            return 422, {"error": "invalid_pairing_request"}, None
        pairing = self.start_pairing(label)
        return (
            200,
            {
                "code": pairing.code,
                "pollingSecret": pairing.polling_secret,
                "expiresAt": _iso(pairing.expires_at),
                "expiresInSeconds": LIMITS["pairing_expiry_seconds"],
                "verificationPath": pairing_fixture()["verification_path"],
            },
            None,
        )

    def _exchange_pairing(self, pairing: _Pairing) -> dict:
        if pairing.consumed or not pairing.approved:
            raise PermissionError("pairing cannot be exchanged")
        if pairing.expires_at <= self.now():
            raise PermissionError("pairing is expired")
        pairing.consumed = True
        self._device_counter += 1
        device = _Device(
            device_id=f"device-{self._device_counter}",
            credential=f"cred-{self._device_counter}-{uuid.uuid4().hex[:8]}",
            label=pairing.label,
            workspace=pairing.workspace or "",
            user=pairing.user or "",
            expires_at=self.now() + LIMITS["device_credential_ttl_days"] * 86400,
        )
        self._devices[device.device_id] = device
        return {
            "deviceId": device.device_id,
            "credential": device.credential,
            "credentialExpiresAt": _iso(device.expires_at),
            "expiresInSeconds": LIMITS["device_credential_ttl_days"] * 86400,
            "protocolVersion": PROTOCOL_VERSION,
        }

    def _handle_pairing_token(self, headers: dict, payload: dict, raw_body: bytes):
        _ = (headers, raw_body)
        secret = payload.get("pollingSecret")
        if not isinstance(secret, str):
            return 401, {"error": "invalid_pairing_secret"}, None
        pairing = self._pairings.get(secret)
        if pairing is None:
            return 401, {"error": "invalid_pairing_secret"}, None
        try:
            return 200, self._exchange_pairing(pairing), None
        except PermissionError:
            return 401, {"error": "invalid_pairing_secret"}, None

    def _handle_token(self, headers: dict, payload: dict, raw_body: bytes):
        _ = (headers, raw_body)
        device = self.device_for(str(payload.get("deviceId", "")))
        if device is None or device.credential != payload.get("credential"):
            return 401, {"error": "invalid_credential"}, None
        if device.expires_at <= self.now() or device.revoked:
            return 401, {"error": "invalid_credential"}, None
        self.token_exchanges += 1
        token_value = f"tok-{uuid.uuid4().hex}"
        token = _Token(
            token=token_value,
            device_id=device.device_id,
            expires_at=self.now() + LIMITS["access_token_ttl_seconds"],
        )
        self._tokens[token_value] = token
        return (
            200,
            {
                "token": token.token,
                "expiresAt": _iso(token.expires_at),
                "expiresInSeconds": LIMITS["access_token_ttl_seconds"],
            },
            None,
        )

    def _handle_heartbeat(self, device: _Device, payload: dict, raw_body: bytes):
        _ = raw_body
        self.heartbeats.append({"deviceId": device.device_id, **payload})
        return (
            200,
            {
                "ok": True,
                "at": _iso(self.now()),
                "paused": device.paused,
                "protocolVersion": PROTOCOL_VERSION,
            },
            None,
        )

    def _handle_sources(self, device: _Device, payload: dict, raw_body: bytes):
        _ = raw_body
        source = payload.get("source")
        state = payload.get("state")
        if source not in SUPPORTED_SOURCES or state not in SOURCE_READINESS_STATES:
            return 422, {"error": "invalid_source_state"}, None
        self.source_reports.append({"deviceId": device.device_id, **payload})
        return 200, {"ok": True}, None

    def _handle_claim(self, device: _Device, payload: dict, raw_body: bytes):
        _ = (payload, raw_body)
        self.claim_count += 1
        if device.paused or not self._queue:
            return 204, None, None
        job = self._queue.pop(0)
        self._attempt_counter += 1
        attempt = _Attempt(
            job_id=job.job_id,
            attempt_id=f"attempt-{job.job_id}-{self._attempt_counter}",
            lease_until=self.now() + self._lease_seconds,
        )
        self._attempts[job.job_id] = attempt
        self._claimed_jobs[job.job_id] = job
        self._job_status[job.job_id] = "running"
        return 200, {"job": job.envelope(attempt.attempt_id, attempt.lease_until)}, None

    def _handle_renew(self, device: _Device, payload: dict, raw_body: bytes):
        _ = (device, raw_body)
        self.renew_count += 1
        job_id = payload.get("jobId")
        attempt_id = payload.get("attemptId")
        attempt = self._attempts.get(int(job_id)) if isinstance(job_id, int) else None
        if attempt is None or attempt.attempt_id != attempt_id:
            return 409, {"error": "attempt_conflict"}, None
        attempt.lease_until = self.now() + self._lease_seconds
        return (
            200,
            {
                "leaseUntil": _iso(attempt.lease_until),
                "cancelRequested": int(job_id) in self._cancel_requests,
            },
            None,
        )

    def _handle_cancel_ack(self, device: _Device, payload: dict, raw_body: bytes):
        _ = (device, raw_body)
        job_id = payload.get("jobId")
        attempt_id = payload.get("attemptId")
        attempt = self._attempts.get(int(job_id)) if isinstance(job_id, int) else None
        if attempt is None or attempt.attempt_id != attempt_id:
            return 409, {"error": "attempt_conflict"}, None
        if int(job_id) not in self._cancel_requests:
            return 409, {"error": "attempt_conflict"}, None
        self.cancel_acks.append((int(job_id), str(attempt_id)))
        self._job_status[int(job_id)] = "cancelled"
        return 200, {"ok": True}, None

    def _handle_complete(self, device: _Device, payload: dict, raw_body: bytes):
        _ = device
        self.completion_requests += 1
        job_id = payload.get("jobId")
        attempt_id = payload.get("attemptId")
        receipt_id = payload.get("receiptId")
        raw_items = payload.get("items")
        attempt = self._attempts.get(int(job_id)) if isinstance(job_id, int) else None
        if attempt is None or attempt.attempt_id != attempt_id:
            return 409, {"error": "attempt_conflict"}, None
        if not isinstance(receipt_id, str) or not receipt_id:
            return 422, {"error": "invalid_item"}, None
        job = self._job(job_id)
        if job is None:
            return 422, {"error": "invalid_item"}, None
        if not isinstance(raw_items, list) or len(_json_bytes(raw_items)) > COMPLETION_LIMIT_BYTES:
            return 413, {"error": "payload_too_large"}, None
        normalized = normalize_completion_items(job.source, raw_items)
        if normalized is None:
            return 422, {"error": "invalid_item"}, None
        digest = _digest(normalized)
        existing = self._receipts.get(receipt_id)
        if existing is not None:
            if existing["digest"] != digest:
                return 409, {"error": "conflict"}, None
            return (
                200,
                {
                    "receiptId": receipt_id,
                    "inserted": existing["inserted"],
                    "replay": True,
                },
                None,
            )
        inserted = len(normalized)
        self._receipts[receipt_id] = {
            "digest": digest,
            "inserted": inserted,
            "jobId": int(job_id),
        }
        self._inserted_urls |= {item["url"] for item in normalized}
        self.completed_items.extend(normalized)
        self._job_status[int(job_id)] = "done"
        return (
            200,
            {"receiptId": receipt_id, "inserted": inserted, "replay": False},
            None,
        )

    def _job(self, job_id) -> _QueuedJob | None:
        if not isinstance(job_id, int):
            return None
        claimed = self._claimed_jobs.get(job_id)
        if claimed is not None:
            return claimed
        for job in self._queue:
            if job.job_id == job_id:
                return job
        return None


def _json_bytes(value: object) -> bytes:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=True).encode("utf-8")


def _bounded(value: object, limit: int) -> str:
    return value[:limit] if isinstance(value, str) else ""


def _integer(value: object):
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return float("nan")
    if isinstance(value, (int, float)):
        parsed = value
    else:
        try:
            parsed = float(value)
        except (TypeError, ValueError):
            return float("nan")
    if float(parsed) != int(parsed) or parsed < 0:
        return float("nan")
    return int(parsed)


def normalize_completion_items(source: str, raw_items: list) -> list[dict] | None:
    """Mirror the server's bounded completion normalization for fixture parity."""
    from backend.device_agent.protocol import SOURCE_URL_PREFIXES

    if source not in SUPPORTED_SOURCES:
        return None
    if len(raw_items) > LIMITS["max_records"]:
        return None
    prefixes = SOURCE_URL_PREFIXES.get(source, ())
    prepared: list[dict] = []
    seen: set[str] = set()
    executable = re.compile(r"<\s*script|javascript:|data:text/html", re.IGNORECASE)
    for raw in raw_items:
        if not isinstance(raw, dict):
            return None
        url = _bounded(raw.get("url"), 2048)
        if not url.startswith("https://") or not any(url.startswith(p) for p in prefixes):
            return None
        title = _bounded(raw.get("title"), 500)
        body = _bounded(raw.get("body"), 2000)
        author = _bounded(raw.get("author"), 200)
        if executable.search(title) or executable.search(body) or executable.search(author):
            return None
        score = _integer(raw.get("score"))
        views = _integer(raw.get("views"))
        if score != score or views != views:  # NaN means the server rejects the item
            return None
        metric = raw.get("metric") if raw.get("metric") in ("views", "plays", "likes") else None
        published = raw.get("published")
        if not (isinstance(published, str) and re.match(r"^\d{4}-\d{2}-\d{2}T", published)):
            published = None
        if url in seen:
            continue
        seen.add(url)
        item = {"url": url, "title": title}
        if body:
            item["body"] = body
        if author:
            item["author"] = author
        if score is not None:
            item["score"] = score
        if views is not None:
            item["views"] = views
        if metric:
            item["metric"] = metric
        if published:
            item["published"] = published
        prepared.append(item)
    return prepared


def _digest(items: list) -> str:
    normalized = [
        {
            "url": item["url"],
            "title": item.get("title") or "",
            "body": item.get("body") or "",
            "author": item.get("author") or "",
            "score": item.get("score") or 0,
            "views": item.get("views"),
            "metric": item.get("metric"),
            "published": item.get("published"),
        }
        for item in items
    ]
    normalized.sort(key=lambda entry: entry["url"])
    canonical = json.dumps(normalized, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
