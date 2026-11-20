"""Customer runtime configuration with strict server-credential isolation."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from backend.device_agent.protocol import PROTOCOL_VERSION

FORBIDDEN_ENV = (
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "BROWSERLESS_TOKEN",
    "GEMINI_API_KEY",
    "INTEGRATION_KEY_SECRET",
    "DATABASE_URL",
)


class CredentialInheritanceError(RuntimeError):
    """Raised when a customer runtime would inherit a trusted-server credential."""


@dataclass(frozen=True)
class AgentConfig:
    origin: str
    data_dir: Path
    protocol_version: int
    device_id: str = ""


def load_agent_config(env: dict[str, str] | None = None) -> AgentConfig:
    values = dict(os.environ if env is None else env)
    leaked = tuple(name for name in FORBIDDEN_ENV if values.get(name, "").strip())
    if leaked:
        # Names only: never echo a credential value.
        raise CredentialInheritanceError(
            "device agent refuses inherited server credentials: " + ", ".join(leaked)
        )
    origin = values.get("TRENDRAIL_AGENT_ORIGIN", "").strip()
    if not origin:
        raise ValueError("TRENDRAIL_AGENT_ORIGIN is required")
    base = values.get("TRENDRAIL_AGENT_DATA_DIR", "").strip()
    if not base:
        local_app_data = values.get("LOCALAPPDATA", "").strip()
        base = str(Path(local_app_data) / "TrendRailAgent") if local_app_data else "."
    device_id = values.get("TRENDRAIL_AGENT_DEVICE_ID", "").strip()
    return AgentConfig(
        origin=origin,
        data_dir=Path(base),
        protocol_version=PROTOCOL_VERSION,
        device_id=device_id,
    )
