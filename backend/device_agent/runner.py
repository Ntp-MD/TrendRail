"""Agent runner state machine.

One AgentRunner owns the access token, the heartbeat loop, claim polling, one supervised
collection attempt at a time, lease renewal, and idempotent completion upload. All clocks,
sleeps, HTTP, and the collection subprocess are injectable so tests are instant and never
touch the network or a browser.
"""

from __future__ import annotations

import json
import os
import random
import threading
import time
import uuid
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Callable, TypeVar

from backend.device_agent import client as agent_client
from backend.device_agent import supervisor
from backend.device_agent.client import AGENT_APP_VERSION, Job
from backend.device_agent.config import AgentConfig
from backend.device_agent.logging import AgentLogger, NullLogger
from backend.device_agent.pairing import PairingPrompt, pair_device
from backend.device_agent.protocol import (
    LIMITS,
    PROTOCOL_VERSION,
    SUPPORTED_SOURCES,
    item_url_allowed,
    parse_timestamp_seconds,
)
from backend.device_agent.state import Credential, CredentialStateError, CredentialStore

PENDING_FILE_NAME = "pending-completion.json"
TOKEN_SAFETY_MARGIN_SECONDS = 30.0
DEFAULT_LEASE_SAFETY_MARGIN_SECONDS = 2.0
COLLECT_POLL_SECONDS = 0.01
COLLECT_STOP_GRACE_SECONDS = 10.0

RunnerPhase = str

T = TypeVar("T")


@dataclass(frozen=True)
class RunnerState:
    """Immutable snapshot for the local control window."""

    phase: RunnerPhase
    paired: bool
    connected: bool
    paused: bool
    needs_repair: bool
    collecting: bool
    device_id: str
    device_label: str
    origin: str
    app_version: str
    sources: dict
    current_job: dict | None
    last_error: str | None
    last_heartbeat_at: float | None
    pending_receipt: bool


@dataclass
class _JobSession:
    job: Job
    deadline: float
    cancel_event: threading.Event = field(default_factory=threading.Event)
    cancel_requested: bool = False
    lease_lost: bool = False
    aborted: bool = False
    stopped_by_user: bool = False
    result: supervisor.CollectionResult | None = None

    def should_cancel(self) -> bool:
        return (
            self.cancel_event.is_set() or self.cancel_requested or self.lease_lost or self.aborted
        )


class PendingCompletionStore:
    """The exact completion payload is written locally before upload and replayed verbatim."""

    def __init__(self, data_dir: Path | str) -> None:
        self.path = Path(data_dir) / PENDING_FILE_NAME

    def save(self, origin: str, device_id: str, payload: dict) -> None:
        body = {
            "version": 1,
            "origin": origin,
            "deviceId": device_id,
            "jobId": payload["jobId"],
            "attemptId": payload["attemptId"],
            "receiptId": payload["receiptId"],
            "items": payload["items"],
        }
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        try:
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            try:
                os.write(fd, json.dumps(body, separators=(",", ":")).encode("utf-8"))
            finally:
                os.close(fd)
            os.replace(tmp, self.path)
        finally:
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass

    def load(self, origin: str, device_id: str) -> dict | None:
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
        except (FileNotFoundError, OSError, UnicodeDecodeError, json.JSONDecodeError):
            return None
        if not isinstance(payload, dict):
            return None
        if payload.get("origin") != origin or payload.get("deviceId") != device_id:
            return None
        job_id = payload.get("jobId")
        attempt_id = payload.get("attemptId")
        receipt_id = payload.get("receiptId")
        items = payload.get("items")
        if isinstance(job_id, bool) or not isinstance(job_id, int) or job_id <= 0:
            return None
        if not isinstance(attempt_id, str) or not attempt_id:
            return None
        if not isinstance(receipt_id, str) or not receipt_id:
            return None
        if not isinstance(items, list):
            return None
        clean_items: list[dict] = []
        for item in items:
            if (
                not isinstance(item, dict)
                or not isinstance(item.get("url"), str)
                or not item["url"]
            ):
                return None
            clean_items.append(dict(item))
        return {
            "jobId": job_id,
            "attemptId": attempt_id,
            "receiptId": receipt_id,
            "items": clean_items,
        }

    def clear(self) -> None:
        try:
            self.path.unlink()
        except FileNotFoundError:
            return
        except OSError:
            return


