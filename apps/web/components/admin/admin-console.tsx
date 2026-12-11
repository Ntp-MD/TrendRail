"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ADMIN_CRON_JOB_LABELS, ADMIN_CRON_JOBS, type AdminCronJob } from "@/lib/admin/cron-jobs";
import {
  ADMIN_CHUNK_FILTERS,
  type AdminChunkFilter,
  type AdminChunkRow,
  type AdminOverview,
  filterAdminChunks,
} from "@/lib/admin/overview-core";
import type { PlanTier } from "@/lib/phase4/tiers";

export type AdminSignOutAction = () => Promise<void>;

/** Sign-out form for server-rendered admin screens (403 page, console header). */
export function SignOutButton({ signOutAction }: { signOutAction: AdminSignOutAction }) {
  return (
    <form action={signOutAction}>
      <Button type="submit" variant="outline">
        Sign Out
      </Button>
    </form>
  );
}

type OverviewResponse = { ok?: boolean; overview?: AdminOverview; error?: string };
type CronResponse = { ok?: boolean; job?: string; durationMs?: number; error?: string };
type TierResponse = {
  ok?: boolean;
  settings?: {
    plan_tier: PlanTier;
    max_knowledge_files: number;
    daily_competitor_monitor: boolean;
    morning_brief_enabled: boolean;
    morning_brief_channel: string;
    white_label_brand: string | null;
  };
  error?: string;
  reason?: string;
};

const CHUNK_FILTER_LABELS: Record<AdminChunkFilter, string> = {
  all: "All tiers",
  high_consensus: "High consensus",
  corroborated: "Corroborated",
  evergreen: "Evergreen",
  weekly_digest: "Weekly digest",
};

const PLAN_TIER_LABELS: Record<PlanTier, string> = {
  free: "Free",
  pro: "Pro",
  agency: "Agency",
};

function formatCount(value: number | null): string {
  return value === null ? "—" : value.toLocaleString("en-US");
}

function formatDateTime(iso: string | null): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return "—";
  return iso.slice(0, 16).replace("T", " ");
}

function humanizeTier(tier: string): string {
  return tier.replace(/_/g, " ");
}

function healthBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "ok") return "default";
  if (status === "error") return "destructive";
  if (status === "stale") return "outline";
  return "secondary";
}

function tierBadgeVariant(tier: string): "default" | "secondary" | "destructive" | "outline" {
  if (tier === "high_consensus") return "default";
  if (tier === "corroborated") return "secondary";
  if (tier === "evergreen") return "outline";
  return "secondary";
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    return {} as T;
  }
}

