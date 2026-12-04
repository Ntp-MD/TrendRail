import "server-only";

import type { BusinessProfile, CompetitorRecord } from "@/lib/ai/contracts";
import {
  getPlanWithMeta,
  PLAN_DEFAULT_ID,
  planScopeKey,
  readBusinessProfileResult,
  type TypedRead,
} from "@/lib/ai/store";
import { readAnalysesResult } from "@/lib/data/analysis-store";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { readCountsResult } from "@/lib/data/counts";
import { listRecentJobs } from "@/lib/data/jobs";
import { readWorkspaceUsage } from "@/lib/data/usage";
import { formatBytes } from "@/lib/data/usage-format";
import type { RailWorkspaceCard } from "@/lib/rail/contracts";
import {
  type RailEvidence,
  type RailRetrievalScope,
  railEvidenceId,
} from "@/lib/rail/knowledge-types";
import { settingsSectionHref } from "@/lib/settings-section";
import { getOpenWorkspace, getWorkspaceContext } from "@/lib/workspaces/context";

export type { TypedRead };

export type RailWorkspaceFacts = {
  workspaceName: string | null;
  denied?: RailTopic[];
  profile?: TypedRead<BusinessProfile>;
  competitors?: TypedRead<CompetitorRecord[]>;
  usage?: TypedRead<{
    usedBytes: number;
    totalBytes: number;
    maxBytes: number | null;
  }>;
  plan?: TypedRead<{ summary: string | null; href: string }>;
  jobs?: TypedRead<Array<{ id: number; kind: string; status: string; createdAt: string }>>;
  analyses?: TypedRead<Array<{ id: string; updatedAt: string }>>;
  counts?: TypedRead<{ items: number; sources: number; archive: number; ads: number }>;
};

export type RailTopic =
  | "profile"
  | "competitors"
  | "usage"
  | "plan"
  | "jobs"
  | "items"
  | "analysis";

export const BUSINESS_PROFILE_HREF = settingsSectionHref("business", "#business-profile");
export const COMPETITORS_HREF = settingsSectionHref("brain", "#workspace-competitors");
export const USAGE_HREF = settingsSectionHref("brain");

async function readPlan(): Promise<TypedRead<{ summary: string | null; href: string }>> {
  try {
    const [strategy, calendar] = await Promise.all([
      getPlanWithMeta(planScopeKey(PLAN_DEFAULT_ID, "strategy")),
      getPlanWithMeta(planScopeKey(PLAN_DEFAULT_ID, "calendar")),
    ]);
    for (const result of [strategy, calendar]) {
      const summary = result.stored && result.plan?.strategy?.summary?.trim();
      if (summary) {
        return {
          status: "ok",
          value: { summary, href: "/live#raily" },
          updatedAt: result.meta?.generatedAt,
        };
      }
    }
    return strategy.failed || calendar.failed ? { status: "error" } : { status: "empty" };
  } catch {
    return { status: "error" };
  }
}

async function readJobs(): Promise<
  TypedRead<Array<{ id: number; kind: string; status: string; createdAt: string }>>
> {
  try {
    const jobs = await listRecentJobs(3);
    if (!jobs.length) return { status: "empty" };
    return {
      status: "ok",
      value: jobs.map((job) => ({
        id: job.id,
        kind: job.kind,
        status: job.status,
        createdAt: job.created_at,
      })),
    };
  } catch {
    return { status: "error" };
  }
}

async function readAnalyses(): Promise<TypedRead<Array<{ id: string; updatedAt: string }>>> {
  try {
    const analyses = await readAnalysesResult();
    if (analyses.status === "error") return { status: "error" };
    if (analyses.status === "empty") return { status: "empty" };
    return {
      status: "ok",
      value: analyses.value
        .slice(0, 3)
        .map((entry) => ({ id: entry.id, updatedAt: entry.updatedAt })),
    };
  } catch {
    return { status: "error" };
  }
}

async function readUsage(): Promise<
  TypedRead<{ usedBytes: number; totalBytes: number; maxBytes: number | null }>
> {
  try {
    const usage = await readWorkspaceUsage();
    if (usage.status === "error") return { status: "error" };
    if (usage.status === "empty") return { status: "empty" };
    return {
      status: "ok",
      value: {
        usedBytes: usage.value.bytes,
        totalBytes: usage.value.total,
        maxBytes: usage.value.maxBytes,
      },
    };
  } catch {
    return { status: "error" };
  }
}

/**
 * Authorized, read-only facts for the requested topics. Each reader keeps its own
 * ok/empty/error result; one failing reader never hides another topic's evidence.
 */
