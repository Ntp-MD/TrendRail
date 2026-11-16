"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { workspaceSwitchNext } from "@/lib/settings-section";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { WORKSPACE_COOKIE } from "@/lib/workspaces/selection";

/** Persist the active workspace and return to the current page (flag-on only). */
export async function selectWorkspace(form: FormData): Promise<void> {
  const requested = String(form.get("workspace") ?? "");
  const next = workspaceSwitchNext(String(form.get("next") ?? "/live"));

  const context = await getWorkspaceContext();
  const allowed = context.memberships.some((membership) => membership.workspaceId === requested);
  if (!context.enabled || !allowed) redirect(next);

  const store = await cookies();
  store.set(WORKSPACE_COOKIE, requested, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect(next);
}
