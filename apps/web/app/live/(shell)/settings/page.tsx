import { ConfirmForm } from "@/components/live/confirm-form";
import { WorkspaceAdmin } from "@/components/live/workspace-admin";
import { isOwner } from "@/lib/auth/owner";
import { getCounts } from "@/lib/data/counts";
import { type CollectJob, listCollectJobs } from "@/lib/data/jobs";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { resolveSettingsSection } from "@/lib/settings-section";
import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";

import {
  cancelJob,
  collectProfile,
  createProfile,
  deleteProfile,
  importItems,
  pruneOld,
  updateOwnPassword,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    section?: string;
    collect?: string;
    cancel?: string;
    error?: string;
    workspaceInvite?: string;
    accountInvite?: string;
    shareLink?: string;
    workspaceError?: string;
    workspaceArchived?: string;
    workspaceRestored?: string;
    passwordSet?: string;
    passwordError?: string;
  }>;
}) {
  const sp = await searchParams;
  const section = resolveSettingsSection(sp.section, {
    passwordSet: sp.passwordSet,
    passwordError: sp.passwordError,
    workspaceInvite: sp.workspaceInvite,
    accountInvite: sp.accountInvite,
    workspaceError: sp.workspaceError,
    workspaceArchived: sp.workspaceArchived,
    workspaceRestored: sp.workspaceRestored,
    shareLink: sp.shareLink,
    collect: sp.collect,
    cancel: sp.cancel,
    error: sp.error,
  });
  const isFallback = section === null;
  const showsAccount = isFallback || section === "account";
  const showsWorkspace = isFallback || section === "workspace" || section === "share";
  const showsProfiles = isFallback || section === "profiles";
  const showsJobs = isFallback || section === "jobs";
  const showsData = isFallback || section === "data";

  // Focused sections read only their own data; Account reads no summary, counts,
  // members, share links, invitations or jobs.
  const [summary, counts] = await Promise.all([
    isFallback || section === "profiles" || section === "data"
      ? getSummary()
      : Promise.resolve(null),
    isFallback || section === "data" ? getCounts() : Promise.resolve(null),
  ]);
  const workspaceContext =
    showsWorkspace || section === "data" || section === "profiles" || section === "jobs"
      ? await getWorkspaceContext()
      : null;
  const caps = workspaceCapabilities(workspaceContext?.workspace ?? null);

  let jobs: CollectJob[] = [];
  let jobsUnavailable = false;
  if (isFallback || section === "jobs") {
    try {
      jobs = await listCollectJobs(5);
    } catch {
      // The jobs migration may not be applied yet; keep the rest of Settings usable.
      jobsUnavailable = true;
    }
  }

  let accountName = "—";
  let accountEmail = "—";
  let accountId: string | null = null;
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
      "—";
    accountEmail = user?.email ?? "—";
    accountId = user?.id ?? null;
  } catch {
    // The layout/proxy already guards this page; keep the section read-only.
  }

  const workspaceRole = workspaceContext?.workspace
    ? workspaceContext.workspace.isOwner
      ? "Workspace owner"
      : (workspaceContext.workspace.roleName ?? "Member")
    : null;
  const ownerLabel = isOwner(accountId)
    ? "Owner"
    : (workspaceRole ?? (accountEmail !== "—" ? "Invited member" : "—"));
  const profiles = summary?.profiles ?? [];

  return (
    <section className="page active" id="page-settings">
      <h2 className="visually-hidden">Settings</h2>
      {showsAccount ? (
        <>
          <div className="card account-card" id="account">
            <div className="card-head">
              <h3>Account</h3>
              <span className="chart-note">Read-only</span>
            </div>
            <div className="account-grid">
              <div>
                <span className="account-label">Name</span>
                <div className="account-value">{accountName}</div>
              </div>
              <div>
                <span className="account-label">Email</span>
                <div className="account-value">{accountEmail}</div>
              </div>
              <div>
                <span className="account-label">Access</span>
                <div className="account-value">{ownerLabel}</div>
              </div>
            </div>
            <p className="account-note">
              {ownerLabel === "Owner"
                ? "You own this workspace and its data."
                : "Invited members share this workspace and its data."}
            </p>
          </div>

          <div className="card" id="password">
            <div className="card-head">
              <h3>Sign-in password</h3>
              <span className="chart-note">magic-link login is disabled</span>
            </div>
            {sp.passwordSet ? <p className="chart-note">Password updated.</p> : null}
            {sp.passwordError ? (
              <p className="chart-note">
                {sp.passwordError === "confirm"
                  ? "Passwords do not match."
                  : sp.passwordError === "length"
                    ? "Use at least 8 characters."
                    : "Could not update the password. Try again."}
              </p>
            ) : null}
            <form action={updateOwnPassword} className="workspace-form">
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <label>
                Confirm password
                <input
                  name="confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <button className="btn btn-primary" type="submit">
                Save password
              </button>
            </form>
          </div>
        </>
      ) : null}

      {section === "share" && !caps.manageShares ? (
        <div className="card">
          <div className="empty">
            You do not have permission to manage share links in this workspace.
          </div>
        </div>
      ) : null}

      {showsWorkspace && workspaceContext?.enabled && workspaceContext.workspace ? (
        <WorkspaceAdmin
          focus={section === "share" ? "share" : section === "workspace" ? "workspace" : undefined}
          workspace={workspaceContext.workspace}
          memberships={workspaceContext.memberships}
          accountId={workspaceContext.accountId}
          platformOwner={isOwner(accountId)}
          generatedWorkspaceInvite={sp.workspaceInvite}
          generatedAccountInvite={sp.accountInvite}
          shareLink={sp.shareLink}
          workspaceError={sp.workspaceError}
          workspaceArchived={sp.workspaceArchived}
          workspaceRestored={sp.workspaceRestored}
        />
      ) : null}

      {showsProfiles ? (
        <div className="card">
          <div className="card-head">
            <h3>Profiles</h3>
            <span className="chart-note">{profiles.length} saved</span>
          </div>
          {sp.collect ? (
            <p className="account-note">{sp.collect} collect job(s) queued for the local worker.</p>
          ) : null}
          {profiles.length ? (
            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Profile</th>
                    <th scope="col">Keywords</th>
                    <th scope="col">Sources</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {profiles.map((profile) => (
                    <tr key={profile.id ?? profile.name}>
                      <td>{profile.name}</td>
                      <td>{(profile.keywords ?? []).join(", ") || "—"}</td>
                      <td>{(profile.sources ?? []).map(sourceLabel).join(", ") || "—"}</td>
                      <td>
                        <div className="row-actions">
                          <form
                            action={collectProfile.bind(null, profile.id!)}
                            hidden={!caps.collect}
                          >
                            <button
                              className="mini-btn"
                              type="submit"
                              disabled={!(profile.keywords ?? []).length}
                            >
                              Collect
                            </button>
                          </form>
                          <ConfirmForm
                            action={deleteProfile.bind(null, profile.id!)}
                            hidden={!caps.manageSources}
                            title="Delete profile"
                            message="This permanently removes the saved profile and its keywords. It cannot be undone."
                            confirmLabel="Delete"
                          >
                            <button className="mini-btn danger" type="submit">
                              Delete
                            </button>
                          </ConfirmForm>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">No profiles yet.</div>
          )}

          <form action={createProfile} className="item-form" hidden={!caps.manageSources}>
            <label>
              Profile name
              <input name="name" placeholder="e.g. ITOPPLUS" required />
            </label>
            <label>
              Keywords
              <input name="keywords" placeholder="comma separated" />
            </label>
            <label>
              Sources
              <input name="sources" placeholder="youtube, gnews, tiktok" />
            </label>
            <button className="btn btn-primary" type="submit">
              Save profile
            </button>
          </form>
          <p className="src-detail src-note">
            Sources limit what this profile searches; enabled collectors come from{" "}
            <code>COLLECT_CONNECTORS</code>.
          </p>
        </div>
      ) : null}

      {showsJobs ? (
        <div className="card">
          <div className="card-head">
            <h3>Recent collect jobs</h3>
            <span className="chart-note">Latest 5</span>
          </div>
          {sp.cancel ? (
            <p className="account-note">
              Cancellation requested for job #{sp.cancel}. The worker stops at its next checkpoint.
            </p>
          ) : null}
          {sp.error === "job" ? <p className="status err">Invalid job id.</p> : null}
          {jobsUnavailable ? (
            <p className="status err">
              Job history is unavailable right now. Check the jobs migration and Supabase
              connection.
            </p>
          ) : jobs.length ? (
            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col">Status</th>
                    <th scope="col">Progress</th>
                    <th scope="col">Error</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <tr key={job.id}>
                      <td>#{job.id}</td>
                      <td>{job.status}</td>
                      <td>{job.total > 0 ? `${job.progress}/${job.total}` : "—"}</td>
                      <td className="job-error" title={job.error ?? undefined}>
                        {job.error ?? "—"}
                      </td>
                      <td>
                        {job.status === "queued" || job.status === "running" ? (
                          <form action={cancelJob} hidden={!caps.collect}>
                            <input type="hidden" name="id" value={job.id} />
                            <button className="mini-btn danger" type="submit">
                              Cancel
                            </button>
                          </form>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">No collect jobs yet.</div>
          )}
        </div>
      ) : null}

      {showsData ? (
        <>
          <div className="card">
            <div className="card-head">
              <h3>Data</h3>
              <span className="chart-note">Supabase (service role, server-side)</span>
            </div>
            <div className="metric-grid">
              <div className="m">
                <b>{(counts?.items ?? 0).toLocaleString("en-US")}</b>
                <span>Active items</span>
              </div>
              <div className="m">
                <b>{(counts?.archive ?? 0).toLocaleString("en-US")}</b>
                <span>Archived</span>
              </div>
              <div className="m">
                <b>{(counts?.ads ?? 0).toLocaleString("en-US")}</b>
                <span>Ads</span>
              </div>
              <div className="m">
                <b>{counts?.sources ?? 0}</b>
                <span>Sources</span>
              </div>
            </div>
          </div>

          <div className="card" hidden={!caps.exportData && !caps.manageItems}>
            <div className="card-head">
              <h3>Export &amp; import</h3>
              <span className="chart-note">Active items only</span>
            </div>
            <div className="row-actions" style={{ marginBottom: 12 }}>
              <a className="btn btn-ghost" href="/api/export">
                Export active items (JSON)
              </a>
              <a className="btn btn-ghost" href="/api/export/items">
                Export items CSV
              </a>
            </div>
            <form action={importItems} className="item-form" hidden={!caps.manageItems}>
              <label>
                Items JSON file
                <input type="file" name="file" accept="application/json,.json" required />
              </label>
              <button className="btn btn-primary" type="submit">
                Import items JSON
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-head">
              <h3>Collector sessions</h3>
              <span className="chart-note">Local only</span>
            </div>
            <p className="src-detail src-note">
              TikTok / FB Ads / TikTok Ads need a login session on the owner&rsquo;s machine:{" "}
              <code>python backend/pw_login.py</code>, then run the worker. Production cannot show
              session status (there is no service key in the browser). The Collect action queues
              only the connectors enabled in <code>COLLECT_CONNECTORS</code>; a profile&rsquo;s
              keywords choose the search terms, not the connector list.
            </p>
          </div>

          <div className="card" hidden={!caps.manageItems}>
            <div className="card-head">
              <h3>Prune old items</h3>
              <span className="chart-note">Organic sources only</span>
            </div>
            <ConfirmForm
              action={pruneOld}
              hidden={!caps.manageItems}
              className="item-form"
              title="Prune old items"
              message="Permanently deletes every youtube / gnews / tiktok item older than the number of days below. Ads are never deleted. This cannot be undone."
              confirmLabel="Prune"
            >
              <label>
                Older than (days)
                <input name="days" type="number" min="1" step="1" placeholder="e.g. 30" required />
              </label>
              <button className="btn btn-ghost" type="submit">
                Prune
              </button>
            </ConfirmForm>
            <p className="src-detail src-note">
              Prune deletes only youtube / gnews / tiktok items older than N days; ads are never
              deleted.
            </p>
          </div>

          <div className="card">
            <div className="card-head">
              <h3>Sources</h3>
              <span className="chart-note">Collectors</span>
            </div>
            <div className="terms">
              {Object.entries(summary?.bySource ?? {}).map(([source, count]) => (
                <span className="term" key={source}>
                  {sourceLabel(source)}
                  <b>{count}</b>
                </span>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
