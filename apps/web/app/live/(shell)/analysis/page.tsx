import { T } from "@/components/i18n/language-provider";
import { Workbench } from "@/components/live/workbench";
import { getBusinessProfile } from "@/lib/ai/store";
import { getAnalysis, listAnalyses } from "@/lib/data/analysis-store";
import { listCompetitors } from "@/lib/data/competitors";
import { queryItems } from "@/lib/data/items-query";
import { getLang } from "@/lib/i18n-server";
import { appVariant, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";

export const dynamic = "force-dynamic";

type Params = { analysis?: string | string[]; revision?: string | string[]; question?: string | string[] };

export default async function AnalysisPage({ searchParams }: { searchParams?: Promise<Params> }) {
  const params = searchParams ? await searchParams : {};
  const lang = await getLang();
  const [analyses, items, fbads, ttads, profile, competitors, workspace] = await Promise.all([
    listAnalyses(),
    queryItems({ includeBody: true, state: "active", pageSize: 60 }),
    queryItems({ includeBody: true, state: "active", source: "fbads", pageSize: 60 }),
    queryItems({ includeBody: true, state: "active", source: "ttads", pageSize: 60 }),
    getBusinessProfile(),
    listCompetitors(),
    getWorkspaceContext(),
  ]);
  const context = profile
    ? {
        businessName: profile.business_name,
        products: profile.products,
        audience: profile.audience,
        goals: profile.goals,
        ...(profile.competitors ? { competitors: profile.competitors } : {}),
        ...(profile.tone ? { tone: profile.tone } : {}),
      }
    : {};
  const requested =
    typeof params.analysis === "string"
      ? params.analysis
      : appVariant() === "mockup"
        ? (analyses[0]?.id ?? "")
        : "";
  const requestedRevision = Number(typeof params.revision === "string" ? params.revision : 0);
  const stored = requested
    ? await getAnalysis(requested, requestedRevision > 0 ? requestedRevision : undefined)
    : null;
  const initialQuestion =
    !stored && typeof params.question === "string" ? params.question.trim().slice(0, 500) : "";

  const candidates = [
    ...new Map(
      [...items.items, ...fbads.items, ...ttads.items].map((item) => [item.id ?? item.url, item]),
    ).values(),
  ].map((item) => ({
    id: item.id ?? item.url,
    channel: String(item.source ?? "unknown"),
    url: String(item.url ?? ""),
    title: String(item.title ?? ""),
    excerpt: String(item.body || item.title || "").slice(0, 500),
    publishedAt: item.published || null,
    observedAt: item.created_at || null,
    metric: String(item.metric ?? "none"),
    score: Number(item.score ?? 0),
  }));

  return (
    <section className="page active" id="page-analysis">
      <h2 className="sr-only">
        <T th="พื้นที่ทำงานวิเคราะห์" />
      </h2>
      {requested && !stored && (
        <p className="notice" role="status">
          <T th="ไม่พบเวอร์ชันการวิเคราะห์ที่ขอในพื้นที่ทำงานนี้" />
        </p>
      )}
      <Workbench
        key={`${stored?.id ?? "new"}:${stored?.revision ?? 0}:${initialQuestion}`}
        fixturePreview={appVariant() === "mockup"}
        lang={lang}
        candidates={candidates}
        analyses={analyses}
        initialId={stored?.id ?? ""}
        initialRevision={stored?.revision ?? 0}
        initialDocument={stored?.document ?? null}
        initialQuestion={initialQuestion}
        confirmedContext={stored?.document?.context ?? context}
        competitors={competitors}
        writable={
          isWritable() &&
          (!workspace.enabled ||
            can(
              workspace.workspace?.role ?? null,
              "items.manage",
              workspace.workspace?.isOwner ?? false,
            ))
        }
      />
    </section>
  );
}
