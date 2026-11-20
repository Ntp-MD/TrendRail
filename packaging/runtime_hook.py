"""PyInstaller runtime hook for the TrendRail Agent.

Runs inside the frozen application before the main script. It points Playwright at the
Chromium bundle that ships beside the executable (``ms-playwright``) when the customer has
not set ``PLAYWRIGHT_BROWSERS_PATH`` deliberately.

This hook never points Playwright at the signed-in user's normal Chrome or Edge profile,
the owner's development checkout, a system-wide browser cache, or any remote browser. It
also never reads or writes credentials; the agent reads its own configuration from the
environment and command-line flags.

Keep this module import-safe at build time: it imports only ``os`` and ``sys`` and acts
only when the interpreter is frozen, so PyInstaller can execute it without side effects.
"""

from __future__ import annotations

import os
import sys

BUNDLED_BROWSERS_DIRNAME = "ms-playwright"


def bundled_browsers_path() -> str:
    """Absolute path of the Chromium bundle that ships next to the executable."""
    app_dir = os.path.dirname(os.path.abspath(sys.executable))
    return os.path.join(app_dir, BUNDLED_BROWSERS_DIRNAME)


def apply() -> None:
    """Use the bundled Chromium unless the customer already chose a browser location."""
    if os.environ.get("PLAYWRIGHT_BROWSERS_PATH", "").strip():
        return
    candidate = bundled_browsers_path()
    if os.path.isdir(candidate):
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = candidate


if getattr(sys, "frozen", False):
    apply()
