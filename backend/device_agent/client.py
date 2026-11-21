"""Outbound machine API client for the customer device agent.

Every call is an explicit POST JSON request to the configured TrendRail origin. HTTP is
injected through ``request`` so tests never open a socket. The client never retries and
never places a token, credential, or polling secret in a URL or an exception message.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Callable, Mapping

from backend.device_agent.protocol import (
    API,
    LIMITS,
    PROTOCOL_VERSION,
    SOURCE_READINESS_STATES,
    SUPPORTED_SOURCES,
)

AGENT_APP_VERSION = "1.0.0"
POST_TIMEOUT_SECONDS = 30
_RESPONSE_LIMIT_BYTES = LIMITS["completion_body_bytes"] + 4096
_ERROR_CODE_RE = re.compile(r"^[a-z0-9_]{1,64}$")
_MAX_ITEM_URL_CHARS = 2048
_MAX_ITEM_TITLE_CHARS = 500
_MAX_ITEM_BODY_CHARS = 2000
_MAX_ITEM_AUTHOR_CHARS = 200
_METRICS = frozenset({"views", "plays", "likes"})
_EXECUTABLE_RE = re.compile(r"<\s*script|javascript:|data:text/html", re.IGNORECASE)
_PUBLISHED_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T")

RequestFn = Callable[
    [str, str, dict, bytes, float],
    tuple[int, Mapping, bytes],
]


class AgentError(Exception):
    """Base class for typed machine API failures. Messages contain no secrets."""

    status: int | None = None
    code: str | None = None

    def __init__(self, message: str, *, status: int | None = None, code: str | None = None):
        super().__init__(message)
        if status is not None:
            self.status = status
        if code is not None:
            self.code = code


class Unauthorized(AgentError):
    status = 401


class Forbidden(AgentError):
    status = 403


class Conflict(AgentError):
    status = 409


class TooLarge(AgentError):
    status = 413


class InvalidRequest(AgentError):
    status = 422


class RateLimited(AgentError):
    status = 429

    def __init__(self, message: str, *, retry_after: float = 1.0, code: str | None = None):
        super().__init__(message, code=code)
        self.retry_after = retry_after


class Transient(AgentError):
    """Network failure, timeout, or 5xx response. Safe to retry with backoff."""


class ProtocolError(AgentError):
    """The server answered a success status with a body the contract does not allow."""


@dataclass(frozen=True)
class PairingStart:
    code: str
    polling_secret: str
    expires_at: str | int | float | None
    expires_in_seconds: float
    verification_path: str


@dataclass(frozen=True)
class DeviceCredential:
    device_id: str
    credential: str
    credential_expires_at: str | int | float | None
    expires_in_seconds: float
    protocol_version: int


@dataclass(frozen=True)
class AccessToken:
    token: str
    expires_at: str | int | float | None
    expires_in_seconds: float


@dataclass(frozen=True)
class HeartbeatResult:
    ok: bool
    at: str | int | float | None
    paused: bool
    protocol_version: int


@dataclass(frozen=True)
class Job:
    job_id: int
    attempt_id: str
    protocol_version: int
    lease_until: str | int | float | None
    source: str
    keyword: str
    mode: str
    max_age_days: int
    max_records: int
    deadline_seconds: float

    def as_payload(self) -> dict:
        return {
            "jobId": self.job_id,
            "attemptId": self.attempt_id,
            "protocolVersion": self.protocol_version,
            "leaseUntil": self.lease_until,
            "source": self.source,
            "keyword": self.keyword,
            "mode": self.mode,
            "maxAgeDays": self.max_age_days,
            "maxRecords": self.max_records,
            "deadlineSeconds": self.deadline_seconds,
        }


@dataclass(frozen=True)
class RenewResult:
    lease_until: str | int | float | None
    cancel_requested: bool


@dataclass(frozen=True)
class CompleteResult:
    receipt_id: str
    inserted: int
    replay: bool


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    result = float(value)
    if result != result or result in (float("inf"), float("-inf")):
        return None
    return result


def _required_str(payload: dict, key: str) -> str:
    value = payload.get(key)
    if not isinstance(value, str) or not value:
        raise ProtocolError(f"machine response is missing {key}")
    return value


def _error_code(raw: bytes) -> str | None:
    try:
        payload = json.loads(raw.decode("utf-8", "strict"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    code = payload.get("error")
    if isinstance(code, str) and _ERROR_CODE_RE.match(code):
        return code
    return None


def _retry_after(headers: Mapping) -> float:
    value = None
    getter = getattr(headers, "get", None)
    if callable(getter):
        value = getter("Retry-After")
        if value is None:
            value = getter("retry-after")
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return 1.0
    return min(max(seconds, 0.0), 3600.0)


def _bounded_text(value: object, limit: int) -> str:
    return value[:limit] if isinstance(value, str) else ""


def _count(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        return None
    return value


def prepare_completion_items(items: list[dict]) -> list[dict]:
    """Normalize one completion payload the way the server validates it.

    Optional bounded fields are kept so fbads/ttads rows retain body, author, and score.
    Invalid optional values are omitted; a missing or unusable url is a hard error.
    Deterministic key order keeps a persisted receipt byte-identical on replay.
    """
    prepared: list[dict] = []
    seen: set[str] = set()
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("completion item must be an object")
        url = item.get("url")
        if not isinstance(url, str) or not url or len(url) > _MAX_ITEM_URL_CHARS:
            raise ValueError("completion item url is required and bounded")
        if url in seen:
            continue
        seen.add(url)
        identifier = {"url": url, "title": _bounded_text(item.get("title"), _MAX_ITEM_TITLE_CHARS)}
        if _EXECUTABLE_RE.search(identifier["title"]):
            identifier["title"] = ""
        for field_name, limit in (
            ("body", _MAX_ITEM_BODY_CHARS),
            ("author", _MAX_ITEM_AUTHOR_CHARS),
        ):
            text = _bounded_text(item.get(field_name), limit)
            if text and not _EXECUTABLE_RE.search(text):
                identifier[field_name] = text
        score = _count(item.get("score"))
        if score is not None:
            identifier["score"] = score
        views = _count(item.get("views"))
        if views is not None:
            identifier["views"] = views
        metric = item.get("metric")
        if isinstance(metric, str) and metric in _METRICS:
            identifier["metric"] = metric
        published = item.get("published")
        if isinstance(published, str) and len(published) <= 64 and _PUBLISHED_RE.match(published):
            identifier["published"] = published
        prepared.append(identifier)
    if len(prepared) > LIMITS["max_records"]:
        raise TooLarge("completion item count exceeds the protocol limit")
    return prepared


def _urllib_transport(
    method: str, url: str, headers: dict, body: bytes, timeout: float
) -> tuple[int, Mapping, bytes]:
    """Default network transport. Reads a bounded response body and never retries."""
    request = urllib.request.Request(url, data=body if method != "GET" else None, method=method)
    for name, value in headers.items():
        request.add_header(name, value)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = int(getattr(response, "status", 0) or response.getcode())
            payload = response.read(_RESPONSE_LIMIT_BYTES)
            return status, response.headers, payload
    except urllib.error.HTTPError as exc:
        payload = exc.read(_RESPONSE_LIMIT_BYTES)
        return int(exc.code), exc.headers, payload
    except (TimeoutError, OSError, urllib.error.URLError) as exc:
        raise Transient(f"network request failed: {type(exc).__name__}") from None


class AgentClient:
    """Bounded, typed client for the versioned machine API."""

    def __init__(
        self,
        origin: str,
        *,
        request: RequestFn | None = None,
        timeout: float = POST_TIMEOUT_SECONDS,
    ) -> None:
        normalized = str(origin).strip().rstrip("/")
        if not normalized:
            raise ValueError("machine origin is required")
        self.origin = normalized
        self._request = request or _urllib_transport
        self._timeout = float(timeout)
        self._token: str | None = None

    @property
    def token(self) -> str | None:
        return self._token

    def set_token(self, token: str | None) -> None:
        self._token = token or None

    def __repr__(self) -> str:
        return f"AgentClient(origin={self.origin!r}, token={'set' if self._token else 'none'})"

    def _post(self, path: str, payload: dict, *, authenticated: bool, allow_204: bool = False):
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": f"TrendRailAgent/{AGENT_APP_VERSION}",
        }
        if authenticated:
            if not self._token:
                raise Unauthorized("no access token is available")
            headers["Authorization"] = f"Bearer {self._token}"
        body = json.dumps(payload, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
        if len(body) > LIMITS["completion_body_bytes"]:
            raise TooLarge("request body exceeds the protocol limit")
        url = self.origin + path
        try:
            status, response_headers, raw = self._request("POST", url, headers, body, self._timeout)
        except (TimeoutError, OSError) as exc:
            raise Transient(f"network request failed: {type(exc).__name__}") from None
        raw = bytes(raw or b"")
        if len(raw) > _RESPONSE_LIMIT_BYTES:
            raise ProtocolError("machine response exceeded the protocol size limit")
        if status == 204:
            if allow_204:
                return None
            raise ProtocolError("unexpected empty machine response")
        if status >= 500:
            raise Transient(f"machine server responded with {status}", status=status)
        if status == 429:
            raise RateLimited(
                "machine server asked the agent to slow down",
                retry_after=_retry_after(response_headers),
            )
        if status in (401, 403, 409, 413, 422):
            code = _error_code(raw)
            error_type = {
                401: Unauthorized,
                403: Forbidden,
                409: Conflict,
                413: TooLarge,
                422: InvalidRequest,
            }[status]
            raise error_type("machine request was rejected", code=code)
        if status != 200:
            raise ProtocolError(f"unexpected machine HTTP status {status}")
        try:
            payload = json.loads(raw.decode("utf-8", "strict"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ProtocolError("machine response was not valid JSON") from None
        if not isinstance(payload, dict):
            raise ProtocolError("machine response was not a JSON object")
        return payload

    # Pairing -------------------------------------------------------------------------------

    def start_pairing(self, label: str) -> PairingStart:
        label = str(label).strip()
        if not label:
            raise ValueError("device label is required")
        label = label[: LIMITS["max_label_chars"]]
        payload = self._post(API["pairing_start"], {"label": label}, authenticated=False)
        code = _required_str(payload, "code")
        secret = _required_str(payload, "pollingSecret")
        if not re.fullmatch(r"\d{8}", code):
            raise ProtocolError("pairing code is not eight digits")
        expires_in = _number(payload.get("expiresInSeconds"))
        if expires_in is None or expires_in <= 0:
            raise ProtocolError("pairing expiresInSeconds is invalid")
        verification_path = _required_str(payload, "verificationPath")
        expires_at = payload.get("expiresAt")
        if expires_at is not None and not isinstance(expires_at, (str, int, float)):
            raise ProtocolError("pairing expiresAt is invalid")
        return PairingStart(
            code=code,
            polling_secret=secret,
            expires_at=expires_at,
            expires_in_seconds=expires_in,
            verification_path=verification_path,
        )

    def exchange_pairing(self, polling_secret: str) -> DeviceCredential:
        if not isinstance(polling_secret, str) or not polling_secret:
            raise Unauthorized("no pairing secret is available")
        payload = self._post(
            API["pairing_token"],
            {"pollingSecret": polling_secret},
            authenticated=False,
        )
        device_id = _required_str(payload, "deviceId")
        credential = _required_str(payload, "credential")
        expires_in = _number(payload.get("expiresInSeconds"))
        protocol_version = payload.get("protocolVersion")
        if expires_in is None or expires_in <= 0:
            raise ProtocolError("pairing token expiresInSeconds is invalid")
        if protocol_version != PROTOCOL_VERSION:
            raise ProtocolError("pairing token protocol version is incompatible")
        expires_at = payload.get("credentialExpiresAt")
        if expires_at is not None and not isinstance(expires_at, (str, int, float)):
            raise ProtocolError("device credential expiry is invalid")
        return DeviceCredential(
            device_id=device_id,
            credential=credential,
            credential_expires_at=expires_at,
            expires_in_seconds=expires_in,
            protocol_version=protocol_version,
        )

    # Tokens and health ---------------------------------------------------------------------

    def exchange_token(self, device_id: str, credential: str) -> AccessToken:
        payload = self._post(
            API["token"],
            {"deviceId": device_id, "credential": credential},
            authenticated=False,
        )
        token = _required_str(payload, "token")
        expires_in = _number(payload.get("expiresInSeconds"))
        if expires_in is None or expires_in <= 0:
            raise ProtocolError("access token expiresInSeconds is invalid")
        expires_at = payload.get("expiresAt")
        if expires_at is not None and not isinstance(expires_at, (str, int, float)):
            raise ProtocolError("access token expiry is invalid")
        return AccessToken(
            token=token,
            expires_at=expires_at,
            expires_in_seconds=expires_in,
        )

    def heartbeat(self, app_version: str, capabilities: dict | None = None) -> HeartbeatResult:
        body: dict = {"appVersion": str(app_version)}
        if capabilities is not None:
            body["capabilities"] = dict(capabilities)
        payload = self._post(API["heartbeat"], body, authenticated=True)
        if payload.get("ok") is not True:
            raise ProtocolError("heartbeat response was not acknowledged")
        if payload.get("paused") is not None and not isinstance(payload.get("paused"), bool):
            raise ProtocolError("heartbeat paused flag is invalid")
        protocol_version = payload.get("protocolVersion", PROTOCOL_VERSION)
        if protocol_version != PROTOCOL_VERSION:
            raise ProtocolError("heartbeat protocol version is incompatible")
        return HeartbeatResult(
            ok=True,
            at=payload.get("at"),
            paused=bool(payload.get("paused", False)),
            protocol_version=protocol_version,
        )

    def report_source(
        self,
        source: str,
        state: str,
        reason: str | None = None,
        verified_at: str | int | float | None = None,
    ) -> None:
        if source not in SUPPORTED_SOURCES:
            raise ValueError(f"unsupported source: {source}")
        if state not in SOURCE_READINESS_STATES:
            raise ValueError(f"unsupported source state: {state}")
        reason_code = str(reason or "")[: LIMITS["max_source_reason_chars"]]
        body = {"source": source, "state": state, "reasonCode": reason_code}
        if verified_at is not None:
            body["verifiedAt"] = verified_at
        payload = self._post(API["source_ready"], body, authenticated=True)
        if payload.get("ok") is False:
            raise ProtocolError("source report was not acknowledged")

    # Work ----------------------------------------------------------------------------------

    def claim(self) -> Job | None:
        payload = self._post(API["claim"], {}, authenticated=True, allow_204=True)
        if payload is None:
            return None
        job = payload.get("job")
        if not isinstance(job, dict):
            raise ProtocolError("claim response has no job envelope")
        return self._job_from(job)

    @staticmethod
    def _job_from(job: dict) -> Job:
        protocol_version = job.get("protocolVersion")
        if protocol_version != PROTOCOL_VERSION:
            raise ProtocolError("claimed job protocol version is incompatible")
        job_id = job.get("jobId")
        if isinstance(job_id, bool) or not isinstance(job_id, int) or job_id <= 0:
            raise ProtocolError("claimed job identifier is invalid")
        attempt_id = _required_str(job, "attemptId")
        source = _required_str(job, "source")
        if source not in SUPPORTED_SOURCES:
            raise ProtocolError("claimed job source is unsupported")
        keyword = job.get("keyword")
        if not isinstance(keyword, str) or not keyword.strip():
            raise ProtocolError("claimed job keyword is invalid")
        if len(keyword) > LIMITS["max_keyword_chars"]:
            raise ProtocolError("claimed job keyword is too long")
        max_records = job.get("maxRecords")
        if isinstance(max_records, bool) or not isinstance(max_records, int):
            raise ProtocolError("claimed job maxRecords is invalid")
        if not 1 <= max_records <= LIMITS["max_records"]:
            raise ProtocolError("claimed job maxRecords is outside the protocol limit")
        deadline = _number(job.get("deadlineSeconds"))
        if deadline is None or deadline <= 0 or deadline > LIMITS["collection_deadline_seconds"]:
            raise ProtocolError("claimed job deadlineSeconds is outside the protocol limit")
        max_age_days = job.get("maxAgeDays", 0)
        if isinstance(max_age_days, bool) or not isinstance(max_age_days, int) or max_age_days < 0:
            raise ProtocolError("claimed job maxAgeDays is invalid")
        mode = job.get("mode", "public")
        if not isinstance(mode, str) or not mode or len(mode) > 32:
            raise ProtocolError("claimed job mode is invalid")
        lease_until = job.get("leaseUntil")
        if not isinstance(lease_until, (str, int, float)):
            raise ProtocolError("claimed job leaseUntil is invalid")
        return Job(
            job_id=job_id,
            attempt_id=attempt_id,
            protocol_version=protocol_version,
            lease_until=lease_until,
            source=source,
            keyword=keyword,
            mode=mode,
            max_age_days=max_age_days,
            max_records=max_records,
            deadline_seconds=deadline,
        )

    def renew(self, job_id: int, attempt_id: str, progress: int | None = None) -> RenewResult:
        body: dict = {"jobId": int(job_id), "attemptId": str(attempt_id)}
        if progress is not None:
            if isinstance(progress, bool) or not isinstance(progress, int) or progress < 0:
                raise ValueError("renew progress must be a non-negative integer")
            body["progress"] = progress
        payload = self._post(API["renew"], body, authenticated=True)
        lease_until = payload.get("leaseUntil")
        if not isinstance(lease_until, (str, int, float)):
            raise ProtocolError("renew response leaseUntil is invalid")
        cancel_requested = payload.get("cancelRequested", False)
        if not isinstance(cancel_requested, bool):
            raise ProtocolError("renew response cancelRequested is invalid")
        return RenewResult(lease_until=lease_until, cancel_requested=cancel_requested)

    def prepare_items(self, items: list[dict]) -> list[dict]:
        """Public normalizer so the runner can persist exactly what it will upload."""
        return prepare_completion_items(items)

    def cancel_ack(self, job_id: int, attempt_id: str) -> None:
        """Confirm that the attempt stopped after a cancellation request."""
        payload = self._post(
            API["cancel_ack"],
            {"jobId": int(job_id), "attemptId": str(attempt_id)},
            authenticated=True,
        )
        if payload.get("ok") is not True:
            raise ProtocolError("cancel acknowledgement was not accepted")

    def complete(
        self,
        job_id: int,
        attempt_id: str,
        receipt_id: str,
        items: list[dict],
    ) -> CompleteResult:
        if not isinstance(receipt_id, str) or not receipt_id:
            raise ValueError("completion receipt identifier is required")
        if len(receipt_id) > 128 or not re.fullmatch(r"[A-Za-z0-9._:-]+", receipt_id):
            raise ValueError("completion receipt identifier is invalid")
        clean_items = prepare_completion_items(items)
        body = {
            "jobId": int(job_id),
            "attemptId": str(attempt_id),
            "receiptId": receipt_id,
            "items": clean_items,
        }
        encoded = json.dumps(body, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
        if len(encoded) > LIMITS["completion_body_bytes"]:
            raise TooLarge("completion body exceeds the protocol limit")
        payload = self._post(API["complete"], body, authenticated=True)
        returned_receipt = _required_str(payload, "receiptId")
        if returned_receipt != receipt_id:
            raise ProtocolError("completion receipt mismatch")
        inserted = payload.get("inserted")
        if isinstance(inserted, bool) or not isinstance(inserted, int) or inserted < 0:
            raise ProtocolError("completion inserted count is invalid")
        replay = payload.get("replay", False)
        if not isinstance(replay, bool):
            raise ProtocolError("completion replay flag is invalid")
        return CompleteResult(receipt_id=returned_receipt, inserted=inserted, replay=replay)
