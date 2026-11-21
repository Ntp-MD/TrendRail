import { T } from "@/components/i18n/language-provider";
import { Workbench } from "@/components/live/workbench";
import { getBusinessProfile } from "@/lib/ai/store";
import { getAnalysis, listAnalyses } from "@/lib/data/analysis-store";
import { queryItems } from "@/lib/data/items-query";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";

export const dynamic = "force-dynamic";

type Params = { analysis?: string | string[]; revision?: string | string[] };

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams?: Promise<Params>;
}) {
  const params = searchParams ? await searchParams : {};
  const lang = await getLang();
  const [analyses, items, ads, profile] = await Promise.all([
    listAnalyses(),
    queryItems({ state: "active", pageSize: 60 }),
    queryItems({ state: "active", source: "fbads", pageSize: 60 }),
    getBusinessProfile(),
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
  const requested = typeof params.analysis === "string" ? params.analysis : "";
  const requestedRevision = Number(typeof params.revision === "string" ? params.revision : 0);
  const stored = requested
    ? await getAnalysis(requested, requestedRevision > 0 ? requestedRevision : undefined)
    : null;

  const candidates = [...items.items, ...ads.items].map((item) => ({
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
      <link rel="stylesheet" href="/assets/css/layout-analysis.css" />
      <h2 className="sr-only">
        <T th="พื้นที่ทำงานวิเคราะห์" />
      </h2>
      <Workbench
        lang={lang}
        candidates={candidates}
        analyses={analyses}
        initialId={stored?.id ?? ""}
        initialRevision={stored?.revision ?? 0}
        initialDocument={stored?.document ?? null}
        confirmedContext={stored?.document?.context ?? context}
        writable={isWritable()}
      />
    </section>
  );
}

