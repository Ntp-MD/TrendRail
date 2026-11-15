"""Workspace verification script checks (pure data, no Supabase)."""

from __future__ import annotations

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from scripts.verify_workspaces import NULL_WORKSPACE_TABLES, collect_issues  # noqa: E402

HASH = "a" * 64


def clean_data() -> dict[str, list[dict]]:
    owner = "00000000-0000-0000-0000-000000000001"
    workspace = "10000000-0000-0000-0000-000000000001"
    shared_workspace = "10000000-0000-0000-0000-000000000002"
    other_owner = "00000000-0000-0000-0000-000000000002"
    member = "00000000-0000-0000-0000-000000000003"
    data: dict[str, list[dict]] = {
        "workspaces": [
            {"id": workspace, "owner_id": owner, "deleted_at": None},
            {"id": shared_workspace, "owner_id": other_owner, "deleted_at": None},
        ],
        "workspace_members": [
            {"workspace_id": workspace, "user_id": owner, "is_owner": True, "status": "active"},
            {
                "workspace_id": shared_workspace,
                "user_id": other_owner,
                "is_owner": True,
                "status": "active",
            },
            {
                "workspace_id": shared_workspace,
                "user_id": member,
                "is_owner": False,
                "status": "active",
            },
        ],
        "workspace_roles": [
            {
                "workspace_id": workspace,
                "name": "admin",
                "permissions": ["items.view", "items.manage"],
            }
        ],
        "workspace_invites": [{"token_hash": HASH}],
        "account_invites": [{"token_hash": HASH}],
        "workspace_shares": [{"token_hash": HASH}],
    }
    for table in NULL_WORKSPACE_TABLES:
        data[table] = [{"workspace_id": workspace}]
    return data


class VerifyWorkspacesTests(unittest.TestCase):
    def test_clean_data_has_no_issues(self) -> None:
        self.assertEqual(collect_issues(clean_data()), [])

    def test_null_workspace_is_reported(self) -> None:
        data = clean_data()
        data["items"] = [{"workspace_id": None}]
        issues = collect_issues(data)
        self.assertTrue(
            any("items" in issue and "without workspace_id" in issue for issue in issues)
        )

    def test_owner_shared_and_token_limits_are_reported(self) -> None:
        data = clean_data()
        owner = "00000000-0000-0000-0000-000000000001"
        workspaces = [{"id": f"w{i}", "owner_id": owner, "deleted_at": None} for i in range(4)]
        data["workspaces"] = workspaces
        data["workspace_members"] = [
            {"workspace_id": row["id"], "user_id": owner, "is_owner": True, "status": "active"}
            for row in workspaces
        ]
        data["workspace_members"].extend(
            [
                {
                    "workspace_id": "w0",
                    "user_id": "00000000-0000-0000-0000-000000000009",
                    "is_owner": False,
                    "status": "active",
                },
            ]
        )
        data["workspace_roles"] = [
            {"workspace_id": "w0", "name": "bad", "permissions": ["workspace.delete"]}
        ]
        data["workspace_invites"] = [{"token_hash": "not-a-hash"}]
        issues = collect_issues(data)
        self.assertTrue(any("4 active workspaces" in issue for issue in issues))
        self.assertTrue(any("owner-only" in issue for issue in issues))
        self.assertTrue(any("token_hash" in issue for issue in issues))

    def test_owner_membership_mismatch_is_reported(self) -> None:
        data = clean_data()
        data["workspace_members"][0]["user_id"] = "00000000-0000-0000-0000-000000000099"
        issues = collect_issues(data)
        self.assertTrue(any("owner membership does not match" in issue for issue in issues))


if __name__ == "__main__":
    unittest.main()
