"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { PROMPT_VERSION } from "@/lib/ai/contracts";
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
import { type QuotaReservation, refundQuota, reserveQuota } from "@/lib/ai/quota";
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

function monthlyExhaustedToast(limit: number): string {
  return `โควตา AI รายเดือนหมดแล้ว (${limit} ครั้ง/เดือน) — ลองใหม่เดือนหน้าหรือใช้ API ของคุณเองใน Settings → Brain`;
}

async function safeRefund(reservation: QuotaReservation | null): Promise<void> {
  if (!reservation || !reservation.allowed) return;
  try {
    await refundQuota(reservation.period);
  } catch {
    // Best-effort refund: never obscure the user-facing fallback or failure toast.
  }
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

  const reservation = await reserveQuota();
  if (!reservation.allowed) {
    await flashToast(monthlyExhaustedToast(reservation.limit), "error");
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

  let conclusionResult: Awaited<ReturnType<typeof summarizeWithSource>>;
  try {
    conclusionResult = await summarizeWithSource(input);
  } catch {
    await safeRefund(reservation);
    await flashToast("AI ไม่พร้อม — แสดงสรุปจากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
    revalidatePath("/live");
    revalidatePath("/live/ideas");
    return;
  }
  const { conclusion, source, provider, model } = conclusionResult;
  if (source !== "llm") {
    await safeRefund(reservation);
  }

  await saveConclusion(scopeKey, conclusion, {
    generatedAt: new Date().toISOString(),
    itemCount: input.items.length,
    sources: [...new Set(input.items.map((item) => item.source).filter(Boolean))],
    origin: source,
    mode: "owner",
    provider: source === "llm" ? (provider ?? "gemini") : source === "fixture" ? "fixture" : "fallback",
    ...(model && source === "llm" ? { model } : {}),
    promptVersion: PROMPT_VERSION,
    ...(reservation.actorId ? { actorId: reservation.actorId } : {}),
  });

  if (source === "llm") {
    await flashToast(
      `${verb}สรุป AI แล้ว (เหลือโควตา ${reservation.remaining}/${reservation.limit})`,
    );
  } else {
    await flashToast("AI ไม่พร้อม — แสดงสรุปจากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
  }
  revalidatePath("/live");
  revalidatePath("/live/ideas");
}

/** First summary for a scope (user-triggered only, reserves monthly trial quota). */
export async function generateConclusion(form: FormData): Promise<void> {
  await runGeneration(form, "สร้าง");
}

/** Rewrite the same scope row (user-triggered only, reserves monthly trial quota). */
export async function regenerateConclusion(form: FormData): Promise<void> {
  await runGeneration(form, "อัปเดต");
}

/* ------------------------------------------------------------------ */
/* Phase 2 — per-item content generation (manual-only, no auto-post).  */
/* ------------------------------------------------------------------ */

const CONTENT_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างคอนเทนต์ AI ได้";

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

  const reservation = mockup ? null : await reserveQuota();
  if (reservation && !reservation.allowed) {
    await flashToast(monthlyExhaustedToast(reservation.limit), "error");
    redirect(ideasUrl(form));
  }

  const scopeKey = contentScopeKey(itemId, styleRaw, formatRaw);
  const businessProfile = await getBusinessProfile().catch(() => null);
  let contentRes: Awaited<ReturnType<typeof generateContentWithSource>>;
  try {
    contentRes = await generateContentWithSource(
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
  } catch {
    await safeRefund(reservation);
    await flashToast("AI ไม่พร้อม — แสดงดราฟต์จากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
    redirect(ideasUrl(form));
  }
  const { draft, source, provider, model } = contentRes;
  if (source !== "llm") {
    await safeRefund(reservation);
  }

  await saveContent(scopeKey, draft, {
    generatedAt: new Date().toISOString(),
    origin: source,
    mode: "owner",
    provider: source === "llm" ? (provider ?? "gemini") : source === "fixture" ? "fixture" : "fallback",
    ...(model && source === "llm" ? { model } : {}),
    promptVersion: PROMPT_VERSION,
    ...(reservation?.actorId ? { actorId: reservation.actorId } : {}),
  });
  if (source === "llm" && reservation) {
    await flashToast(`สร้างคอนเทนต์แล้ว (เหลือโควตา ${reservation.remaining}/${reservation.limit})`);
  } else {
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

  let context = text(form, "context");
  let approvedPillars: PlanPillar[] = [];
  if (!mockup && step === "calendar") {
    const pillarsRow = await getPlan(planScopeKey(planId, "pillars"));
    const pillars = pillarsRow.plan?.pillars ?? [];
    if (!pillarsRow.plan?.approved || !pillars.length) {
      await flashToast("กรุณาอนุมัติเสาหลัก (F2) ก่อนสร้างปฏิทิน", "error");
      redirect(planUrl(form));
    }
    approvedPillars = pillars;
    context = `${context}\nเสาหลักที่อนุมัติ: ${pillars.map((pillar) => pillar.name).join(" · ")}`;
  }

  const reservation = mockup ? null : await reserveQuota();
  if (reservation && !reservation.allowed) {
    await flashToast(monthlyExhaustedToast(reservation.limit), "error");
    redirect(planUrl(form));
  }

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

  const scopeKey = planScopeKey(planId, step);
  let planRes: Awaited<ReturnType<typeof generatePlanWithSource>>;
  try {
    planRes = await generatePlanWithSource(input, step, context, approvedPillars);
  } catch {
    await safeRefund(reservation);
    await flashToast("AI ไม่พร้อม — แสดงแผนจากบรีฟแทน (ไม่คิดโควตา)", "info");
    redirect(planUrl(form));
  }
  const { plan, source, provider, model } = planRes;
  if (source !== "llm") {
    await safeRefund(reservation);
  }

  const previous = (await getPlan(scopeKey)).plan ?? {};
  const meta = {
    generatedAt: new Date().toISOString(),
    origin: source,
    mode: "owner" as const,
    provider: (source === "llm"
      ? (provider ?? "gemini")
      : source === "fixture"
        ? "fixture"
        : "fallback") as "sensenova" | "gemini" | "fixture" | "fallback",
    ...(model && source === "llm" ? { model } : {}),
    promptVersion: PROMPT_VERSION,
    ...(reservation?.actorId ? { actorId: reservation.actorId } : {}),
  };
  let next: PlanPayload;
  if ("strategy" in plan) next = { ...previous, input, strategy: plan.strategy, meta };
  else if ("pillars" in plan)
    next = { ...previous, input, pillars: plan.pillars, approved: false, meta };
  else next = { ...previous, input, calendar: plan.calendar, meta };
  await savePlan(scopeKey, next);

  if (source === "llm" && reservation) {
    await flashToast(
      `สร้าง${PLAN_STEP_LABEL[step]}แล้ว (เหลือโควตา ${reservation.remaining}/${reservation.limit})`,
    );
  } else if (source === "fixture") {
    await flashToast("โหลดแผนตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)", "info");
  } else {
    await flashToast("AI ไม่พร้อม — แสดงแผนจากบรีฟแทน (ไม่คิดโควตา)", "info");
  }
  redirect(planUrl(form, new URLSearchParams({ step })));
}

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
    await flashToast("ขั้นตอนนี้แก้ไขไม่ได้ — แก้ไขได้เฉพาะเสาหลัก (F2)", "error");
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
  await flashToast(approved ? "อนุมัติเสาหลักแล้ว — ไปต่อ F3 ได้เลย" : "บันทึกเสาหลักแล้ว");
  redirect(planUrl(form, new URLSearchParams({ step: "pillars" })));
}

/* ------------------------------------------------------------------ */
/* Phase 4 — SWOT analysis on the Overview (manual-only, quota-counted). */
/* ------------------------------------------------------------------ */

const SWOT_DENIED_TH = "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะวิเคราะห์ SWOT ได้";

function isSwotScopeKey(value: string): boolean {
  return value.length > 0 && value.includes("|days:") && /\|\d{4}-\d{2}-\d{2}$/.test(value);
}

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

  const reservation = mockup ? null : await reserveQuota();
  if (reservation && !reservation.allowed) {
    await flashToast(monthlyExhaustedToast(reservation.limit), "error");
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

  let swotRes: Awaited<ReturnType<typeof generateSwotWithSource>>;
  try {
    swotRes = await generateSwotWithSource({
      items: swotItems,
      topTerms: data.topTerms.slice(0, 12),
      profile,
    });
  } catch {
    await safeRefund(reservation);
    await flashToast("AI ไม่พร้อม — แสดง SWOT จากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
    revalidatePath("/live");
    return;
  }
  const { swot, source, provider, model } = swotRes;
  if (source !== "llm") {
    await safeRefund(reservation);
  }

  await saveSwot(scopeKey, swot, {
    generatedAt: new Date().toISOString(),
    itemCount: swotItems.length,
    sources: [...new Set(swotItems.map((item) => item.source).filter(Boolean))],
    origin: source,
    mode: "owner",
    provider: source === "llm" ? (provider ?? "gemini") : source === "fixture" ? "fixture" : "fallback",
    ...(model && source === "llm" ? { model } : {}),
    promptVersion: PROMPT_VERSION,
    ...(reservation?.actorId ? { actorId: reservation.actorId } : {}),
  });

  if (source === "llm" && reservation) {
    await flashToast(`วิเคราะห์ SWOT แล้ว (เหลือโควตา ${reservation.remaining}/${reservation.limit})`);
  } else if (source === "fixture") {
    await flashToast("โหลด SWOT ตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)", "info");
  } else {
    await flashToast("AI ไม่พร้อม — แสดง SWOT จากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
  }
  revalidatePath("/live");
}
