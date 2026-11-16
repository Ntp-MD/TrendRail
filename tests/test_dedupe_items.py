"""dedupe_items: grouping and keeper selection for case-variant duplicate items."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "backend"))

from scripts import dedupe_items  # noqa: E402


def row(**over):
    base = {
        "id": "00000000-0000-0000-0000-000000000001",
        "workspace_id": "ws-1",
        "keyword": "Nvidia",
        "keyword_key": "nvidia",
        "canonical_url": "https://example.com/story",
        "record_id": None,
        "created_at": "2026-11-10T04:20:44+00:00",
        "score": 0,
        "archived_at": None,
        "deleted_at": None,
    }
    base.update(over)
    return base


class DedupeItemsTests(unittest.TestCase):
    def test_identity_reads_keyword_key_directly(self):
        # `keyword_key` is `generated always`, so identity reads it as-is and never
        # recomputes it from `keyword` (which could diverge from the stored value).
        self.assertEqual(
            dedupe_items.identity(row(keyword_key="nvidia", keyword="  NVIDIA ")),
            ("ws-1", "nvidia", "https://example.com/story"),
        )

    def test_single_rows_are_not_duplicates(self):
        first = row(id="a")
        other = row(id="b", canonical_url="https://example.com/other")
        self.assertEqual(dedupe_items.plan([first, other]), [])

    def test_keeps_the_row_with_lineage(self):
        legacy = row(id="legacy")
        collected = row(id="collected", record_id="rec-1")
        plan = dedupe_items.plan([legacy, collected])
        self.assertEqual(len(plan), 1)
        keeper, losers = plan[0]
        self.assertEqual(keeper["id"], "collected")
        self.assertEqual([item["id"] for item in losers], ["legacy"])

    def test_prefers_the_live_row_over_trashed(self):
        trashed = row(id="trashed", keyword="nvidia", deleted_at="2026-11-15T00:00:00+00:00")
        live = row(id="live", created_at="2026-11-10T00:00:00+00:00")
        keeper, losers = dedupe_items.plan([trashed, live])[0]
        self.assertEqual(keeper["id"], "live")
        self.assertEqual([item["id"] for item in losers], ["trashed"])

    def test_newest_wins_when_lineage_ties(self):
        older = row(id="older", created_at="2026-11-10T00:00:00+00:00")
        newer = row(id="newer", created_at="2026-11-14T00:00:00+00:00")
        keeper, _ = dedupe_items.plan([older, newer])[0]
        self.assertEqual(keeper["id"], "newer")

    def test_id_breaks_the_final_tie(self):
        # Identical on live/archived/lineage/created_at/score: the larger id wins so the
        # keeper is fully deterministic and never depends on fetch order.
        a = row(id="aaa", created_at="2026-11-10T00:00:00+00:00", score=0)
        z = row(id="zzz", created_at="2026-11-10T00:00:00+00:00", score=0)
        keeper, _ = dedupe_items.plan([a, z])[0]
        self.assertEqual(keeper["id"], "zzz")

    def test_separate_workspaces_are_not_duplicates(self):
        one = row(id="a", workspace_id="ws-1")
        two = row(id="b", workspace_id="ws-2")
        self.assertEqual(dedupe_items.plan([one, two]), [])


if __name__ == "__main__":
    unittest.main()