export async function readWorkspaceFacts(
  topics: RailTopic[],
  scope?: RailRetrievalScope,
  signal?: AbortSignal,
): Promise<RailWorkspaceFacts> {
  const context = await getWorkspaceContext();
  const activeWorkspace = context.workspace ?? (!context.enabled ? await getOpenWorkspace() : null);
  const activeAccountId =
    context.accountId ?? (!context.enabled ? (process.env.SUPABASE_USER_ID ?? null) : null);
  const facts: RailWorkspaceFacts = {
    workspaceName: activeWorkspace?.name ?? null,
  };
  if (
    !activeWorkspace ||
    (scope &&
      (scope.mode !== "member" ||
        scope.role === "viewer" ||
        scope.workspaceId !== activeWorkspace.workspaceId ||
        scope.accountId !== activeAccountId))
  ) {
    return { ...facts, denied: topics };
  }

  const wanted = new Set(topics);
  if (scope && wanted.size) {
    const { assertRailSourceAccess } = await import("@/lib/rail/tool-data");
    const workspaceId = activeWorkspace.workspaceId;
    const checks = await Promise.all(
      [...wanted].map(async (topic) => ({
        topic,
        allowed: await assertRailSourceAccess({ workspaceId, source: topic, signal }),
      })),
    );
    facts.denied = checks.filter(({ allowed }) => !allowed).map(({ topic }) => topic);
    for (const topic of facts.denied) wanted.delete(topic);
  }
  const profile = wanted.has("profile") ? await readBusinessProfileResult() : undefined;
  if (profile) facts.profile = profile;

  const tasks: Array<Promise<void>> = [];
  if (wanted.has("competitors")) {
    tasks.push(
      readCompetitorsResult().then((result) => {
        facts.competitors = result;
      }),
    );
  }
  if (wanted.has("usage")) {
    tasks.push(
      readUsage().then((result) => {
        facts.usage = result;
      }),
    );
  }
  if (wanted.has("plan")) {
    tasks.push(
      readPlan().then((result) => {
        facts.plan = result;
      }),
    );
  }
  if (wanted.has("jobs")) {
    tasks.push(
      readJobs().then((result) => {
        facts.jobs = result;
      }),
    );
  }
  if (wanted.has("items")) {
    tasks.push(
      readCountsResult().then((result) => {
        facts.counts = result;
      }),
    );
  }
  if (wanted.has("analysis")) {
    tasks.push(
      readAnalyses().then((result) => {
        facts.analyses = result;
      }),
    );
  }
  await Promise.all(tasks);
  return facts;
}

export function workspaceFactsEvidence(
  facts: RailWorkspaceFacts,
  workspaceId: string,
  checkedAt = new Date().toISOString(),
): RailEvidence[] {
  const usable: RailWorkspaceFacts = {
    workspaceName: null,
    profile: facts.profile?.status === "ok" ? facts.profile : undefined,
    competitors: facts.competitors?.status === "ok" ? facts.competitors : undefined,
    usage: facts.usage?.status === "ok" ? facts.usage : undefined,
    plan: facts.plan?.status === "ok" ? facts.plan : undefined,
    jobs: facts.jobs?.status === "ok" ? facts.jobs : undefined,
    counts: facts.counts?.status === "ok" ? facts.counts : undefined,
  };
  const evidence: RailEvidence[] = buildWorkspaceCards(usable).map((card) => ({
    id: railEvidenceId("workspace", `context:${card.kind}`),
    kind: "workspace",
    sourceId: card.kind,
    title: card.titleEn,
    url: card.href,
    content: card.bodyEn,
    checkedAt,
    workspaceId,
  }));
  if (facts.analyses?.status === "ok" && facts.analyses.value.length) {
    evidence.push({
      id: railEvidenceId("workspace", "context:analysis"),
      kind: "workspace",
      sourceId: "analysis",
      title: "Saved analyses",
      url: "/live#raily",
      content: facts.analyses.value
        .map(({ id, updatedAt }) => `${id} (updated ${updatedAt})`)
        .join(", "),
      checkedAt,
      workspaceId,
    });
  }
  return evidence;
}

