"""Phase 4: the customer browser factory is local, headless, and inherits no server config."""

import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.browser import launch_options  # noqa: E402


class LocalBrowserTests(unittest.TestCase):
    def test_launch_options_are_headless_and_local(self):
        options = launch_options()
        self.assertIs(options["headless"], True)
        self.assertNotIn("connect_over_cdp", options)
        self.assertNotIn("BROWSERLESS_TOKEN", options)

    def test_module_ignores_inherited_remote_browser_env(self):
        env = dict(os.environ)
        env["BROWSERLESS_TOKEN"] = "must-not-be-used"
        env["SUPABASE_SERVICE_ROLE_KEY"] = "must-not-be-used"
        probe = (
            "import sys; "
            f"sys.path.insert(0, r'{ROOT}'); "
            "from backend.device_agent.browser import launch_options; "
            "o = launch_options(); "
            "assert o['headless'] is True and 'remote' not in o; "
            "print('ok')"
        )
        result = subprocess.run(
            [sys.executable, "-c", probe], capture_output=True, text=True, env=env
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("ok", result.stdout)


if __name__ == "__main__":
    unittest.main()
