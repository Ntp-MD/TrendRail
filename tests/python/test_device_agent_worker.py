"""Collection worker: stdin envelope, profile lock, dispatch, bounded result, safe stdout."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.collect_worker import run_worker  # noqa: E402
from backend.device_agent.profiles import ProfileLock  # noqa: E402


class FakeRuntime:
    def __init__(self):
        self.stopped = False

    def stop(self):
        self.stopped = True


class FakeContext:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


class FakePage:
    def __init__(self, rows=None, login_wall=False):
        self.rows = list(rows or [])
        self.closed = False
        self.visited = None
        self.mouse = self
        self.keyboard = self
        self._login_wall = login_wall

    def goto(self, url, **kwargs):
        self.visited = url

    def wait_for_timeout(self, ms):
        return None

    def wheel(self, x, y):
        return None

    def press(self, key):
        return None

    def evaluate(self, script, *args):
        _ = (script, args)
        return list(self.rows)

    def login_wall(self):
        return self._login_wall

    def challenge(self):
        return False

    def close(self):
        self.closed = True


def envelope(source="fbads", *, max_records=100, data_dir=None, pairing_id="device-1"):
    return json.dumps(
        {
            "job": {
                "jobId": 1,
                "attemptId": "attempt-1",
                "source": source,
                "keyword": "fixture",
                "maxRecords": max_records,
                "maxAgeDays": 0,
            },
            "dataDir": str(data_dir),
            "pairingId": pairing_id,
        }
    ).encode("utf-8")


FBADS_ROWS = [
    {"id": "123", "adv": "Advertiser", "copy": "Copy", "started": "1 Jan 2026"},
    {"id": "456", "adv": "Second", "copy": "Two", "started": "2 Feb 2026"},
]


class WorkerTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_invalid_input_is_a_nonzero_structured_result(self):
        for raw in (b"", b"not json", b"{}", b"[]"):
            code, result = run_worker(raw)
            self.assertEqual(code, 2)
            self.assertEqual(result["status"], "crashed")

    def test_unsupported_source_exits_nonzero_without_launching_a_browser(self):
        code, result = run_worker(envelope("youtube", data_dir=self.data_dir))
        self.assertEqual(code, 2)
        self.assertEqual(result["status"], "crashed")
        self.assertIn("unsupported source", result["errors"][0])

    def test_collects_with_the_real_collector_and_releases_the_lock(self):
        page = FakePage(rows=FBADS_ROWS)
        runtime = FakeRuntime()
        context = FakeContext()

        def opener(user_data_dir, home_url):
            self.assertTrue(str(user_data_dir).endswith("device-1-fbads"))
            self.assertEqual(home_url, "about:blank")
            return runtime, context, page

        code, result = run_worker(envelope(data_dir=self.data_dir), opener=opener)
        self.assertEqual(code, 0)
        self.assertEqual(result["status"], "done")
        self.assertEqual(len(result["items"]), 2)
        self.assertTrue(page.closed)
        self.assertTrue(context.closed)
        self.assertTrue(runtime.stopped)
        # The profile lock must be released once the worker finishes.
        lock = ProfileLock(self.data_dir, "device-1", "fbads")
        lock.acquire()
        lock.release()

    def test_result_is_bounded_by_the_job_max_records(self):
        page = FakePage(rows=FBADS_ROWS)

        def opener(user_data_dir, home_url):
            _ = (user_data_dir, home_url)
            return FakeRuntime(), FakeContext(), page

        code, result = run_worker(envelope(data_dir=self.data_dir, max_records=1), opener=opener)
        self.assertEqual(code, 0)
        self.assertEqual(len(result["items"]), 1)

    def test_browser_failure_is_structured_and_releases_the_lock(self):
        def failing_opener(user_data_dir, home_url):
            _ = (user_data_dir, home_url)
            raise RuntimeError("browser failed")

        code, result = run_worker(envelope(data_dir=self.data_dir), opener=failing_opener)
        self.assertEqual(code, 1)
        self.assertEqual(result["status"], "crashed")
        lock = ProfileLock(self.data_dir, "device-1", "fbads")
        lock.acquire()
        lock.release()

    def test_profile_busy_is_structured(self):
        holder = ProfileLock(self.data_dir, "device-1", "fbads")
        holder.acquire()
        try:
            code, result = run_worker(envelope(data_dir=self.data_dir))
        finally:
            holder.release()
        self.assertEqual(code, 1)
        self.assertEqual(result["status"], "crashed")
        self.assertIn("profile", result["errors"][0])

    def test_module_runs_as_a_subprocess_and_prints_only_json(self):
        completed = subprocess.run(
            [sys.executable, "-m", "backend.device_agent.collect_worker"],
            input=b"not-a-valid-envelope",
            capture_output=True,
            cwd=str(ROOT),
            timeout=60,
        )
        self.assertNotEqual(completed.returncode, 0)
        payload = json.loads(completed.stdout.decode("utf-8"))
        self.assertEqual(payload["status"], "crashed")
        self.assertNotIn(b"SUPABASE", completed.stdout)
        self.assertNotIn(b"BROWSERLESS", completed.stdout)


if __name__ == "__main__":
    unittest.main()


class FrozenWorkerFileModeTests(unittest.TestCase):
    def test_file_mode_writes_one_result_without_stdio(self):
        from unittest.mock import patch

        from backend.device_agent import collect_worker

        with tempfile.TemporaryDirectory() as tmp:
            job = Path(tmp) / "job.json"
            result = Path(tmp) / "result.json"
            job.write_text("{}", encoding="utf-8")
            with patch.object(
                collect_worker,
                "run_worker",
                return_value=(0, {"status": "done", "items": [], "errors": []}),
            ):
                code = collect_worker.main([str(job), str(result)])
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(result.read_text(encoding="utf-8"))["status"], "done")
