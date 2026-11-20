"""Exclusive browser-profile locks: double acquire, stale files, release, and context manager."""

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.profiles import ProfileBusy, ProfileLock  # noqa: E402


class ProfileLockTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_acquire_and_release(self):
        lock = ProfileLock(self.data_dir, "device-1", "tiktok")
        self.assertFalse(lock.is_locked)
        lock.acquire()
        self.assertTrue(lock.is_locked)
        self.assertTrue(lock.path.exists())
        lock.release()
        self.assertFalse(lock.is_locked)

    def test_a_second_holder_is_busy(self):
        first = ProfileLock(self.data_dir, "device-1", "tiktok")
        second = ProfileLock(self.data_dir, "device-1", "tiktok")
        first.acquire()
        try:
            with self.assertRaises(ProfileBusy):
                second.acquire()
            self.assertFalse(second.is_locked)
        finally:
            first.release()
        second.acquire()
        second.release()

    def test_same_instance_cannot_acquire_twice(self):
        lock = ProfileLock(self.data_dir, "device-1", "fbads")
        lock.acquire()
        try:
            with self.assertRaises(ProfileBusy):
                lock.acquire()
        finally:
            lock.release()

    def test_stale_lock_file_without_an_os_lock_is_tolerated(self):
        lock = ProfileLock(self.data_dir, "device-1", "ttads")
        lock.path.parent.mkdir(parents=True, exist_ok=True)
        lock.path.write_text("leftover from a crashed process\n", encoding="utf-8")
        lock.acquire()
        self.assertTrue(lock.is_locked)
        lock.release()

    def test_different_sources_do_not_share_a_lock(self):
        tiktok = ProfileLock(self.data_dir, "device-1", "tiktok")
        fbads = ProfileLock(self.data_dir, "device-1", "fbads")
        tiktok.acquire()
        try:
            fbads.acquire()
            fbads.release()
        finally:
            tiktok.release()

    def test_context_manager_releases_on_exception(self):
        lock = ProfileLock(self.data_dir, "device-1", "tiktok")
        with self.assertRaises(RuntimeError):
            with lock:
                self.assertTrue(lock.is_locked)
                raise RuntimeError("collection failed")
        self.assertFalse(lock.is_locked)

    def test_profile_identity_is_sanitized(self):
        lock = ProfileLock(self.data_dir, "../device/one", "tik tok")
        self.assertNotIn("..", lock.path.name)
        self.assertNotIn(" ", lock.path.name)


if __name__ == "__main__":
    unittest.main()
