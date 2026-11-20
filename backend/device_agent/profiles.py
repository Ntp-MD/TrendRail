"""Exclusive per-profile locks so login and scraping never share one browser profile.

The lock is advisory at the OS level (msvcrt on Windows, fcntl elsewhere). A leftover lock
file from a crashed process is harmless: it is only an error while another process holds the
OS lock.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

LOCK_DIR_NAME = "locks"


class ProfileBusy(RuntimeError):
    """The requested browser profile is already locked by another process."""


def _safe_name(value: str) -> str:
    cleaned = "".join(char for char in str(value) if char.isalnum() or char in "-_")
    return cleaned[:120] or "profile"


class ProfileLock:
    """One exclusive lock per pairing identity and source."""

    def __init__(self, data_dir: Path | str, pairing_id: str, source: str) -> None:
        self._data_dir = Path(data_dir)
        self.pairing_id = str(pairing_id)
        self.source = str(source)
        name = f"{_safe_name(pairing_id)}-{_safe_name(source)}.lock"
        self.path = self._data_dir / LOCK_DIR_NAME / name
        self._fd: int | None = None

    @property
    def is_locked(self) -> bool:
        return self._fd is not None

    def acquire(self) -> "ProfileLock":
        if self._fd is not None:
            raise ProfileBusy(f"profile for {self.source} is already locked by this agent")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT, 0o600)
        try:
            if os.fstat(fd).st_size == 0:
                os.write(fd, b"trendrail-agent-profile\n")
            _lock(fd)
        except OSError:
            os.close(fd)
            raise ProfileBusy(f"profile for {self.source} is already in use") from None
        self._fd = fd
        return self

    def release(self) -> None:
        fd = self._fd
        if fd is None:
            return
        self._fd = None
        try:
            _unlock(fd)
        except OSError:
            pass
        try:
            os.close(fd)
        except OSError:
            pass

    def __enter__(self) -> "ProfileLock":
        return self.acquire()

    def __exit__(self, exc_type, exc, traceback) -> None:
        self.release()

    def __repr__(self) -> str:
        return f"ProfileLock(path={str(self.path)!r}, locked={self.is_locked})"


if sys.platform == "win32":

    def _lock(fd: int) -> None:
        import msvcrt

        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)

    def _unlock(fd: int) -> None:
        import msvcrt

        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)

else:

    def _lock(fd: int) -> None:
        import fcntl

        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def _unlock(fd: int) -> None:
        import fcntl

        fcntl.flock(fd, fcntl.LOCK_UN)
