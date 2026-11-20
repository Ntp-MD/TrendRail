"""Load the shared, versioned protocol specification. No env loading, no storage imports."""

from __future__ import annotations

import json
from pathlib import Path

SPEC_PATH = Path(__file__).with_name("protocol.json")


def load_spec() -> dict:
    return json.loads(SPEC_PATH.read_text(encoding="utf-8"))


_SPEC = load_spec()
PROTOCOL_VERSION = _SPEC["protocol_version"]
LIMITS = _SPEC["limits"]
SUPPORTED_SOURCES = tuple(_SPEC["supported_sources"])
JOB_KINDS = tuple(_SPEC["job_kinds"])
