"""Per-source job tracking tests: fixtures only, no Supabase, no network."""

import pathlib
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

import api.server as server
import services.job_per_source as job_per_source


class FakeJobs:
    """In-memory `jobs` table answering the two _request calls set_source makes."""

    def __init__(self, payload, job_id=7):
        self.job_id = job_id
        self.payloads = {job_id: payload}
        self.calls = []

    def request(self, method, path, payload=None, prefer="", **kwargs):
        job_id = int(path.split("id=eq.")[1].split("&")[0])
        self.calls.append((method, path, payload, job_id))
        if method == "GET":
            return [{"payload": self.payloads[job_id]}]
        if method == "PATCH":
            assert set(payload or {}) == {"payload"}, "PATCH must only touch the payload field"
            self.payloads[job_id] = payload["payload"]
            return None
        raise AssertionError(f"unexpected method {method}")


class SetSourceTests(unittest.TestCase):
    def setUp(self):
        self.fake = FakeJobs({"q": "SEO"})

    def test_running_patch_keeps_existing_payload(self):
        with patch.object(job_per_source.db, "_request", side_effect=self.fake.request):
            job_per_source.set_source(7, "tiktok", {"status": "running", "startedAt": "t1"})

        payload = self.fake.payloads[7]
        self.assertEqual(payload["q"], "SEO")
        entry = payload["perSource"]["tiktok"]
        self.assertEqual(entry["source"], "tiktok")
        self.assertEqual(entry["status"], "running")
        self.assertEqual(entry["startedAt"], "t1")
        self.assertEqual(
            [(method, path) for method, path, _, _ in self.fake.calls],
            [("GET", "jobs?select=payload&id=eq.7"), ("PATCH", "jobs?id=eq.7")],
        )
        self.assertTrue(all(job_id == 7 for _, _, _, job_id in self.fake.calls))

    def test_second_patch_updates_same_entry_without_duplicating(self):
        with patch.object(job_per_source.db, "_request", side_effect=self.fake.request):
            job_per_source.set_source(7, "tiktok", {"status": "running", "startedAt": "t1"})
            job_per_source.set_source(
                7, "tiktok", {"status": "done", "finishedAt": "t2", "items": 3}
            )

        per_source = self.fake.payloads[7]["perSource"]
        self.assertEqual(list(per_source), ["tiktok"])
        entry = per_source["tiktok"]
        self.assertEqual(entry["status"], "done")
        self.assertEqual(entry["startedAt"], "t1")
        self.assertEqual(entry["finishedAt"], "t2")
        self.assertEqual(entry["items"], 3)

    def test_multiple_sources_are_independent(self):
        with patch.object(job_per_source.db, "_request", side_effect=self.fake.request):
            job_per_source.set_source(7, "tiktok", {"status": "running"})
            job_per_source.set_source(7, "youtube", {"status": "skipped"})

        per_source = self.fake.payloads[7]["perSource"]
        self.assertEqual(sorted(per_source), ["tiktok", "youtube"])
        self.assertEqual(per_source["youtube"]["status"], "skipped")

    def test_missing_or_zero_job_id_is_noop(self):
        for value in (None, 0, "0", ""):
            with self.subTest(job_id=value):
                fake = FakeJobs({"q": "SEO"})
                with patch.object(job_per_source.db, "_request", side_effect=fake.request):
                    job_per_source.set_source(value, "tiktok", {"status": "running"})
                self.assertEqual(fake.calls, [])
                self.assertEqual(fake.payloads[7], {"q": "SEO"})

    def test_error_text_is_shortened_and_stored(self):
        error = "boom " * 200
        with patch.object(job_per_source.db, "_request", side_effect=self.fake.request):
            job_per_source.set_source(
                7, "tiktok", {"status": "error", "finishedAt": "t2", "error": error}
            )

        entry = self.fake.payloads[7]["perSource"]["tiktok"]
        self.assertEqual(entry["status"], "error")
        self.assertEqual(entry["finishedAt"], "t2")
        self.assertEqual(entry["error"], error[:500])
        self.assertEqual(len(entry["error"]), 500)

    def test_other_jobs_are_untouched(self):
        self.fake.payloads[9] = {"q": "OTHER"}
        with patch.object(job_per_source.db, "_request", side_effect=self.fake.request):
            job_per_source.set_source(7, "tiktok", {"status": "running"})
        self.assertEqual(self.fake.payloads[9], {"q": "OTHER"})


