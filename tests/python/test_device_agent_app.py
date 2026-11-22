"""Local control model and CLI parsing, plus app startup safety."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.app import main, parse_args  # noqa: E402
from backend.device_agent.runner import RunnerState  # noqa: E402
from backend.device_agent.ui import build_control_model, ui_available  # noqa: E402


def runner_state(**overrides) -> RunnerState:
    values = {
        "phase": "idle",
        "paired": True,
        "connected": True,
        "paused": False,
        "needs_repair": False,
        "collecting": False,
        "device_id": "device-1",
        "device_label": "Office PC",
        "origin": "https://agent.example",
        "app_version": "1.0.0",
        "sources": {"tiktok": "ready"},
        "current_job": None,
        "last_error": None,
        "last_heartbeat_at": 1_800_000_000.0,
        "pending_receipt": False,
    }
    values.update(overrides)
    return RunnerState(**values)


class ControlModelTests(unittest.TestCase):
    def test_unpaired_model_enables_pairing_only(self):
        model = build_control_model(
            runner_state(phase="unpaired", paired=False, connected=False, device_id="")
        )
        self.assertEqual(model.subtitle, "Not paired")
        self.assertTrue(model.buttons["pair"])
        self.assertFalse(model.buttons["connect"])
        self.assertFalse(model.buttons["pause"])
        self.assertFalse(model.buttons["stop"])
        self.assertTrue(model.buttons["exit"])
        self.assertEqual(model.current_job_label, "none")
        self.assertIn(("Device", "not paired"), model.status_rows)

    def test_connected_model_shows_device_and_sources(self):
        model = build_control_model(runner_state())
        self.assertEqual(model.subtitle, "Connected")
        self.assertIn(("Device", "Office PC (device-1)"), model.status_rows)
        self.assertIn(("Source readiness", "tiktok: ready"), model.status_rows)
        self.assertFalse(model.buttons["pair"])
        self.assertTrue(model.buttons["connect"])

    def test_collecting_model_enables_stop_and_describes_the_job(self):
        model = build_control_model(
            runner_state(
                phase="collecting",
                collecting=True,
                current_job={"jobId": 7, "source": "tiktok", "keyword": "AI"},
            )
        )
        self.assertEqual(model.subtitle, "Collecting")
        self.assertTrue(model.buttons["stop"])
        self.assertIn("#7", model.current_job_label)
        self.assertIn("AI", model.current_job_label)

    def test_paused_model_offers_resume(self):
        model = build_control_model(runner_state(phase="paused", paused=True))
        self.assertEqual(model.subtitle, "Paused")
        self.assertEqual(model.pause_label, "Resume")
        self.assertTrue(model.buttons["pause"])

    def test_needs_repair_model_requires_pairing(self):
        model = build_control_model(
            runner_state(phase="needs_repair", needs_repair=True, last_error="re-pair required")
        )
        self.assertEqual(model.subtitle, "Re-pair required")
        self.assertTrue(model.buttons["pair"])
        self.assertFalse(model.buttons["connect"])
        self.assertIn(("Last error", "re-pair required"), model.status_rows)

    def test_pending_receipt_is_visible(self):
        model = build_control_model(runner_state(pending_receipt=True))
        self.assertIn(("Completion retry pending", "yes"), model.status_rows)

    def test_ui_availability_is_reported_without_opening_a_window(self):
        self.assertIsInstance(ui_available(), bool)


class CliParsingTests(unittest.TestCase):
    def test_default_command_is_run(self):
        args = parse_args([])
        self.assertIsNone(args.command)
        self.assertFalse(args.no_ui)
        self.assertIsNone(args.data_dir)
        self.assertIsNone(args.origin)

    def test_pair_command_takes_a_label(self):
        args = parse_args(["pair", "--label", "Office PC"])
        self.assertEqual(args.command, "pair")
        self.assertEqual(args.label, "Office PC")

    def test_global_options_work_before_and_after_the_command(self):
        args = parse_args(["--no-ui", "--origin", "https://x", "run"])
        self.assertEqual(args.command, "run")
        self.assertTrue(args.no_ui)
        self.assertEqual(args.origin, "https://x")
        self.assertEqual(parse_args(["status", "--data-dir", "C:/tmp"]).data_dir, "C:/tmp")

    def test_help_is_bounded_and_mentions_commands(self):
        from contextlib import redirect_stdout
        from io import StringIO

        buffer = StringIO()
        with redirect_stdout(buffer), self.assertRaises(SystemExit) as caught:
            parse_args(["--help"])
        self.assertEqual(caught.exception.code, 0)
        text = buffer.getvalue()
        self.assertIn("pair", text)
        self.assertIn("run", text)
        self.assertIn("status", text)


class AppStartupTests(unittest.TestCase):
    def test_inherited_server_credentials_are_rejected(self):
        env = {
            "SUPABASE_SERVICE_ROLE_KEY": "must-never-be-used",
            "TRENDRAIL_AGENT_ORIGIN": "https://agent.example",
        }
        with patch.dict(os.environ, env, clear=True):
            code = main(["--origin", "https://agent.example", "status"])
        self.assertEqual(code, 2)

    def test_missing_origin_is_a_configuration_error(self):
        with patch.dict(os.environ, {}, clear=True):
            code = main(["status"])
        self.assertEqual(code, 2)

    def test_status_on_an_unpaired_data_dir_is_clean(self):
        with tempfile.TemporaryDirectory() as tmp:
            env = {"TRENDRAIL_AGENT_ORIGIN": "https://agent.example"}
            with patch.dict(os.environ, env, clear=True), patch("sys.stdout") as stdout:
                code = main(["--data-dir", tmp, "status"])
        self.assertEqual(code, 0)
        printed = "".join(call.args[0] for call in stdout.write.call_args_list)
        self.assertIn("unpaired", printed)

    def test_status_on_a_corrupt_state_file_requests_repair(self):
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "agent-state.json").write_text("{not json", encoding="utf-8")
            env = {"TRENDRAIL_AGENT_ORIGIN": "https://agent.example"}
            with patch.dict(os.environ, env, clear=True), patch("sys.stdout") as stdout:
                code = main(["--data-dir", tmp, "status"])
        self.assertEqual(code, 0)
        printed = "".join(call.args[0] for call in stdout.write.call_args_list)
        self.assertIn("re-pair required", printed)


if __name__ == "__main__":
    unittest.main()


class FrozenDispatchTests(unittest.TestCase):
    def test_collect_worker_flag_dispatches_before_config(self):
        # No origin or credential is configured here: the worker path must not read them.
        with patch("backend.device_agent.app.collect_worker.main", return_value=7) as worker:
            self.assertEqual(main(["--collect-worker", "job.json", "result.json"]), 7)
        worker.assert_called_once_with(["job.json", "result.json"])
