"use client";

import { usePathname } from "next/navigation";

import { selectWorkspace } from "@/app/live/(shell)/workspace-actions";
import { membershipLabel, type WorkspaceMembership } from "@/lib/workspaces/selection";

export function WorkspaceSwitcher({
  memberships,
  activeId,
}: {
  memberships: WorkspaceMembership[];
  activeId: string;
}) {
  const pathname = usePathname();
  if (memberships.length < 2) {
    return (
      <span className="workspace-pill" title="Workspace">
        {memberships[0]?.name ?? "Workspace"}
      </span>
    );
  }

  return (
    <form className="workspace-switcher" action={selectWorkspace}>
      <input type="hidden" name="next" value={pathname} />
      <select name="workspace" defaultValue={activeId} aria-label="Workspace">
        {memberships.map((membership) => (
          <option key={membership.workspaceId} value={membership.workspaceId}>
            {membershipLabel(membership)}
          </option>
        ))}
      </select>
      <button className="btn btn-ghost" type="submit">
        เปลี่ยน
      </button>
    </form>
  );
}