class _Cancel:
    def __init__(self, value):
        self.value = value

    def is_set(self):
        return self.value


class FetchLoopTests(unittest.TestCase):
    def test_reports_running_done_error_and_skipped(self):
        events = []
        collectors = {
            "youtube": lambda q, days: ([{"url": "u1"}], []),
            "tiktok": lambda q, mode, days: ([], ["tiktok down"]),
        }
        stamp = "2026-01-01T00:00:00Z"
        with (
            patch.object(server, "COLLECTORS", collectors),
            patch.object(server.runtime, "progress_set"),
            patch.object(server, "log_source"),
            patch.object(server, "now_iso", return_value=stamp),
        ):
            new_items, errors, cancelled = server._run_fetch_sources(
                ["youtube", "tiktok", "gnews"],
                "kw",
                "public",
                7,
                _Cancel(False),
                track=lambda src, patch_data: events.append((src, dict(patch_data))),
            )

        self.assertEqual(new_items, [{"url": "u1"}])
        self.assertEqual(errors, ["tiktok down", "gnews: not implemented yet"])
        self.assertFalse(cancelled)
        self.assertEqual(
            [src for src, _ in events], ["youtube", "youtube", "tiktok", "tiktok", "gnews"]
        )
        self.assertEqual(events[0][1], {"status": "running", "startedAt": stamp})
        self.assertEqual(
            events[1][1], {"status": "done", "finishedAt": stamp, "items": 1, "error": ""}
        )
        self.assertEqual(events[2][1]["status"], "running")
        self.assertEqual(events[3][1]["status"], "error")
        self.assertEqual(events[3][1]["items"], 0)
        self.assertEqual(events[3][1]["error"], "tiktok down")
        self.assertEqual(events[4][1], {"status": "skipped", "error": "gnews: not implemented yet"})

    def test_raising_collector_marks_error_and_propagates(self):
        events = []
        stamp = "2026-01-01T00:00:00Z"

        def boom(q, days):
            raise RuntimeError("collector crashed")

        with (
            patch.object(server, "COLLECTORS", {"youtube": boom}),
            patch.object(server.runtime, "progress_set"),
            patch.object(server, "log_source") as log_source,
            patch.object(server, "now_iso", return_value=stamp),
        ):
            with self.assertRaisesRegex(RuntimeError, "collector crashed"):
                server._run_fetch_sources(
                    ["youtube"],
                    "kw",
                    "public",
                    7,
                    _Cancel(False),
                    track=lambda src, patch_data: events.append((src, dict(patch_data))),
                )

        self.assertEqual([src for src, _ in events], ["youtube", "youtube"])
        self.assertEqual(events[0][1], {"status": "running", "startedAt": stamp})
        self.assertEqual(
            events[1][1],
            {"status": "error", "finishedAt": stamp, "error": "collector crashed"},
        )
        log_source.assert_not_called()

    def test_cancel_stops_before_any_collector(self):
        events = []

        def explode(*args):
            raise AssertionError("collector must not run when cancelled")

        with (
            patch.object(server, "COLLECTORS", {"youtube": explode}),
            patch.object(server.runtime, "progress_set"),
            patch.object(server, "log_source"),
        ):
            new_items, errors, cancelled = server._run_fetch_sources(
                ["youtube"],
                "kw",
                "public",
                7,
                _Cancel(True),
                track=lambda src, patch_data: events.append(src),
            )

        self.assertTrue(cancelled)
        self.assertEqual((new_items, errors, events), ([], [], []))


if __name__ == "__main__":
    unittest.main()