def _readiness_for(result: supervisor.CollectionResult) -> str:
    if result.status == "done" and not result.errors:
        return "ready"
    return {
        "login_required": "login_required",
        "challenge": "challenge",
    }.get(result.status, "unknown")


def _safe_error(exc: BaseException) -> str:
    if isinstance(exc, agent_client.AgentError):
        return str(exc)[:200] or type(exc).__name__
    return f"{type(exc).__name__}"[:200]


class AgentRunner:
    """State machine for one paired device installation."""

    def __init__(
        self,
        config: AgentConfig,
        store: CredentialStore,
        client: agent_client.AgentClient | None = None,
        *,
        limits: dict | None = None,
        clock: Callable[[], float] = time.time,
        monotonic: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        collect: Callable | None = None,
        logger: AgentLogger | NullLogger | None = None,
        app_version: str = AGENT_APP_VERSION,
        prompt_callback: Callable[[PairingPrompt], None] | None = None,
        lease_safety_margin: float = DEFAULT_LEASE_SAFETY_MARGIN_SECONDS,
    ) -> None:
        self.config = config
        self._store = store
        self._client = client or agent_client.AgentClient(config.origin)
        self._limits = dict(LIMITS)
        if limits:
            self._limits.update(limits)
        self._clock = clock
        self._monotonic = monotonic
        self._sleep = sleep
        self._collect = collect or self._supervised_collection
        self._logger = logger or NullLogger()
        self._app_version = app_version
        self._prompt_callback = prompt_callback
        self._lease_safety_margin = max(0.0, float(lease_safety_margin))
        self._pending_store = PendingCompletionStore(config.data_dir)
        self._random = random.Random()

        self._lock = threading.RLock()
        self._token_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._stop_current_event = threading.Event()
        self._active_session: _JobSession | None = None

        self._credential: Credential | None = None
        self._token_deadline = 0.0
        self._needs_repair = False
        self._connected = False
        self._paused = False
        self._local_paused = False
        self._collecting = False
        self._phase: RunnerPhase = "starting"
        self._sources: dict[str, str] = {}
        self._current_job: dict | None = None
        self._last_error: str | None = None
        self._last_heartbeat_at: float | None = None
        self._pending_current: dict | None = None
        self._last_completion: dict | None = None
        self._idle_delay = float(self._limits["idle_poll_seconds"])
        self._failure_delay = float(self._limits["idle_poll_seconds"])
        self.last_pairing_prompt: PairingPrompt | None = None

    # Lifecycle -----------------------------------------------------------------------------

    def start(self) -> bool:
        """Load the stored credential; returns True when the device is paired and usable."""
        self._load_credential()
        if self._credential is not None and not self._needs_repair:
            self._pending_current = self._pending_store.load(
                self.config.origin, self._credential.device_id
            )
            if not self._ensure_token():
                # A transient token failure is retried by normal operation.
                pass
            self._phase = "idle" if self._connected else "connecting"
            self._logger.event("runner started")
        return self._credential is not None and not self._needs_repair

    def run_forever(self) -> None:
        """Headless loop: heartbeat thread plus claim polling until shutdown."""
        self.start()
        heartbeat: threading.Thread | None = None
        if self._credential is not None and not self._needs_repair:
            heartbeat = threading.Thread(
                target=self._heartbeat_loop, name="agent-heartbeat", daemon=True
            )
            heartbeat.start()
        try:
            while not self._stop_event.is_set():
                try:
                    delay = self.step()
                except Exception as exc:  # noqa: BLE001 - the loop must survive any one failure
                    self._set_error(_safe_error(exc))
                    self._logger.error(f"runner step failed: {type(exc).__name__}")
                    delay = self._failure_backoff()
                if delay > 0:
                    self._wait(delay)
        finally:
            self._stop_event.set()
            self._stop_current_event.set()
            session = self._active_session
            if session is not None:
                session.cancel_event.set()
            if heartbeat is not None:
                heartbeat.join(timeout=COLLECT_STOP_GRACE_SECONDS)
            self._breaking_cleanup()

    def request_stop(self) -> None:
        self._stop_event.set()
        self.stop_current()

    def stop_current(self) -> None:
        """Cancel the active attempt without stopping the runner."""
        self._stop_current_event.set()
        session = self._active_session
        if session is not None:
            session.stopped_by_user = True
            session.cancel_event.set()

    def pause(self) -> None:
        """Local pause: stop claiming new jobs while the current job finishes."""
        with self._lock:
            self._local_paused = True
            if not self._collecting:
                self._phase = "paused"

    def resume(self) -> None:
        """Clear the local pause. A server-side pause still stops new claims."""
        with self._lock:
            self._local_paused = False
            if not self._collecting and not self._paused:
                self._phase = "idle" if self._connected else "connecting"

    def is_paused(self) -> bool:
        return self._paused or self._local_paused

    def _breaking_cleanup(self) -> None:
        self._collecting = False
        self._current_job = None
        self._active_session = None
        self._phase = "stopped"
        self._logger.event("runner stopped")

    # Pairing and credentials ---------------------------------------------------------------

    def pair(self, label: str) -> str:
        """Pair this installation through the local prompt callback and persist the credential."""
        with self._lock:
            self._phase = "connecting"
        result = pair_device(
            self._client,
            label,
            self._store,
            clock=self._clock,
            sleep=self._sleep,
            max_wait_seconds=float(self._limits["pairing_expiry_seconds"]),
            on_code=self._on_pairing_code,
        )
        stored = self._store.load()
        if stored is None:
            raise CredentialStateError("device credential was not stored; re-pair required")
        with self._lock:
            self._credential = stored
            self._needs_repair = False
            self._pending_current = None
            self._sources = {}
            self._last_error = None
        self.config = replace(self.config, device_id=stored.device_id)
        self._pending_store.clear()
        self._ensure_token()
        return result.device_id

    def _on_pairing_code(self, prompt: PairingPrompt) -> None:
        self.last_pairing_prompt = prompt
        self._logger.event("pairing code issued")
        if self._prompt_callback is not None:
            self._prompt_callback(prompt)

    def _load_credential(self) -> None:
        try:
            credential = self._store.load()
        except CredentialStateError:
            self._credential = None
            self._mark_repair("stored device credential is unreadable; re-pair required")
            return
        if credential is None:
            self._credential = None
            with self._lock:
                self._phase = "unpaired"
            return
        if credential.origin.rstrip("/") != self.config.origin.rstrip("/"):
            self._credential = None
            self._mark_repair(
                "stored device credential belongs to another server; re-pair required"
            )
            return
        if credential.protocol_version != PROTOCOL_VERSION:
            self._credential = None
            self._mark_repair("stored device protocol is incompatible; re-pair required")
            return
        self._credential = credential
        self.config = replace(self.config, device_id=credential.device_id)

    def credential_expired(self) -> bool:
        if self._credential is None:
            return True
        expiry = parse_timestamp_seconds(self._credential.credential_expires_at)
        if expiry is None:
            return False
        return float(self._clock()) >= expiry

    def _ensure_token(self) -> bool:
        if self._credential is None:
            return False
        with self._token_lock:
            if self._client.token and self._monotonic() < self._token_deadline:
                return True
            return self._exchange_token_locked()

    def _refresh_token(self) -> bool:
        with self._token_lock:
            return self._exchange_token_locked()

    def _exchange_token_locked(self) -> bool:
        credential = self._credential
        if credential is None:
            return False
        if self.credential_expired():
            self._mark_repair("device credential expired; re-pair required")
            return False
        try:
            token = self._client.exchange_token(credential.device_id, credential.credential)
        except agent_client.Transient as exc:
            self._set_error(_safe_error(exc))
            return False
        except agent_client.AgentError:
            self._mark_repair("device credential was rejected; re-pair required")
            return False
        ttl = min(float(token.expires_in_seconds), float(self._limits["access_token_ttl_seconds"]))
        self._client.set_token(token.token)
        self._token_deadline = self._monotonic() + max(ttl - TOKEN_SAFETY_MARGIN_SECONDS, 1.0)
        with self._lock:
            self._connected = True
        return True

    def _mark_repair(self, message: str) -> None:
        with self._lock:
            self._needs_repair = True
            self._connected = False
            self._phase = "needs_repair"
            self._last_error = message
        self._client.set_token(None)
        self._logger.error(message)

    # Heartbeat -----------------------------------------------------------------------------

    def heartbeat_once(self) -> bool:
        """One heartbeat; pause state comes only from the server. Safe to call from a thread."""
        if self._credential is None or self._needs_repair:
            return False
        try:
            result = self._authed(
                lambda: self._client.heartbeat(
                    self._app_version, {"sources": list(SUPPORTED_SOURCES)}
                )
            )
        except agent_client.Forbidden:
            self._mark_repair("device authorization was revoked")
            return False
        except agent_client.Unauthorized:
            self._mark_repair("device credential was rejected; re-pair required")
            return False
        except (agent_client.Transient, agent_client.RateLimited, agent_client.ProtocolError):
            return False
        with self._lock:
            self._paused = bool(result.paused)
            self._connected = True
            self._last_heartbeat_at = float(self._clock())
            if (self._paused or self._local_paused) and not self._collecting:
                self._phase = "paused"
            elif not self._collecting and not self._needs_repair:
                self._phase = "idle"
        self._idle_delay = float(self._limits["idle_poll_seconds"])
        self._failure_delay = float(self._limits["idle_poll_seconds"])
        return True

    def _heartbeat_loop(self) -> None:
        interval = float(self._limits["heartbeat_interval_seconds"])
        while not self._stop_event.is_set():
            try:
                self.heartbeat_once()
            except Exception as exc:  # noqa: BLE001 - heartbeat never kills the runner
                self._logger.error(f"heartbeat failed: {type(exc).__name__}")
            if self._stop_event.wait(interval):
                break

    # State machine -------------------------------------------------------------------------

    def step(self) -> float:
        """Run one non-blocking state machine iteration; returns the delay before the next."""
        if self._stop_event.is_set():
            return float(self._limits["idle_poll_seconds"])
        if self._needs_repair:
            with self._lock:
                self._phase = "needs_repair"
            return float(self._limits["idle_poll_seconds"])
        if self._credential is None:
            with self._lock:
                self._phase = "unpaired"
            return float(self._limits["idle_poll_seconds"])
        if self._pending_current is not None:
            if self._upload_pending_once():
                return 0.0
            return self._failure_backoff()
        if not self._ensure_token():
            return self._failure_backoff()
        if self.is_paused():
            with self._lock:
                self._phase = "paused"
            return float(self._limits["idle_poll_seconds"])
        with self._lock:
            self._phase = "idle"
        try:
            job = self._authed(self._client.claim)
        except agent_client.Unauthorized:
            self._mark_repair("access token was rejected; re-pair required")
            return self._failure_backoff()
        except agent_client.Forbidden:
            self._mark_repair("device authorization was revoked")
            return self._failure_backoff()
        except agent_client.RateLimited as exc:
            return max(float(exc.retry_after), float(self._limits["idle_poll_seconds"]))
        except agent_client.Conflict:
            return self._failure_backoff()
        except (agent_client.Transient, agent_client.ProtocolError) as exc:
            self._set_error(_safe_error(exc))
            return self._failure_backoff()
        if job is None:
            return self._idle_backoff()
        self._idle_delay = float(self._limits["idle_poll_seconds"])
        self._failure_delay = float(self._limits["idle_poll_seconds"])
        self._execute_job(job)
        if self._pending_current is not None:
            return self._failure_backoff()
        return 0.0

    def _authed(self, operation: Callable[[], T]) -> T:
        """Run an authenticated operation; refresh the access token at most once on 401."""
        if not self._ensure_token():
            raise agent_client.Unauthorized("no access token is available")
        try:
            return operation()
        except agent_client.Unauthorized:
            if not self._refresh_token():
                if self._needs_repair:
                    raise
                # The credential may still be fine; the exchange itself failed transiently.
                raise agent_client.Transient("token refresh unavailable") from None
            try:
                return operation()
            except agent_client.Unauthorized:
                self._mark_repair("device credential was rejected; re-pair required")
                raise

    # One job -------------------------------------------------------------------------------

    def _supervised_collection(self, job: Job, cancel_check) -> supervisor.CollectionResult:
        return supervisor.run_collection(
            job,
            self.config,
            deadline_seconds=job.deadline_seconds,
            cancel_check=cancel_check,
        )

    def _execute_job(self, job: Job) -> None:
        session = _JobSession(job=job, deadline=self._monotonic() + self._lease_seconds(job))
        with self._lock:
            self._active_session = session
            self._collecting = True
            self._current_job = {
                "jobId": job.job_id,
                "attemptId": job.attempt_id,
                "source": job.source,
                "keyword": job.keyword,
            }
            self._phase = "collecting"
        self._stop_current_event.clear()
        self._logger.event(f"claimed job {job.job_id} source {job.source}")

        def _collect() -> None:
            try:
                session.result = self._collect(job, session.should_cancel)
            except Exception as exc:  # noqa: BLE001 - a collector crash is a structured result
                session.result = supervisor.CollectionResult(
                    "crashed", errors=[f"collection failed: {type(exc).__name__}"]
                )

        worker = threading.Thread(target=_collect, name="agent-collection", daemon=True)
        worker.start()
        next_renew = self._monotonic() + float(self._limits["renew_every_seconds"])
        try:
            while worker.is_alive():
                now = self._monotonic()
                if self._stop_current_event.is_set():
                    session.stopped_by_user = True
                    session.cancel_event.set()
                if session.should_cancel():
                    break
                remaining = session.deadline - now
                margin = min(self._lease_safety_margin, max(remaining / 2.0, 0.0))
                if now + margin >= session.deadline:
                    session.lease_lost = True
                    session.cancel_event.set()
                    break
                if now >= next_renew:
                    next_renew = now + float(self._limits["renew_every_seconds"])
                    self._renew_session(session)
                    if session.should_cancel():
                        break
                self._sleep(COLLECT_POLL_SECONDS)
            worker.join(timeout=COLLECT_STOP_GRACE_SECONDS)
            if worker.is_alive():
                session.aborted = True
                session.cancel_event.set()
                worker.join(timeout=COLLECT_STOP_GRACE_SECONDS)
        finally:
            with self._lock:
                self._active_session = None
                self._collecting = False
                self._current_job = None
                if not self._needs_repair:
                    self._phase = "idle"
            self._stop_current_event.clear()

        result = session.result or supervisor.CollectionResult(
            "crashed", errors=["collection ended without a result"]
        )
        self._report_readiness(job, result)
        if session.lease_lost:
            self._set_error("lease expired before the attempt could complete")
            return
        if session.cancel_requested:
            self._ack_cancel(job)
            self._logger.event(f"cancelled job {job.job_id} after the server request")
            return
        if session.aborted:
            if self._last_error is None:
                self._set_error("attempt was discarded")
            return
        if session.stopped_by_user or result.status == "cancelled":
            self._logger.event(f"attempt cancelled for job {job.job_id}")
            return
        if result.status != "done":
            reason = result.errors[0] if result.errors else result.status
            self._set_error(f"collection {result.status}: {reason}")
            return
        self._finish_attempt(job, result)

    def _lease_seconds(self, job: Job) -> float:
        remaining = parse_timestamp_seconds(job.lease_until)
        limit = float(self._limits["claim_lease_seconds"])
        if remaining is None:
            return limit
        granted = remaining - float(self._clock())
        # Never trust the local wall clock to grant more than the protocol lease.
        return min(max(granted, 0.0), limit)

    def _renew_session(self, session: _JobSession) -> None:
        job = session.job
        try:
            renewal = self._authed(lambda: self._client.renew(job.job_id, job.attempt_id))
        except agent_client.Unauthorized:
            session.aborted = True
            self._mark_repair("device credential was rejected; re-pair required")
            return
        except agent_client.Forbidden:
            session.aborted = True
            self._mark_repair("device authorization was revoked")
            return
        except agent_client.Conflict:
            session.aborted = True
            self._set_error("attempt is no longer current; discarded")
            return
        except (
            agent_client.Transient,
            agent_client.RateLimited,
            agent_client.ProtocolError,
        ) as exc:
            self._set_error(_safe_error(exc))
            return
        remaining = parse_timestamp_seconds(renewal.lease_until)
        limit = float(self._limits["claim_lease_seconds"])
        if remaining is not None:
            granted = min(max(remaining - float(self._clock()), 0.0), limit)
            session.deadline = self._monotonic() + granted
        if renewal.cancel_requested:
            session.cancel_requested = True
            session.cancel_event.set()
            self._logger.event(f"server requested cancellation for job {job.job_id}")

    def _ack_cancel(self, job: Job) -> None:
        """Tell the server the attempt stopped so the job can become terminal."""
        try:
            self._authed(lambda: self._client.cancel_ack(job.job_id, job.attempt_id))
        except agent_client.Forbidden:
            self._mark_repair("device authorization was revoked")
        except agent_client.Unauthorized:
            self._mark_repair("device credential was rejected; re-pair required")
        except agent_client.Conflict:
            # The server already terminalized the job or replaced the attempt.
            self._logger.event(f"cancellation acknowledgement raced job {job.job_id}")
        except (
            agent_client.Transient,
            agent_client.RateLimited,
            agent_client.ProtocolError,
        ) as exc:
            self._set_error(_safe_error(exc))

    # Completion ----------------------------------------------------------------------------

    def _finish_attempt(self, job: Job, result: supervisor.CollectionResult) -> None:
        collected: list[dict] = []
        for item in result.items:
            if not isinstance(item, dict):
                continue
            url = item.get("url")
            if not isinstance(url, str) or not item_url_allowed(job.source, url):
                continue
            collected.append(item)
            if len(collected) >= job.max_records:
                break
        try:
            items = self._client.prepare_items(collected)
        except ValueError:
            self._set_error("collected items could not be normalized for submission")
            return
        report_errors = [error for error in result.errors if error]
        if report_errors:
            self._logger.warning(f"collection warnings: {len(report_errors)}")
        payload = {
            "jobId": job.job_id,
            "attemptId": job.attempt_id,
            "receiptId": uuid.uuid4().hex,
            "items": items,
        }
        self._pending_store.save(self.config.origin, self._device_id(), payload)
        self._pending_current = payload
        if self._upload_pending_once():
            self._logger.event(f"completed job {job.job_id} with {len(items)} items")
        elif self._pending_current is not None:
            self._set_error("completion is pending acknowledgement; it will be retried")

    def _upload_pending_once(self) -> bool:
        pending = self._pending_current
        if pending is None:
            return True
        payload = dict(pending)
        try:
            result = self._authed(
                lambda: self._client.complete(
                    payload["jobId"],
                    payload["attemptId"],
                    payload["receiptId"],
                    payload["items"],
                )
            )
        except agent_client.Conflict:
            self._clear_pending()
            self._set_error("completion attempt was superseded; result discarded")
            return False
        except agent_client.Forbidden:
            self._mark_repair("device authorization was revoked")
            return False
        except agent_client.Unauthorized:
            self._mark_repair("device credential was rejected; re-pair required")
            return False
        except (agent_client.TooLarge, agent_client.InvalidRequest):
            self._clear_pending()
            self._set_error("completion was rejected by the server")
            return False
        except (
            agent_client.Transient,
            agent_client.RateLimited,
            agent_client.ProtocolError,
        ) as exc:
            self._set_error(_safe_error(exc))
            return False
        self._clear_pending()
        self._last_completion = {
            "receiptId": result.receipt_id,
            "inserted": result.inserted,
            "replay": result.replay,
        }
        return True

    def _clear_pending(self) -> None:
        self._pending_current = None
        self._pending_store.clear()

    def _report_readiness(self, job: Job, result: supervisor.CollectionResult) -> None:
        state = _readiness_for(result)
        with self._lock:
            self._sources[job.source] = state
        try:
            self._authed(lambda: self._client.report_source(job.source, state))
        except agent_client.Forbidden:
            self._mark_repair("device authorization was revoked")
        except agent_client.AgentError:
            return

    # Backoff and helpers -------------------------------------------------------------------

    def _idle_backoff(self) -> float:
        delay = min(self._idle_delay, float(self._limits["idle_poll_max_seconds"]))
        self._idle_delay = min(
            max(delay * 2.0, float(self._limits["idle_poll_seconds"])),
            float(self._limits["idle_poll_max_seconds"]),
        )
        self._failure_delay = float(self._limits["idle_poll_seconds"])
        return delay

    def _failure_backoff(self) -> float:
        ceiling = float(self._limits["failure_backoff_max_seconds"])
        base = min(self._failure_delay, ceiling)
        self._failure_delay = min(
            max(base * 2.0, float(self._limits["idle_poll_seconds"])),
            ceiling,
        )
        self._idle_delay = float(self._limits["idle_poll_seconds"])
        return min(base * (0.75 + 0.5 * self._random.random()), ceiling)

    def _wait(self, delay: float) -> None:
        remaining = max(float(delay), 0.0)
        while remaining > 0 and not self._stop_event.is_set():
            chunk = min(remaining, 0.25)
            self._sleep(chunk)
            remaining -= chunk

    def _device_id(self) -> str:
        return self._credential.device_id if self._credential is not None else ""

    def _set_error(self, message: str) -> None:
        with self._lock:
            self._last_error = str(message)[:200]
        self._logger.warning(str(message)[:200])

    def snapshot(self) -> RunnerState:
        with self._lock:
            phase = self._phase
            if self._needs_repair:
                phase = "needs_repair"
            elif self._credential is None and phase != "stopped":
                phase = "unpaired"
            elif self._collecting:
                phase = "collecting"
            elif self.is_paused():
                phase = "paused"
            elif self._connected:
                phase = "idle"
            credential = self._credential
            return RunnerState(
                phase=phase,
                paired=credential is not None,
                connected=self._connected,
                paused=self.is_paused(),
                needs_repair=self._needs_repair,
                collecting=self._collecting,
                device_id=credential.device_id if credential else "",
                device_label=credential.label if credential else "",
                origin=self.config.origin,
                app_version=self._app_version,
                sources=dict(self._sources),
                current_job=dict(self._current_job) if self._current_job else None,
                last_error=self._last_error,
                last_heartbeat_at=self._last_heartbeat_at,
                pending_receipt=self._pending_current is not None,
            )

    def set_prompt_callback(self, callback: Callable[[PairingPrompt], None] | None) -> None:
        self._prompt_callback = callback

    def reconnect(self) -> bool:
        """Drop the cached access token and try a fresh credential exchange."""
        with self._token_lock:
            self._client.set_token(None)
        with self._lock:
            self._needs_repair = False
        return self._ensure_token()

    def forget_credential(self) -> None:
        """Clear local state; used before pairing a different workspace/account."""
        self._store.clear()
        self._pending_store.clear()
        with self._lock:
            self._credential = None
            self._pending_current = None
            self._sources = {}
            self._connected = False
            self._paused = False
            self._local_paused = False
            self._needs_repair = False
            self._phase = "unpaired"
        self._client.set_token(None)
