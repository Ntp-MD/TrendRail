"""Credential persistence for the customer device agent.

The long-lived device credential is protected with Windows DPAPI under the signed-in user.
The on-disk state is a small JSON document whose secret field holds only the DPAPI blob.
Non-Windows platforms get a clear error: this runtime never falls back to plaintext.
"""

from __future__ import annotations

import base64
import ctypes
import json
import os
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol, runtime_checkable

STATE_FILE_NAME = "agent-state.json"
STATE_VERSION = 1
_SECRET_PREFIX = "dpapi:"
_MAX_STATE_BYTES = 64 * 1024
_CRYPTPROTECT_UI_FORBIDDEN = 0x01

REPAIR_MESSAGE = "stored device credential is unreadable; re-pair required"


class UnsupportedPlatform(RuntimeError):
    """Raised when DPAPI is requested on a platform that cannot provide it."""


class CredentialStateError(RuntimeError):
    """Stored state is corrupt or unsafe. The message never contains a secret."""

    code = "repair_required"


@dataclass(frozen=True)
class Credential:
    """The durable device identity returned by pairing."""

    origin: str
    device_id: str
    credential: str = field(repr=False)
    credential_expires_at: str | int | float | None = None
    protocol_version: int = 1
    label: str = ""


@runtime_checkable
class CredentialStore(Protocol):
    """Minimal persistence interface; tests inject an in-memory implementation."""

    def save(self, credential: Credential) -> None: ...

    def load(self) -> Credential | None: ...

    def clear(self) -> None: ...


class MemoryCredentialStore:
    """In-memory store used by tests and by pairing dry runs."""

    def __init__(self, initial: Credential | None = None) -> None:
        self._credential = initial
        self.save_count = 0

    def save(self, credential: Credential) -> None:
        self._credential = credential
        self.save_count += 1

    def load(self) -> Credential | None:
        return self._credential

    def clear(self) -> None:
        self._credential = None


class _DataBlob(ctypes.Structure):
    _fields_ = [
        ("cbData", ctypes.c_uint32),
        ("pbData", ctypes.POINTER(ctypes.c_char)),
    ]


def _require_windows() -> None:
    if sys.platform != "win32":
        raise UnsupportedPlatform(
            "device credential storage requires Windows DPAPI; refusing to store it in plaintext"
        )


def _to_blob(data: bytes) -> tuple[_DataBlob, ctypes.Array]:
    buffer = ctypes.create_string_buffer(data, len(data))
    blob = _DataBlob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))
    return blob, buffer


def _free_blob(blob: _DataBlob) -> None:
    if blob.pbData:
        ctypes.windll.kernel32.LocalFree(blob.pbData)


def _dpapi_protect(data: bytes) -> bytes:
    _require_windows()
    blob_in, buffer_in = _to_blob(data)
    blob_out = _DataBlob()
    ok = ctypes.windll.crypt32.CryptProtectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        _CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(blob_out),
    )
    _ = buffer_in
    if not ok:
        raise CredentialStateError(REPAIR_MESSAGE)
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        _free_blob(blob_out)


def _dpapi_unprotect(data: bytes) -> bytes:
    _require_windows()
    blob_in, buffer_in = _to_blob(data)
    blob_out = _DataBlob()
    ok = ctypes.windll.crypt32.CryptUnprotectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        _CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(blob_out),
    )
    _ = buffer_in
    if not ok:
        raise CredentialStateError(REPAIR_MESSAGE)
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        _free_blob(blob_out)


def _restrict_to_current_user(path: Path) -> None:
    """Best effort: the data directory already inherits the user's private profile ACL."""
    if sys.platform != "win32":
        return
    user = os.environ.get("USERNAME", "").strip()
    domain = os.environ.get("USERDOMAIN", "").strip()
    if not user:
        return
    account = f"{domain}\\{user}" if domain else user
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        subprocess.run(
            ["icacls", str(path), "/inheritance:r", "/grant:r", f"{account}:(F)"],
            capture_output=True,
            check=False,
            timeout=10,
            creationflags=creationflags,
        )
    except (OSError, subprocess.SubprocessError):
        # The parent directory is already user-scoped; ordering the file first keeps it readable.
        pass


