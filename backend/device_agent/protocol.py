"""Load the shared, versioned protocol specification. No env loading, no storage imports."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

SPEC_PATH = Path(__file__).with_name("protocol.json")


def load_spec() -> dict:
    return json.loads(SPEC_PATH.read_text(encoding="utf-8"))


_SPEC = load_spec()
PROTOCOL_VERSION = _SPEC["protocol_version"]
LIMITS = _SPEC["limits"]
SUPPORTED_SOURCES = tuple(_SPEC["supported_sources"])
JOB_KINDS = tuple(_SPEC["job_kinds"])
API = _SPEC["api"]
SOURCE_URL_PREFIXES = {
    source: tuple(prefixes) for source, prefixes in _SPEC["source_url_prefixes"].items()
}
SOURCE_READINESS_STATES = tuple(_SPEC["source_readiness_states"])


def item_url_allowed(source: str, url: str) -> bool:
    """A submitted item URL must belong to the job's browser source."""
    return any(str(url).startswith(prefix) for prefix in SOURCE_URL_PREFIXES.get(source, ()))


def parse_timestamp_seconds(value: object) -> float | None:
    """Normalize the ISO or epoch-milliseconds timestamps the server may send."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        number = float(value)
        return number / 1000.0 if number > 100_000_000_000 else number
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
        return parsed.timestamp()
    return None
