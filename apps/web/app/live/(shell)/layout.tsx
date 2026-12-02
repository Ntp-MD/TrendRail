import Form from "next/form";
import { type ReactNode, Suspense } from "react";
import { T } from "@/components/i18n/language-provider";
import { LanguageToggle } from "@/components/i18n/language-toggle";
import { Freshness } from "@/components/live/freshness";
import { GetStartedButton } from "@/components/live/get-started";
import { JobIndicator, JobStatusMenu } from "@/components/live/job-indicator";
import { MobileNav } from "@/components/live/mobile-nav";
import { Onboarding } from "@/components/live/onboarding";
import { PageTitle } from "@/components/live/page-title";
import { QueueActivityProvider } from "@/components/live/queue-activity";
import { Sidebar } from "@/components/live/sidebar";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { ToastHost } from "@/components/live/toast-host";
import { UsageBar } from "@/components/live/usage-bar";
import { UserMenu } from "@/components/live/user-menu";
import { WorkspaceSwitcher } from "@/components/live/workspace-switcher";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { type Counts, getCounts } from "@/lib/data/counts";
import { latestItemAt } from "@/lib/data/freshness";
import { getWorkspaceUsage } from "@/lib/data/usage";
import { getStartProgress } from "@/lib/get-started";
import { getLang } from "@/lib/i18n-server";
import { MOCK_QUEUE_ACTIVITY, MOCK_RUNNING_JOB } from "@/lib/mock/fixtures";
import { readToast } from "@/lib/toast";
import { appVariant, isWritable } from "@/lib/variant";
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
      <link rel="stylesheet" href="/assets/css/user-menu.css" />
      {/* Route-group stylesheets load with the shell, before any page content. A page-owned
          <link> was discovered only when that page streamed, so its rules repainted content
          after first paint (measured CLS on /live/items and Settings in the production build). */}
      <link rel="stylesheet" href="/assets/css/layout-items.css" />
      <link rel="stylesheet" href="/assets/css/layout-analysis.css" />
      <link rel="stylesheet" href="/assets/css/layout-overview.css" />
      <link rel="stylesheet" href="/assets/css/layout-workspace.css" />
      <a className="skip-link" href="#live-content">
        Skip to content
      </a>
      <div className="app">
        <Sidebar
          counts={counts}
          writable={showManagementLinks}
          lockAnalysis={variant !== "mockup"}
        />
        <main className="main" id="top">
          <header className="topbar">
            <Form className="workspace-search" action="/live/items" role="search">
              <label htmlFor="workspace-search" className="visually-hidden"><T th="ค้นหา" /></label>
              <button type="submit" aria-label={lang === "th" ? "ค้นหา" : "Search"}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
              </button>
              <input id="workspace-search" type="search" name="q" placeholder={lang === "th" ? "ค้นหารายการในพื้นที่ทำงาน" : "Search workspace items"} />
            </Form>
            <div className="topbar-status">
              <UsageBar usage={usage} lang={lang} />
              <Freshness at={latestAt} />
            </div>
            <div className="top-actions">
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
              <LanguageToggle compact />
              <ThemeToggle />
              {variant !== "mockup" && (
                <UserMenu
                  mode={variant === "prod" ? "prod" : "public"}
                  name={accountName}
                  email={accountEmail}
                />
              )}
            </div>
          </header>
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
              ) : writable ? (
                <Suspense fallback={null}>
                  <JobIndicator key={jobKey} allowCancel={allowCancel} />
                </Suspense>
              ) : null}
            </div>
          <MobileNav
            writable={showManagementLinks}
            collectionEntry={collectionEntry}
            lockAnalysis={variant !== "mockup"}
          />
          <ToastHost toast={toast} />
          <Onboarding
            accountId={accountId ?? workspaceContext.accountId}
            canRun={writable && allowCancel}
          />
          <div id="live-content" tabIndex={-1}>
            {children}
          </div>
        </main>
      </div>
    </QueueActivityProvider>
  );
}