def _state_payload(credential: Credential) -> dict:
    encrypted = _dpapi_protect(credential.credential.encode("utf-8"))
    return {
        "version": STATE_VERSION,
        "origin": credential.origin,
        "deviceId": credential.device_id,
        "credential": _SECRET_PREFIX + base64.b64encode(encrypted).decode("ascii"),
        "credentialExpiresAt": credential.credential_expires_at,
        "protocolVersion": credential.protocol_version,
        "label": credential.label,
    }


def _credential_from_payload(payload: object) -> Credential:
    if not isinstance(payload, dict):
        raise CredentialStateError(REPAIR_MESSAGE)
    version = payload.get("version", STATE_VERSION)
    if not isinstance(version, int) or version != STATE_VERSION:
        raise CredentialStateError(REPAIR_MESSAGE)
    origin = payload.get("origin")
    device_id = payload.get("deviceId")
    secret = payload.get("credential")
    protocol_version = payload.get("protocolVersion", 1)
    expires_at = payload.get("credentialExpiresAt")
    label = payload.get("label", "")
    if not isinstance(origin, str) or not origin:
        raise CredentialStateError(REPAIR_MESSAGE)
    if not isinstance(device_id, str) or not device_id:
        raise CredentialStateError(REPAIR_MESSAGE)
    if not isinstance(secret, str) or not secret.startswith(_SECRET_PREFIX):
        raise CredentialStateError(REPAIR_MESSAGE)
    if not isinstance(protocol_version, int):
        raise CredentialStateError(REPAIR_MESSAGE)
    if expires_at is not None and not isinstance(expires_at, (str, int, float)):
        raise CredentialStateError(REPAIR_MESSAGE)
    if not isinstance(label, str):
        label = ""
    try:
        encrypted = base64.b64decode(secret[len(_SECRET_PREFIX) :], validate=True)
        plaintext = _dpapi_unprotect(encrypted)
    except CredentialStateError:
        raise
    except Exception:  # noqa: BLE001 - any decode/DPAPI failure means re-pair, never echo it
        raise CredentialStateError(REPAIR_MESSAGE) from None
    try:
        credential_text = plaintext.decode("utf-8")
    except UnicodeDecodeError:
        raise CredentialStateError(REPAIR_MESSAGE) from None
    if not credential_text:
        raise CredentialStateError(REPAIR_MESSAGE)
    return Credential(
        origin=origin,
        device_id=device_id,
        credential=credential_text,
        credential_expires_at=expires_at,
        protocol_version=protocol_version,
        label=label,
    )


class DpapiCredentialStore:
    """Windows-only store: JSON state with a DPAPI-protected secret field."""

    def __init__(self, data_dir: Path | str) -> None:
        self._data_dir = Path(data_dir)
        self.path = self._data_dir / STATE_FILE_NAME

    def save(self, credential: Credential) -> None:
        payload = _state_payload(credential)
        self._data_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = self.path.with_suffix(".json.tmp")
        try:
            flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
            fd = os.open(tmp_path, flags, 0o600)
            try:
                os.write(fd, json.dumps(payload, separators=(",", ":")).encode("utf-8"))
                os.fsync(fd)
            finally:
                os.close(fd)
            _restrict_to_current_user(tmp_path)
            os.replace(tmp_path, self.path)
        finally:
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass

    def load(self) -> Credential | None:
        try:
            stat = self.path.stat()
        except FileNotFoundError:
            return None
        except OSError:
            raise CredentialStateError(REPAIR_MESSAGE) from None
        if stat.st_size <= 0 or stat.st_size > _MAX_STATE_BYTES:
            raise CredentialStateError(REPAIR_MESSAGE)
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            raise CredentialStateError(REPAIR_MESSAGE) from None
        return _credential_from_payload(payload)

    def clear(self) -> None:
        try:
            self.path.unlink()
        except FileNotFoundError:
            return
        except OSError as exc:
            raise CredentialStateError("stored device credential could not be removed") from exc
