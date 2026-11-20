"""Local, headless browser factory for the customer device agent.

Never inherits server credentials, remote CDP settings, or the owner's sessions directory.
Playwright is imported only when a page is actually opened.
"""

from __future__ import annotations

from pathlib import Path

from backend.device_agent.protocol import LIMITS

PROFILE_ROOT_NAME = "TrendRailAgent"


def launch_options() -> dict:
    """Options for a local Chromium launch. No remote endpoint, no inherited credentials."""
    return {
        "headless": True,
        "locale": "th-TH",
        "timezone_id": "Asia/Bangkok",
        "timeout": 30_000,
    }


def profile_dir(data_dir: Path, pairing_id: str, source: str) -> Path:
    """One dedicated profile per pairing and source; never the user's normal browser."""
    safe = "".join(char for char in f"{pairing_id}-{source}" if char.isalnum() or char in "-_")
    return Path(data_dir) / "profiles" / safe


def open_local_page(user_data_dir: Path, home_url: str):
    """Open a headed-free persistent page. Imported lazily so fixture tests stay offline."""
    from playwright.sync_api import sync_playwright

    playwright = sync_playwright().start()
    context = playwright.chromium.launch_persistent_context(
        str(user_data_dir),
        **launch_options(),
    )
    page = context.new_page()
    page.goto(home_url, timeout=LIMITS["collection_deadline_seconds"] * 1000)
    return playwright, context, page
