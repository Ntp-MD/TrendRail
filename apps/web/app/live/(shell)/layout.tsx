import { type ReactNode, Suspense } from "react";

import { LanguageToggle } from "@/components/i18n/language-toggle";
import { Freshness } from "@/components/live/freshness";
import { JobIndicator } from "@/components/live/job-indicator";
import { MobileNav } from "@/components/live/mobile-nav";
import { Onboarding } from "@/components/live/onboarding";
import { PageTitle } from "@/components/live/page-title";
import { Sidebar } from "@/components/live/sidebar";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { ToastHost } from "@/components/live/toast-host";
import { UserMenu } from "@/components/live/user-menu";
import { WorkspaceSwitcher } from "@/components/live/workspace-switcher";
import { getCounts } from "@/lib/data/counts";
import { latestItemAt } from "@/lib/data/freshness";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { readToast } from "@/lib/toast";
import { appVariant, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { workspaceSlotState } from "@/lib/workspaces/limits";

export const dynamic = "force-dynamic";

export default async function LiveLayout({ children }: { children: ReactNode }) {
  const variant = appVariant();
  // Mockup renders the same shell with fixture data (no login, no Supabase); only the
  // account lookup needs prod.
  const writable = isWritable();

  let accountName = "";
  let accountEmail = "";
  let accountId: string | null = null;
  if (variant === "prod") {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const metadata = user?.user_metadata as Record<string, unknown> | undefined;
      accountName =
        (typeof metadata?.full_name === "string" && metadata.full_name) ||
        (typeof metadata?.name === "string" && metadata.name) ||
        user?.email?.split("@")[0] ||
        "Account";
      accountEmail = user?.email ?? "";
      accountId = user?.id ?? null;
    } catch {
      // Auth is guarded by the proxy; keep the shell usable if lookup fails.
    }
  }

  let counts = { items: 0, sources: 0, archive: 0, ads: 0 };
  try {
    counts = await getCounts();
  } catch {
    // Supabase not configured yet: shell still renders.
  }

  let updatedAt: string | null = null;
  try {
    updatedAt = await latestItemAt();
  } catch {
    // Freshness is optional: the shell still renders without it.
  }

  const toast = await readToast();
  const workspaceContext = await getWorkspaceContext();
  const workspaceSlots = workspaceSlotState({
    owned: workspaceContext.memberships.filter((membership) => membership.isOwner).length,
    shared: workspaceContext.memberships.filter((membership) => !membership.isOwner).length,
  });
  // Collection starts at Profiles for accounts that can manage sources or run collects.
  const collectionPermissions = workspaceContext.workspace?.permissions ?? [];
  const collectionEntry: "profiles" | "sources" =
    writable &&
    (workspaceContext.workspace?.isOwner === true ||
      collectionPermissions.includes("sources.manage") ||
      collectionPermissions.includes("collect.run"))
      ? "profiles"
      : "sources";

  return (
    <>
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <link rel="stylesheet" href="/assets/css/user-menu.css" />
      <a className="skip-link" href="#live-content">
        Skip to content
      </a>
      <div className="app">
        <Sidebar counts={counts} writable={writable} />
        <div className="main" id="top">
          <div className="topbar">
            <Suspense fallback={<h1>TrendRail</h1>}>
              <PageTitle />
            </Suspense>
            <div className="top-actions">
              {workspaceContext.enabled && workspaceContext.workspace ? (
                <WorkspaceSwitcher
                  memberships={workspaceContext.memberships}
                  activeId={workspaceContext.workspace.workspaceId}
                  canCreate={workspaceSlots.canCreateOwned}
                  summary={workspaceSlots.summary}
                />
              ) : null}
              {workspaceContext.enabled && !workspaceContext.workspace ? (
                <span className="workspace-pill" title="No workspace access">
                  No workspace access
                </span>
              ) : null}
              <JobIndicator writable={writable} />
              <Freshness at={updatedAt} />
              <LanguageToggle compact />
              <ThemeToggle />
              <UserMenu
                mode={variant === "prod" ? "prod" : "public"}
                name={accountName}
                email={accountEmail}
              />
            </div>
          </div>
          <MobileNav writable={writable} collectionEntry={collectionEntry} />
          <ToastHost toast={toast} />
          <Onboarding accountId={accountId ?? workspaceContext.accountId} />
          <div id="live-content">{children}</div>
        </div>
      </div>
    </>
  );
}
