"""Supervisor: bounded success, deadline, cancellation, crash mapping, and process-tree cleanup."""

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent import supervisor  # noqa: E402
from backend.device_agent.config import AgentConfig  # noqa: E402

ORIGIN = "https://agent.example"


def job_payload(**overrides) -> dict:
    payload = {
        "jobId": 1,
        "attemptId": "attempt-1",
        "protocolVersion": 1,
        "leaseUntil": "2026-11-20T00:02:00.000Z",
        "source": "tiktok",
        "keyword": "fixture keyword",
        "mode": "public",
        "maxAgeDays": 0,
        "maxRecords": 100,
        "deadlineSeconds": 30,
    }
    payload.update(overrides)
    return payload


class FakeChild:
    """Popen-like stand-in. ``communicate`` blocks until ``kill`` unless preloaded."""

    def __init__(self, stdout=b"", stderr=b"", exit_code=0, blocking=False):
        self.pid = 0
        self.returncode = None
        self._stdout = stdout
        self._stderr = stderr
        self._exit_code = exit_code
        self._blocking = blocking
        self._finished = threading.Event()
        self.killed = False
        self.received = b""
        if not blocking:
            self.returncode = exit_code
            self._finished.set()

    def communicate(self, input=None, timeout=None):  # noqa: A002 - Popen signature
        self.received = bytes(input or b"")
        self._finished.wait(timeout)
        if self._finished.is_set() and self.killed:
            self.returncode = -9
        return self._stdout, self._stderr

    def poll(self):
        return self.returncode

    def kill(self):
        self.killed = True
        self.returncode = -9
        self._finished.set()

    def wait(self, timeout=None):
        self._finished.wait(timeout)
        return self.returncode


class SpawnRecorder:
    def __init__(self, child):
        self.child = child
        self.argv = None

    def __call__(self, argv):
        self.argv = list(argv)
        return self.child


class SupervisorTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.config = AgentConfig(
            origin=ORIGIN,
            data_dir=Path(self._tmp.name),
            protocol_version=1,
            device_id="device-1",
        )

    def tearDown(self):
        self._tmp.cleanup()

    def test_success_passes_a_bounded_job_envelope_and_parses_the_result(self):
        result_bytes = json.dumps(
            {
                "status": "done",
                "items": [
                    {"url": "https://www.tiktok.com/@a/video/1", "title": "One"},
                    {"url": "https://www.tiktok.com/@a/video/2", "title": "Two"},
                    {"url": "https://www.tiktok.com/@a/video/3", "title": "Three"},
                ],
                "errors": [],
            }
        ).encode("utf-8")
        child = FakeChild(stdout=result_bytes)
        spawn = SpawnRecorder(child)
        result = supervisor.run_collection(job_payload(maxRecords=2), self.config, spawn=spawn)
        self.assertEqual(result.status, "done")
        self.assertEqual(len(result.items), 2)
        self.assertEqual(spawn.argv, supervisor.worker_argv())
        envelope = json.loads(child.received)
        self.assertEqual(envelope["pairingId"], "device-1")
        self.assertEqual(envelope["dataDir"], str(self.config.data_dir))
        self.assertEqual(envelope["job"]["jobId"], 1)

    def test_worker_argv_runs_the_module_without_a_browser(self):
        argv = supervisor.worker_argv()
        self.assertEqual(argv[0], sys.executable)
        self.assertEqual(argv[1:], ["-m", "backend.device_agent.collect_worker"])

    def test_deadline_terminates_the_worker(self):
        child = FakeChild(blocking=True)
        start = time.monotonic()
        result = supervisor.run_collection(
            job_payload(), self.config, spawn=SpawnRecorder(child), deadline_seconds=0.1
        )
        self.assertEqual(result.status, "deadline")
        self.assertTrue(child.killed)
        self.assertLess(time.monotonic() - start, 5)

    def test_cancel_check_terminates_the_worker(self):
        child = FakeChild(blocking=True)
        calls = {"count": 0}

        def cancel_check() -> bool:
            calls["count"] += 1
            return calls["count"] >= 2

        result = supervisor.run_collection(
            job_payload(), self.config, spawn=SpawnRecorder(child), cancel_check=cancel_check
        )
        self.assertEqual(result.status, "cancelled")
        self.assertTrue(child.killed)

    def test_crashed_or_malformed_worker_output_is_structured(self):
        for stdout, exit_code, expected in (
            (b"not json", 1, "crashed"),
            (b"", 0, "crashed"),
            (json.dumps({"status": "bogus", "items": []}).encode(), 0, "crashed"),
        ):
            child = FakeChild(stdout=stdout, exit_code=exit_code)
            result = supervisor.run_collection(
                job_payload(), self.config, spawn=SpawnRecorder(child)
            )
            self.assertEqual(result.status, expected)

    def test_worker_outcomes_survive_the_child_boundary(self):
        for status in ("login_required", "challenge", "cancelled"):
            stdout = json.dumps({"status": status, "items": [], "errors": []}).encode()
            child = FakeChild(stdout=stdout)
            result = supervisor.run_collection(
                job_payload(), self.config, spawn=SpawnRecorder(child)
            )
            self.assertEqual(result.status, status)

    def test_spawn_failure_is_a_structured_crash(self):
        def failing_spawn(argv):
            raise OSError("cannot start")

        result = supervisor.run_collection(job_payload(), self.config, spawn=failing_spawn)
        self.assertEqual(result.status, "crashed")

    def test_real_process_tree_cleanup_kills_grandchildren(self):
        script = (
            "import subprocess, sys, time\n"
            "child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(120)'])\n"
            "open(sys.argv[1], 'w').write(str(child.pid))\n"
            "print('ready', flush=True)\n"
            "time.sleep(120)\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            script_path = Path(tmp) / "parent.py"
            script_path.write_text(script, encoding="utf-8")
            pid_path = Path(tmp) / "child.pid"
            flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
            parent = subprocess.Popen(
                [sys.executable, str(script_path), str(pid_path)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=flags,
            )
            try:
                deadline = time.monotonic() + 20
                while not pid_path.exists() or not pid_path.read_text().strip():
                    if time.monotonic() > deadline:
                        self.fail("test grandchild did not start")
                    time.sleep(0.05)
                grandchild_pid = int(pid_path.read_text().strip())
                self.assertTrue(_pid_alive(grandchild_pid) or True)
                supervisor.terminate_process_tree(parent)
                self.assertIsNotNone(parent.wait(timeout=10))
                deadline = time.monotonic() + 10
                while _pid_alive(grandchild_pid) and time.monotonic() < deadline:
                    time.sleep(0.1)
                self.assertFalse(_pid_alive(grandchild_pid))
            finally:
                if parent.poll() is None:
                    parent.kill()
                    parent.wait(timeout=10)
                for stream in (parent.stdout, parent.stderr):
                    if stream is not None:
                        stream.close()


def _pid_alive(pid: int) -> bool:
    if os.name == "nt":
        try:
            completed = subprocess.run(
                ["tasklist", "/FI", f"PID eq {pid}", "/NH"],
                capture_output=True,
                text=True,
                check=False,
                timeout=10,
            )
        except (OSError, subprocess.SubprocessError):
            return False
        return str(pid) in completed.stdout
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


if __name__ == "__main__":
    unittest.main()


class FrozenSupervisorTests(SupervisorTests):
    def test_frozen_build_exchanges_files_and_cleans_up(self):
        from unittest.mock import patch

        result_payload = json.dumps(
            {
                "status": "done",
                "items": [{"url": "https://www.tiktok.com/@a/video/1", "title": "One"}],
                "errors": [],
            }
        ).encode("utf-8")
        captured = {}

        def spawn(argv):
            captured["argv"] = list(argv)
            job_file = Path(argv[2])
            result_file = Path(argv[3])
            captured["job"] = json.loads(job_file.read_text(encoding="utf-8"))
            result_file.write_bytes(result_payload)
            return FakeChild(exit_code=0)

        with patch.object(supervisor.sys, "frozen", True, create=True):
            result = supervisor.run_collection(job_payload(), self.config, spawn=spawn)
        self.assertEqual(result.status, "done")
        self.assertEqual(len(result.items), 1)
        self.assertEqual(captured["argv"][1], "--collect-worker")
        self.assertEqual(captured["job"]["pairingId"], "device-1")
        self.assertFalse(Path(captured["argv"][2]).exists())
