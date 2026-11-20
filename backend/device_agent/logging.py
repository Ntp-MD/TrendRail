"""Bounded local log with secret redaction.

Logs live under ``{data_dir}/logs/agent.log``, rotate by size, and keep a small number of
files. Request bodies and response bodies are never logged; any token-like value that reaches
the formatter is redacted first.
"""

from __future__ import annotations

import os
import re
import time
from pathlib import Path

LOG_DIR_NAME = "logs"
LOG_FILE_NAME = "agent.log"
DEFAULT_MAX_BYTES = 256 * 1024
DEFAULT_MAX_FILES = 3
_MAX_MESSAGE_CHARS = 1000

_REDACTION_PATTERNS = (
    (re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/=-]+"), "Bearer [redacted]"),
    (re.compile(r"(?i)dpapi:[A-Za-z0-9+/=]+"), "dpapi:[redacted]"),
    (
        re.compile(
            r"(?i)(authorization|proxy-authorization|cookie|set-cookie|credential|"
            r"pollingsecret|polling_secret|token|secret|password|api[_-]?key)"
            r"(\"?\s*[:=]\s*)"
            r"(\"?[^\"\s,;&}]+\"?)"
        ),
        r"\1\2[redacted]",
    ),
    (
        re.compile(r"(?i)https?://[^\s\"']*[?&](token|secret|code|key)=[^\s\"'&]+"),
        "[redacted-url]",
    ),
)


def redact(text: object) -> str:
    """Remove token/credential/cookie values from one log line."""
    value = str(text)[:_MAX_MESSAGE_CHARS]
    for pattern, replacement in _REDACTION_PATTERNS:
        value = pattern.sub(replacement, value)
    return value


class AgentLogger:
    """Append-only rotating log for one local agent process."""

    def __init__(
        self,
        data_dir: Path | str,
        *,
        max_bytes: int = DEFAULT_MAX_BYTES,
        max_files: int = DEFAULT_MAX_FILES,
        clock=time.time,
    ) -> None:
        self._dir = Path(data_dir) / LOG_DIR_NAME
        self.path = self._dir / LOG_FILE_NAME
        self.max_bytes = max(512, int(max_bytes))
        self.max_files = max(1, int(max_files))
        self._clock = clock
        self._dir.mkdir(parents=True, exist_ok=True)

    def _rotate(self) -> None:
        try:
            if not self.path.exists() or self.path.stat().st_size < self.max_bytes:
                return
        except OSError:
            return
        if self.max_files <= 1:
            try:
                self.path.write_text("", encoding="utf-8")
            except OSError:
                pass
            return
        oldest = self.path.with_suffix(f".log.{self.max_files - 1}")
        try:
            oldest.unlink()
        except FileNotFoundError:
            pass
        except OSError:
            return
        for index in range(self.max_files - 2, 0, -1):
            source = self.path.with_suffix(f".log.{index}")
            target = self.path.with_suffix(f".log.{index + 1}")
            if source.exists():
                try:
                    os.replace(source, target)
                except OSError:
                    return
        try:
            os.replace(self.path, self.path.with_suffix(".log.1"))
        except OSError:
            pass

    def write(self, level: str, message: str) -> None:
        line = f"{self._now_iso()} {redact(level).upper()[:8]} {redact(message)}\n"
        self._rotate()
        try:
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(line)
        except OSError:
            return

    def _now_iso(self) -> str:
        try:
            return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(float(self._clock()))) + "Z"
        except (TypeError, ValueError, OSError):
            return "1970-01-01T00:00:00Z"

    def info(self, message: str) -> None:
        self.write("info", message)

    def warning(self, message: str) -> None:
        self.write("warning", message)

    def error(self, message: str) -> None:
        self.write("error", message)

    def event(self, message: str) -> None:
        self.write("event", message)


class NullLogger:
    """No-op logger for tests and tooling that must not touch the disk."""

    path: Path | None = None

    def write(self, level: str, message: str) -> None:
        return

    def info(self, message: str) -> None:
        return

    def warning(self, message: str) -> None:
        return

    def error(self, message: str) -> None:
        return

    def event(self, message: str) -> None:
        return
