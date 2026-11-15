"""Read-only post-migration checks for the workspace multi-tenant rollout.

Run after applying `supabase/migrations/20261115000000_workspaces.sql` (and the share
migration) and before enabling `WORKSPACES_ENABLED=1`:

    python scripts/verify_workspaces.py            # report only
    python scripts/verify_workspaces.py --strict   # exit 1 on any issue

Uses the service role from the environment (same vars as the collector); it never writes.
"""

from __future__ import annotations

import argparse
import pathlib
import re
import sys
from collections import Counter, defaultdict

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

from backend import db  # noqa: E402

NULL_WORKSPACE_TABLES = (
    "items",
    "profiles",
    "keyword_stats",
    "source_status",
    "collector_records",
    "collector_item_links",
    "collector_state",
    "jobs",
)
ALL_TABLES = (
    "workspaces",
    "workspace_members",
    "workspace_roles",
    "workspace_invites",
    "account_invites",
    "workspace_shares",
    *NULL_WORKSPACE_TABLES,
)
OWNER_ONLY = {
    "roles.manage",
    "workspace.settings",
    "workspace.delete",
    "workspace.transfer",
}
TOKEN_HASH_RE = re.compile(r"^[0-9a-f]{64}$")


def _active_workspaces(workspaces: list[dict]) -> list[dict]:
    return [row for row in workspaces if not row.get("deleted_at")]


def collect_issues(data: dict[str, list[dict]]) -> list[str]:
    """Pure checks over fetched rows; returns human-readable issue strings."""
    issues: list[str] = []
    active = _active_workspaces(data.get("workspaces", []))
    workspace_owner = {row.get("id"): row.get("owner_id") for row in data.get("workspaces", [])}

    for table in NULL_WORKSPACE_TABLES:
        rows = data.get(table, [])
        nulls = [row for row in rows if not row.get("workspace_id")]
        if nulls:
            issues.append(f"{table}: {len(nulls)} row(s) without workspace_id")

    owned = Counter(row.get("owner_id") for row in active if row.get("owner_id"))
    for owner_id, count in owned.items():
        if count > 3:
            issues.append(f"owner {owner_id}: {count} active workspaces (limit 3)")

    owners_by_workspace: dict[str, list[dict]] = defaultdict(list)
    for row in data.get("workspace_members", []):
        if row.get("status") == "active" and row.get("is_owner"):
            owners_by_workspace[row.get("workspace_id")].append(row)
    active_ids = {row.get("id") for row in active}
    for workspace_id in active_ids:
        owners = owners_by_workspace.get(workspace_id, [])
        if len(owners) != 1:
            issues.append(f"workspace {workspace_id}: {len(owners)} active owner membership(s)")
        elif owners[0].get("user_id") != workspace_owner.get(workspace_id):
            issues.append(f"workspace {workspace_id}: owner membership does not match owner_id")

    shared = Counter()
    for row in data.get("workspace_members", []):
        if row.get("status") != "active" or row.get("is_owner"):
            continue
        workspace_id = row.get("workspace_id")
        owner_id = workspace_owner.get(workspace_id)
        if workspace_id not in active_ids or not owner_id:
            continue
        if owner_id != row.get("user_id"):
            shared[row.get("user_id")] += 1
    for user_id, count in shared.items():
        if count > 2:
            issues.append(f"account {user_id}: {count} shared memberships (limit 2)")

    for role in data.get("workspace_roles", []):
        forbidden = OWNER_ONLY.intersection(role.get("permissions") or [])
        if forbidden:
            issues.append(
                f"role {role.get('name')} in {role.get('workspace_id')}: owner-only "
                f"permissions {sorted(forbidden)}"
            )

    for table in ("workspace_invites", "account_invites", "workspace_shares"):
        for row in data.get(table, []):
            token_hash = str(row.get("token_hash") or "")
            if not TOKEN_HASH_RE.match(token_hash):
                issues.append(f"{table}: token_hash is not a stored sha256 hash")

    return issues


def load_data() -> tuple[dict[str, list[dict]], list[str]]:
    data: dict[str, list[dict]] = {}
    missing: list[str] = []
    for table in ALL_TABLES:
        try:
            data[table] = db._select(table)
        except Exception as exc:  # noqa: BLE001 - missing schema is reported, not raised
            missing.append(f"{table}: {exc}")
            data[table] = []
    return data, missing


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify the workspace migration (read-only).")
    parser.add_argument("--strict", action="store_true", help="exit 1 when issues are found")
    args = parser.parse_args(argv)

    if not db.configured():
        print(
            "missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_USER_ID",
            file=sys.stderr,
        )
        return 1

    data, missing = load_data()
    issues = collect_issues(data)
    print(
        f"workspaces={len(data.get('workspaces', []))} "
        f"members={len(data.get('workspace_members', []))} "
        f"items={len(data.get('items', []))} "
        f"shares={len(data.get('workspace_shares', []))}"
    )
    for problem in missing:
        print(f"MISSING TABLE {problem}")
    for issue in issues:
        print(f"ISSUE {issue}")
    if not issues and not missing:
        print("OK: workspace invariants hold")
    if args.strict and (issues or missing):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
