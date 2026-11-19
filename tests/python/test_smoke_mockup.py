"""Mockup smoke: collected route/isolation errors control the exit status."""

import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

REPO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO))

from scripts import smoke_mockup  # noqa: E402


class SmokeExitStatusTests(unittest.TestCase):
    def test_errors_make_the_command_fail(self):
        errors = ["/live: no 200 response", "mockup called backend: ['/api/x']"]
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(smoke_mockup, "run", return_value=errors):
                self.assertEqual(smoke_mockup.main(["--out", tmp]), 1)

    def test_clean_run_passes(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(smoke_mockup, "run", return_value=[]) as run:
                self.assertEqual(smoke_mockup.main(["--base", "http://x", "--out", tmp]), 0)
            run.assert_called_once_with("http://x", pathlib.Path(tmp))


if __name__ == "__main__":
    unittest.main()
