"use server";

import { revalidatePath } from "next/cache";

import { PROMPT_VERSION } from "@/lib/ai/contracts";
import {
  generateSwotWithSource,
  type SummarizeInput,
  summarizeWithSource,
} from "@/lib/ai/provider";
import { type QuotaReservation, refundQuota, reserveQuota } from "@/lib/ai/quota";
import { conclusionScopeKey, getBusinessProfile, saveConclusion, saveSwot } from "@/lib/ai/store";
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
  if (!reservation?.allowed) return;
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
    provider:
      source === "llm" ? (provider ?? "gemini") : source === "fixture" ? "fixture" : "fallback",
    ...(model && source === "llm" ? { model } : {}),
    promptVersion: PROMPT_VERSION,
    ...(reservation.actorId ? { actorId: reservation.actorId } : {}),
  });

  if (source === "llm") {
    await flashToast(`${verb}สรุป AI แล้ว (เหลือโควตา ${reservation.remaining}/${reservation.limit})`);
  } else {
    await flashToast("AI ไม่พร้อม — แสดงสรุปจากข้อมูลดิบแทน (ไม่คิดโควตา)", "info");
  }
  revalidatePath("/live");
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
    provider:
      source === "llm" ? (provider ?? "gemini") : source === "fixture" ? "fixture" : "fallback",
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
