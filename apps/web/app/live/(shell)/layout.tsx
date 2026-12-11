import { cookies } from "next/headers";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { T } from "@/components/i18n/language-provider";
import { LanguageToggle } from "@/components/i18n/language-toggle";
import { Freshness } from "@/components/live/freshness";
import { GetStartedButton } from "@/components/live/get-started";
import { JobIndicator } from "@/components/live/job-indicator";
import { MobileNav } from "@/components/live/mobile-nav";
import { PageTitle, TopbarBreadcrumb } from "@/components/live/page-title";
import { QueueActivityProvider } from "@/components/live/queue-activity";
import { Sidebar } from "@/components/live/sidebar";
import { SidebarToggle } from "@/components/live/sidebar-toggle";
import { TableScrollFade } from "@/components/live/table-scroll-fade";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { ToastHost } from "@/components/live/toast-host";
import { UsageBar } from "@/components/live/usage-bar";
import { UserMenu } from "@/components/live/user-menu";
import { WorkspaceSearch } from "@/components/live/workspace-search";
import { WorkspaceSwitcher } from "@/components/live/workspace-switcher";
import { getStrictOwnerSession } from "@/lib/auth/admin-session";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { readCountsResult } from "@/lib/data/counts";
import { latestItemAt } from "@/lib/data/freshness";
import { getWorkspaceUsage } from "@/lib/data/usage";
import { getStartProgress } from "@/lib/get-started";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { THEME_COOKIE } from "@/lib/theme";
import { readToast } from "@/lib/toast";
import { appVariant, isOpenAccess, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { workspaceSlotState } from "@/lib/workspaces/limits";

export const dynamic = "force-dynamic";

export default async function LiveLayout({ children }: { children: ReactNode }) {
  const variant = appVariant();
  const writable = isWritable();
  const showManagementLinks = writable;

  // Workspace context gates every scoped read, so it must finish before protected HTML.
  // Toast is unscoped UI state and reads alongside it. The optional shell reads share this
  // one batch: streaming them into the topbar after first paint re-wrapped its action row on
  // phones and pushed the page down (layout shift), so the shell renders complete instead.
  // The verified user is the same per-request read used by workspace context and Settings.
  // Counts keep their read status so a failed or unavailable read never renders as zero
  // badges; navigation and onboarding still render during those states.
  const countsPromise = readCountsResult();
  const [
    toast,
    workspaceContext,
    counts,
    latestAt,
    usage,
    startProgress,
    lang,
    user,
    cookieStore,
    strictOwnerSession,
  ] = await Promise.all([
    readToast(),
    getWorkspaceContext(),
    countsPromise,
    latestItemAt().catch(() => null),
    getWorkspaceUsage().catch(() => null),
    countsPromise.then((result) =>
      getStartProgress(result.status === "ok" && result.value.items > 0),
    ),
    getLang(),
    variant === "prod" ? getVerifiedUser() : Promise.resolve(null),
    cookies(),
    // Strict gate: only a real owner session shows /admin nav. Open Access
    // (synthetic owner in getVerifiedUser) never counts here.
    getStrictOwnerSession(),
  ]);
  const strictOwner = strictOwnerSession.status === "owner";

  let accountName = "";
  let accountEmail = "";
  let accountId: string | null = null;
  if (user) {
    accountName = user.name || "Account";
    accountEmail = user.email;
    accountId = user.id;
  }
  const workspaceSlots = workspaceSlotState({
    owned: workspaceContext.memberships.filter((membership) => membership.isOwner).length,
    shared: workspaceContext.memberships.filter((membership) => !membership.isOwner).length,
  });
  const workspaceSwitcher =
    workspaceContext.enabled && workspaceContext.workspace
      ? {
          memberships: workspaceContext.memberships,
          activeId: workspaceContext.workspace.workspaceId,
          canCreate: workspaceSlots.canCreateOwned,
          summary: workspaceSlots.summary,
        }
      : undefined;
  const collectionPermissions = workspaceContext.workspace?.permissions ?? [];

  const allowCancel =
    !workspaceContext.enabled ||
    workspaceContext.workspace?.isOwner === true ||
    collectionPermissions.includes("collect.run");
  // Queue is owner-only discovery: viewers (items.view) never see jobs nav, chip, or toast.
  // Root cause was gating on deployment variant (prod) instead of capability (collect.run).
  const canViewQueue = writable && allowCancel;
  // Changing account or workspace drops the previous scope's job and pending requests.
  const jobKey = `${variant}|${workspaceContext.accountId ?? accountId ?? ""}|${
    workspaceContext.workspace?.workspaceId ?? ""
  }`;

  return (
    <QueueActivityProvider key={jobKey} initial={null} showMonitor={false}>
      <a className="skip-link" href="#live-content">
        {lang === "th" ? "ข้ามไปยังเนื้อหา" : "Skip to content"}
      </a>
      <div className="app">
        <Sidebar
          counts={counts}
          writable={showManagementLinks}
          canViewQueue={canViewQueue}
          showAdmin={strictOwner}
        />
        <main className="main" id="top">
          <header className="topbar">
            <div className="topbar-left">
              <SidebarToggle lang={lang} />
              <MobileNav
                writable={showManagementLinks}
                canViewQueue={canViewQueue}
                workspaceSwitcher={workspaceSwitcher}
                counts={counts}
                showAdmin={strictOwner}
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
              {workspaceSwitcher ? <WorkspaceSwitcher {...workspaceSwitcher} /> : null}
              {workspaceContext.enabled && !workspaceContext.workspace ? (
                <span className="workspace-status" title={tr(lang, "ไม่มีสิทธิ์เข้าถึงพื้นที่ทำงาน")}>
                  {tr(lang, "ไม่มีสิทธิ์เข้าถึงพื้นที่ทำงาน")}
                </span>
              ) : null}
              <GetStartedButton progress={startProgress} />
              <LanguageToggle />
              <ThemeToggle initiallyDark={cookieStore.get(THEME_COOKIE)?.value === "dark"} />
              {!isOpenAccess() && (
                <UserMenu
                  mode={variant === "prod" ? "prod" : "public"}
                  name={accountName}
                  email={accountEmail}
                />
              )}
              {isOpenAccess() ? (
                <Link
                  href="/login?preview=1"
                  className="workspace-status workspace-status-link"
                  title={tr(lang, "เปิดดูตัวอย่างหน้าเข้าสู่ระบบ")}
                >
                  <T th="เปิดให้ทุกคน" />
                </Link>
              ) : null}
            </div>
          </header>
          <div className="main-body">
            <div className="topbar-heading">
              <Suspense fallback={<h1>TrendRail</h1>}>
                <PageTitle />
              </Suspense>
              {writable && canViewQueue ? (
                <Suspense fallback={null}>
                  <JobIndicator key={jobKey} allowCancel={allowCancel} />
                </Suspense>
              ) : null}
            </div>
            <ToastHost toast={toast} />
            <TableScrollFade />
            <div id="live-content" tabIndex={-1}>
              {children}
            </div>
          </div>
        </main>
      </div>
    </QueueActivityProvider>
  );
}
