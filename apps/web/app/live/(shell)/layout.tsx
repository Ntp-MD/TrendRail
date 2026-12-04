import { cookies } from "next/headers";
import { type ReactNode, Suspense } from "react";
import { T } from "@/components/i18n/language-provider";
import { Freshness } from "@/components/live/freshness";
import { GetStartedButton } from "@/components/live/get-started";
import { JobIndicator, JobStatusMenu } from "@/components/live/job-indicator";
import { MobileNav } from "@/components/live/mobile-nav";
import { PageTitle, TopbarBreadcrumb } from "@/components/live/page-title";
import { QueueActivityProvider } from "@/components/live/queue-activity";
import { Sidebar } from "@/components/live/sidebar";
import { SidebarToggle } from "@/components/live/sidebar-toggle";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { ToastHost } from "@/components/live/toast-host";
import { UsageBar } from "@/components/live/usage-bar";
import { UserMenu } from "@/components/live/user-menu";
import { WorkspaceSearch } from "@/components/live/workspace-search";
import { WorkspaceSwitcher } from "@/components/live/workspace-switcher";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { type Counts, getCounts } from "@/lib/data/counts";
import { latestItemAt } from "@/lib/data/freshness";
import { getWorkspaceUsage } from "@/lib/data/usage";
import { getStartProgress } from "@/lib/get-started";
import { getLang } from "@/lib/i18n-server";
import { MOCK_QUEUE_ACTIVITY, MOCK_RUNNING_JOB } from "@/lib/mock/fixtures";
import { THEME_COOKIE } from "@/lib/theme";
import { readToast } from "@/lib/toast";
import { appVariant, isOpenAccess, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { workspaceSlotState } from "@/lib/workspaces/limits";

export const dynamic = "force-dynamic";

const ZERO_COUNTS: Counts = { items: 0, sources: 0, archive: 0, ads: 0 };

export default async function LiveLayout({ children }: { children: ReactNode }) {
  const variant = appVariant();
  // Mockup renders the same shell with fixture data (no login, no Supabase); only the
  // account lookup needs prod.
  const writable = isWritable();
  const showManagementLinks = writable || variant === "mockup";

  let accountName = "";
  let accountEmail = "";
  let accountId: string | null = null;
  if (variant === "prod") {
    // Shared per-request verified user (same read as workspace context and Settings).
    const user = await getVerifiedUser();
    accountName = user.name || "Account";
    accountEmail = user.email;
    accountId = user.id;
  }

  // Workspace context gates every scoped read, so it must finish before protected HTML.
  // Toast is unscoped UI state and reads alongside it. The optional shell reads share this
  // one batch: streaming them into the topbar after first paint re-wrapped its action row on
  // phones and pushed the page down (layout shift), so the shell renders complete instead.
  const countsPromise = getCounts().catch(() => ZERO_COUNTS);
  const [toast, workspaceContext, counts, latestAt, usage, startProgress, lang] = await Promise.all(
    [
      readToast(),
      getWorkspaceContext(),
      countsPromise,
      latestItemAt().catch(() => null),
      getWorkspaceUsage().catch(() => null),
      countsPromise.then((value) => getStartProgress(value.items > 0)),
      getLang(),
    ],
  );
  const workspaceSlots = workspaceSlotState({
    owned: workspaceContext.memberships.filter((membership) => membership.isOwner).length,
    shared: workspaceContext.memberships.filter((membership) => !membership.isOwner).length,
  });
  // Collection starts at Profiles for accounts that can manage sources or run collects.
  const collectionPermissions = workspaceContext.workspace?.permissions ?? [];
  const collectionEntry: "profiles" | "sources" =
    variant === "mockup" ||
    (writable &&
      (workspaceContext.workspace?.isOwner === true ||
        collectionPermissions.includes("sources.manage") ||
        collectionPermissions.includes("collect.run")))
      ? "profiles"
      : "sources";

  const allowCancel =
    !workspaceContext.enabled ||
    workspaceContext.workspace?.isOwner === true ||
    collectionPermissions.includes("collect.run");
  // Queue is owner-only discovery: viewers (items.view) never see jobs nav, chip, or toast.
  // Root cause was gating on deployment variant (prod) instead of capability (collect.run).
  const canViewQueue = variant === "mockup" || (writable && allowCancel);
  // Changing account or workspace drops the previous scope's job and pending requests.
  const jobKey = `${variant}|${workspaceContext.accountId ?? accountId ?? ""}|${
    workspaceContext.workspace?.workspaceId ?? ""
  }`;

  return (
    <QueueActivityProvider
      key={jobKey}
      initial={variant === "mockup" ? MOCK_QUEUE_ACTIVITY : null}
      showMonitor={variant === "mockup"}
    >
      <a className="skip-link" href="#live-content">
        Skip to content
      </a>
      <div className="app">
        <Sidebar counts={counts} writable={showManagementLinks} canViewQueue={canViewQueue} />
        <main className="main" id="top">
          <header className="topbar">
            <div className="topbar-left">
              <SidebarToggle lang={lang} />
              <MobileNav
                writable={showManagementLinks}
                collectionEntry={collectionEntry}
                canViewQueue={canViewQueue}
              />
              <Suspense fallback={<span className="topbar-crumb">TrendRail</span>}>
                <TopbarBreadcrumb />
              </Suspense>
              <span className="topbar-sep" aria-hidden="true" />
              <div className="topbar-status">
                <UsageBar usage={usage} lang={lang} />
                <Freshness at={latestAt} />
              </div>
            </div>
            <div className="top-actions">
              <WorkspaceSearch lang={lang} />
              {variant === "mockup" ? (
                <span className="workspace-pill">
                  <T th="ข้อมูลตัวอย่าง" />
                </span>
              ) : null}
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
              <GetStartedButton progress={startProgress} />
              <ThemeToggle initiallyDark={(await cookies()).get(THEME_COOKIE)?.value === "dark"} />
              {variant !== "mockup" && !isOpenAccess() && (
                <UserMenu
                  mode={variant === "prod" ? "prod" : "public"}
                  name={accountName}
                  email={accountEmail}
                />
              )}
              {variant !== "mockup" && isOpenAccess() ? (
                <span className="workspace-pill">
                  <T th="เปิดให้ทุกคน" />
                </span>
              ) : null}
            </div>
          </header>
          <div className="main-body">
            <div className="topbar-heading">
              <Suspense fallback={<h1>TrendRail</h1>}>
                <PageTitle />
              </Suspense>
              {variant === "mockup" ? (
                <JobStatusMenu
                  job={MOCK_RUNNING_JOB}
                  workerOnline={null}
                  allowCancel={false}
                  preview
                />
              ) : writable && canViewQueue ? (
                <Suspense fallback={null}>
                  <JobIndicator key={jobKey} allowCancel={allowCancel} />
                </Suspense>
              ) : null}
            </div>
            <ToastHost toast={toast} />
            <div id="live-content" tabIndex={-1}>
              {children}
            </div>
          </div>
        </main>
      </div>
    </QueueActivityProvider>
  );
}