function UnavailableAlert({ section }: { section: string }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>Unavailable</AlertTitle>
      <AlertDescription>
        The {section} read failed, so this section may be incomplete. Refresh the overview to retry.
      </AlertDescription>
    </Alert>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-6">
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

export function AdminConsole({
  ownerEmail,
  initialOverview,
  signOutAction,
}: {
  ownerEmail: string | null;
  initialOverview: AdminOverview | null;
  signOutAction: AdminSignOutAction;
}) {
  const [overview, setOverview] = useState<AdminOverview | null>(initialOverview);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [busyJob, setBusyJob] = useState<AdminCronJob | null>(null);
  const [cronFeedback, setCronFeedback] = useState<Partial<Record<AdminCronJob, string>>>({});

  const [chunkFilter, setChunkFilter] = useState<AdminChunkFilter>("all");
  const [deleteTarget, setDeleteTarget] = useState<AdminChunkRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [busyWorkspaceId, setBusyWorkspaceId] = useState<string | null>(null);
  const [pendingTier, setPendingTier] = useState<Partial<Record<string, PlanTier>>>({});
  const [tierError, setTierError] = useState<string | null>(null);

  const visibleChunks = useMemo(
    () => filterAdminChunks(overview?.chunks ?? [], chunkFilter),
    [overview, chunkFilter],
  );

  async function refreshOverview() {
    setRefreshing(true);
    setActionError(null);
    try {
      const response = await fetch("/api/admin/overview", {
        headers: { Accept: "application/json" },
      });
      const data = await readJson<OverviewResponse>(response);
      if (!response.ok || !data.overview) {
        throw new Error(data.error ?? "overview_unavailable");
      }
      setOverview(data.overview);
    } catch {
      setActionError("Could not refresh the overview. The data below may be stale.");
    } finally {
      setRefreshing(false);
    }
  }

  async function runCron(job: AdminCronJob) {
    if (busyJob) return;
    setBusyJob(job);
    try {
      const response = await fetch("/api/admin/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job }),
      });
      const data = await readJson<CronResponse>(response);
      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "cron_failed");
      }
      setCronFeedback((prev) => ({
        ...prev,
        [job]: `${ADMIN_CRON_JOB_LABELS[job]} finished in ${formatCount(data.durationMs ?? 0)} ms.`,
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "cron_failed";
      setCronFeedback((prev) => ({
        ...prev,
        [job]: `${ADMIN_CRON_JOB_LABELS[job]} failed (${message}).`,
      }));
    } finally {
      setBusyJob(null);
    }
  }

  async function confirmDeleteChunk() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/admin/chunks/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      const data = await readJson<{ ok?: boolean; error?: string }>(response);
      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "chunk_delete_unavailable");
      }
      const deletedId = deleteTarget.id;
      setOverview((prev) =>
        prev ? { ...prev, chunks: prev.chunks.filter((chunk) => chunk.id !== deletedId) } : prev,
      );
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? `Delete failed (${error.message}). The chunk was not removed.`
          : "Delete failed. The chunk was not removed.",
      );
    } finally {
      setDeleting(false);
    }
  }

  async function changeWorkspaceTier(workspaceId: string, nextTier: PlanTier) {
    const workspace = overview?.workspaces.find((row) => row.id === workspaceId);
    if (!workspace || workspace.plan_tier === nextTier || busyWorkspaceId) return;
    setBusyWorkspaceId(workspaceId);
    setPendingTier((prev) => ({ ...prev, [workspaceId]: nextTier }));
    setTierError(null);
    try {
      const response = await fetch(`/api/admin/workspaces/${workspaceId}/tier`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ plan_tier: nextTier }),
      });
      const data = await readJson<TierResponse>(response);
      if (!response.ok || !data.ok || !data.settings) {
        throw new Error(data.reason ?? data.error ?? "tier_unavailable");
      }
      const settings = data.settings;
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              workspaces: prev.workspaces.map((row) =>
                row.id === workspaceId
                  ? {
                      ...row,
                      plan_tier: settings.plan_tier,
                      max_knowledge_files: settings.max_knowledge_files,
                      daily_competitor_monitor: settings.daily_competitor_monitor,
                      morning_brief_enabled: settings.morning_brief_enabled,
                      morning_brief_channel: settings.morning_brief_channel,
                      white_label_brand: settings.white_label_brand,
                    }
                  : row,
              ),
            }
          : prev,
      );
    } catch (error) {
      setTierError(
        error instanceof Error ? `Tier change failed (${error.message}).` : "Tier change failed.",
      );
    } finally {
      setBusyWorkspaceId(null);
      setPendingTier((prev) => ({ ...prev, [workspaceId]: undefined }));
    }
  }

  const unavailable = overview?.unavailable_sections ?? [];
  const cronFeedbackEntries = ADMIN_CRON_JOBS.filter((job) => cronFeedback[job]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 text-foreground">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold">TrendRail Owner Console</h1>
          <p className="text-sm text-muted-foreground">
            {ownerEmail ?? "Signed in as owner"}
            {overview ? ` · Updated ${formatDateTime(overview.generated_at)}` : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={buttonVariants({ variant: "outline" })} href="/live">
            Back to /live
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshOverview()}
            disabled={refreshing}
            aria-busy={refreshing || undefined}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
          <SignOutButton signOutAction={signOutAction} />
        </div>
      </header>

      {actionError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Refresh failed</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      {!overview ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Overview unavailable</AlertTitle>
          <AlertDescription>
            The initial overview could not be loaded. Use Refresh to retry; nothing is shown as zero
            while data is unavailable.
          </AlertDescription>
        </Alert>
      ) : (
        <section aria-labelledby="admin-counts-title" className="flex flex-col gap-3">
          <h2 id="admin-counts-title" className="text-base font-medium">
            Overview counts
          </h2>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              ["Sources", formatCount(overview.counts.sources)],
              ["Sources healthy", formatCount(overview.counts.sources_healthy)],
              ["Central chunks", formatCount(overview.counts.chunks_total)],
              ["Workspaces", formatCount(overview.counts.workspaces)],
              ["Guest requests (14d)", formatCount(overview.counts.guest_requests_14d)],
              ["Guest-days (14d)", formatCount(overview.counts.guest_days_14d)],
              ["IPs at cap (14d)", formatCount(overview.counts.ips_at_cap_14d)],
              ["Recent chunks shown", formatCount(overview.counts.chunks_recent)],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col gap-1">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <Tabs defaultValue="sources" className="gap-6">
        <TabsList
          aria-label="Owner console sections"
          className="flex h-auto w-full flex-wrap gap-1 p-1"
        >
          <TabsTrigger value="sources" className="min-h-11 flex-[1_1_9rem] px-3">
            แหล่งข่าวและ Cron
          </TabsTrigger>
          <TabsTrigger value="chunks" className="min-h-11 flex-[1_1_9rem] px-3">
            Central RAG QA
          </TabsTrigger>
          <TabsTrigger value="quota" className="min-h-11 flex-[1_1_9rem] px-3">
            โควต้า Free Chat
          </TabsTrigger>
          <TabsTrigger value="workspaces" className="min-h-11 flex-[1_1_9rem] px-3">
            Workspaces &amp; แพ็กเกจ
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sources" className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="admin-sources-title" className="flex min-w-0 flex-col gap-3">
            <h2 id="admin-sources-title" className="text-base font-medium">
              แหล่งข่าวและ Cron
            </h2>
            {unavailable.includes("sources") ? (
              <UnavailableAlert section="source registry" />
            ) : null}
            <h3 className="text-sm font-medium">Source registry</h3>
            {overview && overview.sources.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Lane</TableHead>
                    <TableHead>Health</TableHead>
                    <TableHead className="text-right">HTTP</TableHead>
                    <TableHead>Last new item</TableHead>
                    <TableHead className="text-right">Failures</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.sources.map((source) => (
                    <TableRow key={source.source_key}>
                      <TableCell className="min-w-40 font-medium whitespace-normal">
                        {source.name || source.source_key}
                      </TableCell>
                      <TableCell>{source.lane}</TableCell>
                      <TableCell>
                        <Badge variant={healthBadgeVariant(source.health_status)}>
                          {source.health_status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {source.last_http_status ?? "—"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatDateTime(source.last_new_item_at)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {source.consecutive_failures.toLocaleString("en-US")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <EmptyState>No sources are registered yet.</EmptyState>
            )}
          </section>

          <section aria-labelledby="admin-cron-title" className="flex min-w-0 flex-col gap-3">
            <h3 id="admin-cron-title" className="text-sm font-medium">
              Manual cron triggers
            </h3>
            <div className="flex flex-wrap gap-2">
              {ADMIN_CRON_JOBS.map((job) => (
                <Button
                  key={job}
                  type="button"
                  variant="outline"
                  disabled={busyJob !== null}
                  aria-busy={busyJob === job || undefined}
                  onClick={() => void runCron(job)}
                >
                  {busyJob === job
                    ? `Running ${ADMIN_CRON_JOB_LABELS[job]}…`
                    : ADMIN_CRON_JOB_LABELS[job]}
                </Button>
              ))}
            </div>
            {cronFeedbackEntries.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm" role="status" aria-live="polite">
                {cronFeedbackEntries.map((job) => (
                  <li key={job} className="text-muted-foreground">
                    {cronFeedback[job]}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No cron has been run in this session yet.
              </p>
            )}
          </section>
        </TabsContent>

        <TabsContent value="chunks" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-base font-medium">Central RAG QA</h2>
          {unavailable.includes("chunks") ? <UnavailableAlert section="central chunks" /> : null}
          <div className="flex flex-wrap items-end gap-2">
            <Select
              value={chunkFilter}
              onValueChange={(next) => {
                if (
                  typeof next === "string" &&
                  (ADMIN_CHUNK_FILTERS as readonly string[]).includes(next)
                ) {
                  setChunkFilter(next as AdminChunkFilter);
                }
              }}
            >
              <SelectTrigger aria-label="Confidence tier filter">
                <SelectValue>{CHUNK_FILTER_LABELS[chunkFilter]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ADMIN_CHUNK_FILTERS.map((filter) => (
                  <SelectItem key={filter} value={filter}>
                    {CHUNK_FILTER_LABELS[filter]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground tabular-nums" role="status">
              {visibleChunks.length.toLocaleString("en-US")} shown
            </p>
          </div>

          {visibleChunks.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead className="text-right">Sources</TableHead>
                  <TableHead>Domains</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleChunks.map((chunk) => (
                  <TableRow key={chunk.id}>
                    <TableCell className="min-w-48 font-medium whitespace-normal">
                      {chunk.title || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={tierBadgeVariant(chunk.confidence_tier)}>
                        {humanizeTier(chunk.confidence_tier)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {chunk.source_count.toLocaleString("en-US")}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {chunk.source_domains.length > 0 ? chunk.source_domains.join(", ") : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(chunk);
                        }}
                      >
                        Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col gap-3">
              <EmptyState>
                {chunkFilter === "all"
                  ? "No central chunks yet. Run the central ingest and consensus crons to build the pool."
                  : "No chunks match this filter."}
              </EmptyState>
              {chunkFilter !== "all" ? (
                <div>
                  <Button type="button" variant="outline" onClick={() => setChunkFilter("all")}>
                    Show all tiers
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </TabsContent>

        <TabsContent value="quota" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-base font-medium">โควต้า Free Chat</h2>
          {unavailable.includes("guest_quota") ? <UnavailableAlert section="guest quota" /> : null}
          <p className="text-sm text-muted-foreground">
            Daily usage for the last 14 days. Cap per IP per day:{" "}
            <span className="tabular-nums">{formatCount(overview?.quota_daily_cap ?? null)}</span>
          </p>
          {overview && overview.guest_quota.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day</TableHead>
                  <TableHead className="text-right">Total queries</TableHead>
                  <TableHead className="text-right">Unique guests</TableHead>
                  <TableHead className="text-right">IPs at cap</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview.guest_quota.map((day) => (
                  <TableRow key={day.quota_day}>
                    <TableCell className="tabular-nums">{day.quota_day}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {day.total_requests.toLocaleString("en-US")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {day.unique_guests.toLocaleString("en-US")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {day.ips_at_cap.toLocaleString("en-US")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState>No guest quota rows in the last 14 days.</EmptyState>
          )}
        </TabsContent>

        <TabsContent value="workspaces" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-base font-medium">Workspaces &amp; แพ็กเกจ</h2>
          {unavailable.includes("workspaces") ? <UnavailableAlert section="workspaces" /> : null}
          {tierError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>Tier change failed</AlertTitle>
              <AlertDescription>{tierError}</AlertDescription>
            </Alert>
          ) : null}
          {overview && overview.workspaces.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Workspace</TableHead>
                  <TableHead>Package</TableHead>
                  <TableHead className="text-right">Knowledge docs</TableHead>
                  <TableHead className="text-right">Competitors</TableHead>
                  <TableHead className="text-right">Memories</TableHead>
                  <TableHead>Limits</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview.workspaces.map((workspace) => {
                  const busy = busyWorkspaceId === workspace.id;
                  return (
                    <TableRow key={workspace.id}>
                      <TableCell className="min-w-40 whitespace-normal">
                        <span className="block font-medium">{workspace.name || "—"}</span>
                        <span className="block text-xs break-all text-muted-foreground">
                          {workspace.slug}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={pendingTier[workspace.id] ?? workspace.plan_tier}
                          disabled={busy}
                          onValueChange={(next) => {
                            if (next === "free" || next === "pro" || next === "agency") {
                              void changeWorkspaceTier(workspace.id, next);
                            }
                          }}
                        >
                          <SelectTrigger
                            aria-label={`Plan tier for ${workspace.name || workspace.id}`}
                            aria-busy={busy || undefined}
                          >
                            <SelectValue>
                              {PLAN_TIER_LABELS[pendingTier[workspace.id] ?? workspace.plan_tier]}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.keys(PLAN_TIER_LABELS) as PlanTier[]).map((tier) => (
                              <SelectItem key={tier} value={tier}>
                                {PLAN_TIER_LABELS[tier]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCount(workspace.counts.knowledge_docs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCount(workspace.counts.competitors)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCount(workspace.counts.memories)}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <span className="block tabular-nums">
                          {workspace.max_knowledge_files < 0
                            ? "Unlimited knowledge files"
                            : `${workspace.max_knowledge_files.toLocaleString("en-US")} knowledge files`}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          Daily competitor monitor:{" "}
                          {workspace.daily_competitor_monitor ? "on" : "off"}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <EmptyState>No active workspaces yet.</EmptyState>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this chunk?</DialogTitle>
            <DialogDescription>
              This permanently removes the central knowledge chunk below. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <p className="font-medium break-words">{deleteTarget?.title || "—"}</p>
          {deleteError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>Delete failed</AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={deleting} />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              aria-busy={deleting || undefined}
              onClick={() => void confirmDeleteChunk()}
            >
              {deleting ? "Deleting…" : "Delete chunk"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

export default AdminConsole;
