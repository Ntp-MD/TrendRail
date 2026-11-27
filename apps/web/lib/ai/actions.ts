"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  generateContentWithSource,
  generatePlanWithSource,
  generateSwotWithSource,
  isContentFormat,
  isContentStyle,
  isPlanStep,
  type PlanInput,
  type PlanPillar,
  type PlanStep,
  type SummarizeInput,
  summarizeWithSource,
} from "@/lib/ai/provider";
import { AI_QUOTA_LIMIT, incrementQuota, readQuota } from "@/lib/ai/quota";
import {
  conclusionScopeKey,
  contentScopeKey,
  getBusinessProfile,
  getPlan,
  type PlanPayload,
  planScopeKey,
  saveConclusion,
  saveContent,
  savePlan,
  saveSwot,
} from "@/lib/ai/store";
import { getSummary, listProfiles } from "@/lib/data/live";
import { flashToast } from "@/lib/toast";
import { appVariant, assertWritable } from "@/lib/variant";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

const CONCLUSION_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างสรุป AI ได้";

async function runGeneration(form: FormData, verb: "สร้าง" | "อัปเดต"): Promise<void> {
  assertWritable();
  try {
    await requireWorkspacePermission("items.manage");
  } catch {
    await flashToast(CONCLUSION_DENIED_TH, "error");
    revalidatePath("/live");
    revalidatePath("/live/ideas");
    return;
  }
  const keyword = text(form, "keyword");
  const profile = text(form, "profile");
  const days = Math.max(0, Number(text(form, "days")) || 0);

  let keywords: string[] = [];
  if (!keyword && profile) {
    try {
      const profiles = await listProfiles();
      keywords =
        profiles.find((row) => String(row.id) === profile || row.name === profile)?.keywords ?? [];
    } catch {
      keywords = [];
    }
  }
  const scopeKey = conclusionScopeKey({ keyword, keywords, days });

  const quota = await readQuota();
  if (quota.remaining <= 0) {
    await flashToast(`โควตา AI หมดแล้ว (${AI_QUOTA_LIMIT} ครั้ง/วัน) — ลองใหม่พรุ่งนี้`, "error");
    revalidatePath("/live");
    revalidatePath("/live/ideas");
    return;
  }

  const data = await getSummary(
    keyword ? { q: keyword, days } : keywords.length ? { keywords, days } : { days },
  );
  const businessProfile = await getBusinessProfile().catch(() => null);
  const input: SummarizeInput = {
    items: data.items.slice(0, 12).map((item) => ({
      title: item.title ?? "",
      url: item.url ?? "",
      source: item.source ?? "",
      score: Number(item.score) || 0,
      keyword: item.keyword ?? "",
      body: item.body ?? "",
      published: item.published || item.created_at || "",
    })),
    topTerms: data.topTerms.slice(0, 12),
    profile: businessProfile,
  };

  const { conclusion, source } = await summarizeWithSource(input);
  await saveConclusion(scopeKey, conclusion, {
    generatedAt: new Date().toISOString(),
    itemCount: input.items.length,
    sources: [...new Set(input.items.map((item) => item.source).filter(Boolean))],
    origin: source,
  });
  if (source === "llm") {
    const after = await incrementQuota();
    await flashToast(`${verb}สรุป AI แล้ว (เหลือโควตา ${after.remaining}/${after.limit})`);
  } else {
    // Fallback used no LLM call, so it costs no quota.
    await flashToast("AI ไม่พร้อม — แสดงสรุปจากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
  }
  revalidatePath("/live");
  revalidatePath("/live/ideas");
}

/** First summary for a scope (user-triggered only, counts quota on LLM success). */
export async function generateConclusion(form: FormData): Promise<void> {
  await runGeneration(form, "สร้าง");
}

/** Rewrite the same scope row (user-triggered only, counts quota on LLM success). */
export async function regenerateConclusion(form: FormData): Promise<void> {
  await runGeneration(form, "อัปเดต");
}

/* ------------------------------------------------------------------ */
/* Phase 2 — per-item content generation (manual-only, no auto-post).  */
/* ------------------------------------------------------------------ */

const CONTENT_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างคอนเทนต์ AI ได้";

/** Ideas URL preserving the current scope (keyword/profile/days). */
function ideasUrl(form: FormData, extra?: URLSearchParams): string {
  const params = new URLSearchParams();
  const keyword = text(form, "scopeKeyword");
  const profile = text(form, "scopeProfile");
  const days = text(form, "scopeDays");
  if (keyword) params.set("keyword", keyword);
  if (profile) params.set("profile", profile);
  if (days) params.set("days", days);
  if (extra) {
    for (const [key, value] of extra) params.set(key, value);
  }
  const query = params.toString();
  return `/live/ideas${query ? `?${query}` : ""}`;
}

/**
 * Generate a content draft for one collected item in the chosen style × format.
 * Editor and above only; viewer submissions are denied with a toast (never generate).
 * Mockup skips the writable/permission gates and serves the fixture — fully offline.
 */
export async function generateContentAction(form: FormData): Promise<void> {
  const mockup = appVariant() === "mockup";
  if (!mockup) {
    assertWritable();
    try {
      await requireWorkspacePermission("items.manage");
    } catch {
      await flashToast(CONTENT_DENIED_TH, "error");
      redirect(ideasUrl(form));
    }
  }

  const itemId = text(form, "itemId");
  const styleRaw = text(form, "style");
  const formatRaw = text(form, "format");
  const title = text(form, "title");
  if (!itemId || !title || !isContentStyle(styleRaw) || !isContentFormat(formatRaw)) {
    await flashToast("ข้อมูลไม่ครบ — เลือกสไตล์และรูปแบบแล้วลองใหม่", "error");
    redirect(ideasUrl(form));
  }

  const quota = await readQuota();
  if (quota.remaining <= 0) {
    await flashToast(`โควตา AI หมดแล้ว (${AI_QUOTA_LIMIT} ครั้ง/วัน) — ลองใหม่พรุ่งนี้`, "error");
    redirect(ideasUrl(form));
  }

  const scopeKey = contentScopeKey(itemId, styleRaw, formatRaw);
  const businessProfile = await getBusinessProfile().catch(() => null);
  const { draft, source } = await generateContentWithSource(
    {
      item: {
        id: itemId,
        title,
        url: text(form, "url"),
        source: text(form, "source"),
        score: Number(text(form, "score")) || 0,
        keyword: text(form, "keyword"),
      },
      profile: businessProfile,
    },
    styleRaw,
    formatRaw,
  );
  await saveContent(scopeKey, draft);
  if (source === "llm") {
    const after = await incrementQuota();
    await flashToast(`สร้างคอนเทนต์แล้ว (เหลือโควตา ${after.remaining}/${after.limit})`);
  } else {
    // Fallback used no LLM call, so it costs no quota.
    await flashToast("AI ไม่พร้อม — แสดงดราฟต์จากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
  }
  redirect(
    `${ideasUrl(form, new URLSearchParams({ item: itemId, style: styleRaw, format: formatRaw }))}#content-draft`,
  );
}

/* ------------------------------------------------------------------ */
/* Phase 3 — three-step content plan (manual-only, no auto-publish).   */
/* ------------------------------------------------------------------ */

const PLAN_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้";

/** Plan URL preserving the plan id (and optionally the step highlight). */
function planUrl(form: FormData, extra?: URLSearchParams): string {
  const params = new URLSearchParams();
  const planId = text(form, "planId");
  if (planId) params.set("plan", planId);
  if (extra) {
    for (const [key, value] of extra) params.set(key, value);
  }
  const query = params.toString();
  return `/live/plan${query ? `?${query}` : ""}`;
}

const PLAN_STEP_LABEL: Record<PlanStep, string> = {
  strategy: "กลยุทธ์",
  pillars: "เสาหลัก",
  calendar: "ปฏิทิน",
};

/**
 * Generate one plan step from the F1 interview answers.
 * Editor and above only; viewer submissions are denied with a toast (never generate).
 * Mockup skips the writable/permission gates and serves the fixture — fully offline.
 */
export async function generatePlanAction(form: FormData): Promise<void> {
  const mockup = appVariant() === "mockup";
  if (!mockup) {
    assertWritable();
    try {
      await requireWorkspacePermission("items.manage");
    } catch {
      await flashToast(PLAN_DENIED_TH, "error");
      redirect(planUrl(form));
    }
  }

  const planId = text(form, "planId") || "default";
  const stepRaw = text(form, "step");
  if (!isPlanStep(stepRaw)) {
    await flashToast("ขั้นตอนไม่ถูกต้อง — เลือกขั้นตอนแล้วลองใหม่", "error");
    redirect(planUrl(form));
  }
  const step: PlanStep = stepRaw;
  const businessProfile = await getBusinessProfile().catch(() => null);
  const input: PlanInput = {
    product: text(form, "product"),
    audience: text(form, "audience"),
    goal: text(form, "goal"),
    profile: businessProfile,
  };
  if (!input.product || !input.audience || !input.goal) {
    await flashToast("กรอกสินค้า กลุ่มเป้าหมาย และเป้าหมายก่อนสร้างแผน", "error");
    redirect(planUrl(form));
  }

  const quota = await readQuota();
  if (quota.remaining <= 0) {
    await flashToast(`โควตา AI หมดแล้ว (${AI_QUOTA_LIMIT} ครั้ง/วัน) — ลองใหม่พรุ่งนี้`, "error");
    redirect(planUrl(form));
  }

  // Later steps reuse earlier drafts and recent collected market items as context; calendar requires approval.
  let context = text(form, "context");
  let approvedPillars: PlanPillar[] = [];
  if (!mockup) {
    const market = await getSummary({ days: 30 }).catch(() => null);
    if (market?.items?.length) {
      const topTitles = market.items
        .slice(0, 5)
        .map((item) => `- ${item.title} (${item.source})`)
        .join("\n");
      const terms = market.topTerms
        .slice(0, 6)
        .map(([word]) => word)
        .join(", ");
      const signalBlock = `สัญญาณตลาดล่าสุด (30 วัน):\n${topTitles}${terms ? `\nคำยอดนิยม: ${terms}` : ""}`;
      context = context ? `${context}\n${signalBlock}` : signalBlock;
    }
  }
  if (!mockup && (step === "pillars" || step === "calendar")) {
    const strategyRow = await getPlan(planScopeKey(planId, "strategy"));
    const summary = strategyRow.plan?.strategy?.summary?.trim();
    if (summary) context = context ? `${context}\nกลยุทธ์: ${summary}` : `กลยุทธ์: ${summary}`;
  }
  if (!mockup && step === "calendar") {
    const pillarsRow = await getPlan(planScopeKey(planId, "pillars"));
    const pillars = pillarsRow.plan?.pillars ?? [];
    if (!pillarsRow.plan?.approved || !pillars.length) {
      await flashToast("กรุณาอนุมัติเสาหลักก่อนสร้างปฏิทิน", "error");
      redirect(planUrl(form));
    }
    approvedPillars = pillars;
    context = `${context}\nเสาหลักที่อนุมัติ: ${pillars.map((pillar) => pillar.name).join(" · ")}`;
  }

  const scopeKey = planScopeKey(planId, step);
  const { plan, source } = await generatePlanWithSource(input, step, context, approvedPillars);
  const previous = (await getPlan(scopeKey)).plan ?? {};
  let next: PlanPayload;
  if ("strategy" in plan) next = { ...previous, input, strategy: plan.strategy };
  else if ("pillars" in plan) next = { ...previous, input, pillars: plan.pillars, approved: false };
  else next = { ...previous, input, calendar: plan.calendar };
  await savePlan(scopeKey, next);
  if (source === "llm") {
    const after = await incrementQuota();
    await flashToast(
      `สร้าง${PLAN_STEP_LABEL[step]}แล้ว (เหลือโควตา ${after.remaining}/${after.limit})`,
    );
  } else if (source === "fixture") {
    await flashToast("โหลดแผนตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)", "info");
  } else {
    // Fallback used no LLM call, so it costs no quota.
    await flashToast("AI ไม่พร้อม — แสดงแผนจากบรีฟแทน (ไม่คิดโควตา)", "info");
  }
  redirect(planUrl(form, new URLSearchParams({ step })));
}

/**
 * Save F2 pillar edits and/or the approval flag. No LLM call, so no quota.
 * Editor and above only; mockup is a no-op redirect (fixtures are fixed).
 */
export async function savePlanAction(form: FormData): Promise<void> {
  const mockup = appVariant() === "mockup";
  if (!mockup) {
    assertWritable();
    try {
      await requireWorkspacePermission("items.manage");
    } catch {
      await flashToast(PLAN_DENIED_TH, "error");
      redirect(planUrl(form));
    }
  }

  const planId = text(form, "planId") || "default";
  const stepRaw = text(form, "step");
  if (stepRaw !== "pillars") {
    await flashToast("ขั้นตอนนี้แก้ไขไม่ได้ — แก้ไขได้เฉพาะเสาหลัก", "error");
    redirect(planUrl(form));
  }
  const scopeKey = planScopeKey(planId, stepRaw);
  const previous = (await getPlan(scopeKey)).plan ?? {};

  const pillars: PlanPayload["pillars"] = [];
  for (let index = 0; index < 5; index += 1) {
    const name = text(form, `name_${index}`);
    if (!name) continue;
    pillars.push({
      name,
      idea: text(form, `idea_${index}`) || name,
      imagePrompt: text(form, `image_${index}`) || name,
    });
  }
  if (pillars.length < 3) {
    await flashToast("ต้องมีเสาหลักอย่างน้อย 3 เสา — กรอกชื่อให้ครบก่อนบันทึก", "error");
    redirect(planUrl(form));
  }
  const approved = text(form, "approved") === "yes";
  await savePlan(scopeKey, { ...previous, pillars, approved });
  await flashToast(approved ? "อนุมัติเสาหลักแล้ว — ไปสร้างปฏิทินได้เลย" : "บันทึกเสาหลักแล้ว");
  redirect(planUrl(form, new URLSearchParams({ step: "pillars" })));
}

/* ------------------------------------------------------------------ */
/* Phase 4 — SWOT analysis on the Overview (manual-only, quota-counted). */
/* ------------------------------------------------------------------ */

const SWOT_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะวิเคราะห์ SWOT ได้";

/**
 * The Overview SWOT card posts this server-computed fingerprint (same shape as
 * the conclusion scope key). Anything else is a stale/forged form — reject
 * before any generation or write (fail closed).
 */
function isSwotScopeKey(value: string): boolean {
  return value.length > 0 && value.includes("|days:") && /\|\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Analyze SWOT for an overview scope. Editor and above only; viewer
 * submissions are denied with a toast (never generate, never write).
 * Mockup skips the writable/permission gates and serves the stored fixture —
 * fully offline, no fetch, no quota. LLM success counts 1 quota; fixture and
 * fallback saves cost nothing.
 */
export async function generateSwotAction(form: FormData): Promise<void> {
  const mockup = appVariant() === "mockup";
  if (!mockup) {
    assertWritable();
    try {
      await requireWorkspacePermission("items.manage");
    } catch {
      await flashToast(SWOT_DENIED_TH, "error");
      revalidatePath("/live");
      return;
    }
  }

  const scopeKey = text(form, "scopeKey");
  if (!isSwotScopeKey(scopeKey)) {
    await flashToast("ขอบเขตไม่ถูกต้อง — รีเฟรชหน้าแล้วลองใหม่", "error");
    revalidatePath("/live");
    return;
  }

  const quota = await readQuota();
  if (quota.remaining <= 0) {
    await flashToast(`โควตา AI หมดแล้ว (${AI_QUOTA_LIMIT} ครั้ง/วัน) — ลองใหม่พรุ่งนี้`, "error");
    revalidatePath("/live");
    return;
  }

  const keyword = text(form, "keyword");
  const profileRef = text(form, "profile");
  const days = Math.max(0, Number(text(form, "days")) || 0);

  let keywords: string[] = [];
  if (!keyword && profileRef) {
    try {
      const profiles = await listProfiles();
      keywords =
        profiles.find((row) => String(row.id) === profileRef || row.name === profileRef)
          ?.keywords ?? [];
    } catch {
      keywords = [];
    }
  }

  const data = await getSummary(
    keyword ? { q: keyword, days } : keywords.length ? { keywords, days } : { days },
  );
  const profile = await getBusinessProfile().catch(() => null);
  const swotItems = data.items.slice(0, 12).map((item) => ({
    title: item.title ?? "",
    url: item.url ?? "",
    source: item.source ?? "",
    score: Number(item.score) || 0,
    keyword: item.keyword ?? "",
    body: item.body ?? "",
    published: item.published || item.created_at || "",
  }));
  const { swot, source } = await generateSwotWithSource({
    items: swotItems,
    topTerms: data.topTerms.slice(0, 12),
    profile,
  });
  await saveSwot(scopeKey, swot, {
    generatedAt: new Date().toISOString(),
    itemCount: swotItems.length,
    sources: [...new Set(swotItems.map((item) => item.source).filter(Boolean))],
    origin: source,
  });
  if (source === "llm") {
    const after = await incrementQuota();
    await flashToast(`วิเคราะห์ SWOT แล้ว (เหลือโควตา ${after.remaining}/${after.limit})`);
  } else if (source === "fixture") {
    await flashToast("โหลด SWOT ตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)", "info");
  } else {
    // Fallback used no LLM call, so it costs no quota.
    await flashToast("AI ไม่พร้อม — แสดง SWOT จากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
  }
  revalidatePath("/live");
}
