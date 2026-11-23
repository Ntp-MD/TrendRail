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
import { getStartProgress } from "@/lib/get-started";
import { MOCK_QUEUE_ACTIVITY, MOCK_RUNNING_JOB } from "@/lib/mock/fixtures";
import { readToast } from "@/lib/toast";
import { appVariant, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { workspaceSlotState } from "@/lib/workspaces/limits";

export const dynamic = "force-dynamic";

const ZERO_COUNTS: Counts = { items: 0, sources: 0, archive: 0, ads: 0 };

/** Optional shell reads stream in their own boundaries: a failed count/freshness read must
 *  not break navigation or the primary page content. */
async function ShellSidebar({ writable }: { writable: boolean }) {
  const counts = await getCounts().catch(() => ZERO_COUNTS);
  return <Sidebar counts={counts} writable={writable} />;
}

async function ShellFreshness() {
  const at = await latestItemAt().catch(() => null);
  return <Freshness at={at} />;
}

async function ShellGetStarted() {
  const counts = await getCounts().catch(() => ZERO_COUNTS);
  const startProgress = await getStartProgress(counts.items > 0);
  return <GetStartedButton progress={startProgress} />;
}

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
  // Toast is unscoped UI state and reads alongside it. Counts/freshness are optional and
  // independent: they stream in their own Suspense boundaries below, after the gate, so
  // they cannot hold up the primary page content.
  const [toast, workspaceContext] = await Promise.all([readToast(), getWorkspaceContext()]);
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
    <QueueActivityProvider key={jobKey} initial={variant === "mockup" ? MOCK_QUEUE_ACTIVITY : null}>
      <link rel="stylesheet" href="/assets/css/user-menu.css" />
      <a className="skip-link" href="#live-content">
        Skip to content
      </a>
      <div className="app">
        <Suspense fallback={<Sidebar counts={ZERO_COUNTS} writable={showManagementLinks} />}>
          <ShellSidebar writable={showManagementLinks} />
        </Suspense>
        <main className="main" id="top">
          <div className="topbar">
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
            <div className="top-actions">
              <Suspense fallback={null}>
                <UsageBar />
              </Suspense>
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
              <Suspense fallback={null}>
                <ShellFreshness />
              </Suspense>
              <Suspense fallback={null}>
                <ShellGetStarted />
              </Suspense>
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
          </div>
          <MobileNav writable={showManagementLinks} collectionEntry={collectionEntry} />
          <ToastHost toast={toast} />
          <Onboarding accountId={accountId ?? workspaceContext.accountId} />
          <div id="live-content" tabIndex={-1}>
            {children}
          </div>
        </main>
      </div>
    </QueueActivityProvider>
  );
}