/** Render each available fact as a source-labelled card; missing evidence stays explicit. */
export function buildWorkspaceCards(facts: RailWorkspaceFacts): RailWorkspaceCard[] {
  const cards: RailWorkspaceCard[] = [];
  const source = facts.workspaceName ?? "workspace";
  if (facts.profile) {
    const profile = facts.profile;
    const value = profile.status === "ok" ? profile.value : null;
    const savedAt =
      profile.status === "ok" && profile.updatedAt
        ? new Date(profile.updatedAt).toISOString().slice(0, 10)
        : null;
    cards.push({
      kind: "profile",
      titleTh: "ข้อมูลธุรกิจ",
      titleEn: "Business profile",
      bodyTh: value
        ? [value.business_name, value.products, value.audience].filter(Boolean).join(" · ") ||
          "บันทึกไว้แต่ยังไม่มีรายละเอียด"
        : profile.status === "empty"
          ? "ยังไม่มีข้อมูลธุรกิจที่บันทึกไว้"
          : "อ่านข้อมูลธุรกิจไม่สำเร็จ",
      bodyEn: value
        ? [value.business_name, value.products, value.audience].filter(Boolean).join(" · ") ||
          "Saved but still empty"
        : profile.status === "empty"
          ? "No business profile is saved yet."
          : "The business profile read failed.",
      href: BUSINESS_PROFILE_HREF,
      sourceTh: `ข้อมูลธุรกิจ · ${source}${savedAt ? ` · บันทึก ${savedAt}` : ""}`,
      sourceEn: `Business profile · ${source}${savedAt ? ` · saved ${savedAt}` : ""}`,
    });
  }
  if (facts.competitors) {
    const competitors = facts.competitors;
    cards.push({
      kind: "competitors",
      titleTh: "คู่แข่งในพื้นที่ทำงาน",
      titleEn: "Workspace competitors",
      bodyTh:
        competitors.status === "ok"
          ? competitors.value
              .slice(0, 5)
              .map((row) => `${row.name}${row.confirmed ? "" : " (รอยืนยัน)"}`)
              .join(", ")
          : competitors.status === "empty"
            ? "ยังไม่มีรายชื่อคู่แข่งที่บันทึกไว้"
            : "อ่านรายชื่อคู่แข่งไม่สำเร็จ",
      bodyEn:
        competitors.status === "ok"
          ? competitors.value
              .slice(0, 5)
              .map((row) => `${row.name}${row.confirmed ? "" : " (unconfirmed)"}`)
              .join(", ")
          : competitors.status === "empty"
            ? "No competitors are saved yet."
            : "The competitors read failed.",
      href: COMPETITORS_HREF,
      sourceTh: `คู่แข่ง · ${source}`,
      sourceEn: `Competitors · ${source}`,
    });
  }
  if (facts.usage) {
    const usage = facts.usage;
    cards.push({
      kind: "usage",
      titleTh: "พื้นที่จัดเก็บของพื้นที่ทำงาน",
      titleEn: "Workspace storage",
      bodyTh:
        usage.status === "ok"
          ? `ใช้ ${formatBytes(usage.value.usedBytes)} จาก ${formatBytes(usage.value.totalBytes)}`
          : usage.status === "empty"
            ? "ยังไม่มีค่าการใช้งานที่วัดได้"
            : "อ่านค่าการใช้งานไม่สำเร็จ",
      bodyEn:
        usage.status === "ok"
          ? `${formatBytes(usage.value.usedBytes)} used of ${formatBytes(usage.value.totalBytes)}`
          : usage.status === "empty"
            ? "No usage measurement is available yet."
            : "The usage read failed.",
      href: USAGE_HREF,
      sourceTh: `การใช้งาน · ${source}`,
      sourceEn: `Usage · ${source}`,
    });
  }
  if (facts.plan?.status === "ok" && facts.plan.value.summary) {
    cards.push({
      kind: "plan",
      titleTh: "กลยุทธ์คอนเทนต์ที่บันทึกไว้",
      titleEn: "Saved content strategy",
      bodyTh: facts.plan.value.summary,
      bodyEn: facts.plan.value.summary,
      href: facts.plan.value.href,
      sourceTh: `แผนคอนเทนต์ · ${source}`,
      sourceEn: `Content plan · ${source}`,
    });
  }
  if (facts.counts) {
    const counts = facts.counts;
    cards.push({
      kind: "items",
      titleTh: "รายการที่เก็บไว้",
      titleEn: "Collected records",
      bodyTh:
        counts.status === "ok"
          ? `ใช้งาน ${counts.value.items} · คลัง ${counts.value.archive} · โฆษณา ${counts.value.ads} · แหล่งข่าวเปิดใช้ ${counts.value.sources}`
          : counts.status === "empty"
            ? "ยังไม่มีข้อมูลที่วัดได้"
            : "อ่านจำนวนรายการไม่สำเร็จ",
      bodyEn:
        counts.status === "ok"
          ? `${counts.value.items} active · ${counts.value.archive} archived · ${counts.value.ads} ads · ${counts.value.sources} enabled sources`
          : counts.status === "empty"
            ? "No measured records are available."
            : "The record count read failed.",
      href: "/live/items",
      sourceTh: `รายการ · ${source}`,
      sourceEn: `Items · ${source}`,
    });
  }
  if (facts.jobs?.status === "ok" && facts.jobs.value.length) {
    cards.push({
      kind: "jobs",
      titleTh: "งานล่าสุด",
      titleEn: "Recent jobs",
      bodyTh: facts.jobs.value.map((job) => `#${job.id} ${job.kind} · ${job.status}`).join(", "),
      bodyEn: facts.jobs.value.map((job) => `#${job.id} ${job.kind} · ${job.status}`).join(", "),
      href: settingsSectionHref("jobs"),
      sourceTh: `คิวงาน · ${source}`,
      sourceEn: `Queue · ${source}`,
    });
  }
  return cards;
}
