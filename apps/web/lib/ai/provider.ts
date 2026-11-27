import "server-only";

import {
  type AnalysisAssistDraft,
  type AnalysisAssistInput,
  fallbackAnalysisDraft,
  sanitizeAnalysisAssist,
} from "@/lib/analysis/assist";
import { MOCK_AI_CONCLUSION, MOCK_AI_PLAN, MOCK_AI_SWOT, mockDraftFor } from "@/lib/mock/fixtures";
import { appVariant } from "@/lib/variant";

/** AI summary for a scope: what's happening, what to watch, what to do next. */
export type AiConclusion = {
  issues: string[];
  risks: string[];
  suggestions: string[];
};

export type SummarizeItem = {
  title: string;
  url: string;
  source: string;
  score: number;
  keyword: string;
  body?: string;
  published?: string;
};

export type SummarizeInput = {
  items: SummarizeItem[];
  topTerms: [string, number][];
  /** Optional business context; prepended to the prompt when non-empty. */
  profile?: BusinessProfile | null;
};

/** Where a conclusion came from: fixture (mockup), live LLM, or rule-based fallback. */
export type ConclusionSource = "fixture" | "llm" | "fallback";

export function isAiConclusion(value: unknown): value is AiConclusion {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (["issues", "risks", "suggestions"] as const).every(
    (key) =>
      Array.isArray(record[key]) &&
      (record[key] as unknown[]).length > 0 &&
      (record[key] as unknown[]).every(
        (entry) => typeof entry === "string" && entry.trim().length > 0,
      ),
  );
}

const DEFAULT_MODEL = "gemini-3.1-flash-lite";
const TIMEOUT_MS = 15_000;
const MAX_ITEMS = 12;
const MAX_TERMS = 12;

function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

function endpoint(): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`;
}

function formatPromptItem(item: SummarizeItem, index: number): string {
  const pub = typeof item.published === "string" ? item.published.trim().slice(0, 10) : "";
  const bodyRaw = typeof item.body === "string" ? item.body.replace(/\s+/g, " ").trim() : "";
  const snippet = bodyRaw && bodyRaw !== item.title.trim() ? ` — ${bodyRaw.slice(0, 140)}` : "";
  const datePart = pub ? `, วันที่: ${pub}` : "";
  return `${index + 1}. ${item.title} (แหล่ง: ${item.source}, คีย์เวิร์ด: ${item.keyword}, reach: ${Number(item.score) || 0}${datePart})${snippet}`;
}

function promptFor(input: SummarizeInput): string {
  const lines = input.items.slice(0, MAX_ITEMS).map(formatPromptItem);
  const terms = input.topTerms
    .slice(0, MAX_TERMS)
    .map(([word, count]) => `${word} (${count})`)
    .join(", ");
  const body = [
    "สรุปภาพรวมโซเชียลต่อไปนี้เป็นภาษาไทย ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:",
    '{"issues": ["ประเด็นเด่น 3 ข้อ"], "risks": ["ความเสี่ยง 3 ข้อ"], "suggestions": ["ควรทำอะไรต่อ 3 ข้อ"]}',
    "",
    "รายการเด่น:",
    ...lines,
    "",
    `คำยอดนิยม: ${terms || "-"}`,
  ].join("\n");
  const block = profileBlock(input.profile);
  return block ? `${block}\n\n${body}` : body;
}

function extractText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((part) => (part as { text?: unknown }).text)
    .filter((entry): entry is string => typeof entry === "string")
    .join("")
    .trim();
  return text || null;
}

function parseConclusionText(text: string): AiConclusion | null {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!isAiConclusion(parsed)) return null;
    return {
      issues: parsed.issues.map((entry) => entry.trim()).slice(0, 3),
      risks: parsed.risks.map((entry) => entry.trim()).slice(0, 3),
      suggestions: parsed.suggestions.map((entry) => entry.trim()).slice(0, 3),
    };
  } catch {
    return null;
  }
}

async function callGemini(input: SummarizeInput): Promise<AiConclusion> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");
  // Body is built as an object (UTF-8 Thai safe) — never shell-interpolated.
  const body = {
    contents: [{ role: "user", parts: [{ text: promptFor(input) }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.4,
      maxOutputTokens: 1024,
    },
  };
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // Network/timeout: one retry.
      lastError = error;
      continue;
    }
    if (response.status === 429 || response.status === 503) {
      lastError = new Error(`gemini ${response.status}`);
      continue;
    }
    if (!response.ok) throw new Error(`gemini ${response.status}`);
    const text = extractText(await response.json());
    const parsed = text ? parseConclusionText(text) : null;
    if (!parsed) throw new Error("gemini response unparseable");
    return parsed;
  }
  throw lastError instanceof Error ? lastError : new Error("gemini request failed");
}

/** Rule-based fallback from the same summary input — never throws, never empty. */
export function fallbackConclusion(input: SummarizeInput): AiConclusion {
  const ranked = [...input.items].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  if (!ranked.length) {
    return {
      issues: ["ยังไม่มีข้อมูลในขอบเขตนี้"],
      risks: ["ตัดสินใจจากข้อมูลว่างเปล่าเสี่ยงพลาด — เก็บข้อมูลก่อน"],
      suggestions: ["เก็บข้อมูลหรือขยายช่วงเวลา แล้วกดสร้างสรุปใหม่อีกครั้ง"],
    };
  }
  const bySource = new Map<string, SummarizeItem[]>();
  for (const item of ranked) {
    const list = bySource.get(item.source) ?? [];
    list.push(item);
    bySource.set(item.source, list);
  }
  const sources = [...bySource.entries()].sort((a, b) => b[1].length - a[1].length);
  const [topSource, topList] = sources[0];

  const issues = ranked.slice(0, 3).map((item) => `เรื่องเด่นจาก ${item.source}: ${item.title}`);

  const risks: string[] = [
    `กระแสกระจุกที่ ${topSource} (${topList.length}/${ranked.length} รายการ) — ระวังมุมมองด้านเดียว`,
  ];
  if (sources.length <= 2) {
    risks.push(`มีเพียง ${sources.length} แหล่งข่าวในขอบเขตนี้ — มุมมองอาจไม่ครบ`);
  } else {
    risks.push("ประเด็นกระจายหลายแหล่ง — เลือกมุมที่ตรงกลุ่มเป้าหมายก่อนทำคอนเทนต์");
  }
  const topTerm = input.topTerms[0]?.[0];
  risks.push(
    topTerm
      ? `คำยอดนิยม "${topTerm}" อาจเป็น noise — ดูบริบทก่อนใช้ตั้งชื่อคอนเทนต์`
      : "ยังไม่มีคำยอดนิยมในขอบเขตนี้ — สัญญาณอาจน้อยเกินไป",
  );

  const suggestions: string[] = [];
  if (ranked[0]) suggestions.push(`ทำคลิปสั้นจากเรื่อง "${ranked[0].title}"`);
  if (ranked[1]) suggestions.push(`เขียนโพสต์ SEO ต่อยอด "${ranked[1].title}"`);
  if (topTerm) {
    suggestions.push(`ทำ FAQ 3 ข้อรอบคำว่า "${topTerm}"`);
  } else if (ranked[2]) {
    suggestions.push(`หยิบ "${ranked[2].title}" ไปทำโพลชวนคุย`);
  }

  return { issues, risks: risks.slice(0, 3), suggestions: suggestions.slice(0, 3) };
}

export async function summarizeWithSource(input: SummarizeInput): Promise<{
  conclusion: AiConclusion;
  source: ConclusionSource;
}> {
  // Mockup: fixture only, no fetch, no Supabase.
  if (appVariant() === "mockup") return { conclusion: MOCK_AI_CONCLUSION, source: "fixture" };
  try {
    return { conclusion: await callGemini(input), source: "llm" };
  } catch {
    return { conclusion: fallbackConclusion(input), source: "fallback" };
  }
}

/** Summarize a scope; falls back to rule-based on any failure — never throws to the page. */
export async function summarize(input: SummarizeInput): Promise<AiConclusion> {
  return (await summarizeWithSource(input)).conclusion;
}

/* ------------------------------------------------------------------ */
/* Phase 2 — per-item content generation (style × format).             */
/* ------------------------------------------------------------------ */

export const CONTENT_STYLES = ["formal", "casual", "sales", "storytelling"] as const;
export type ContentStyle = (typeof CONTENT_STYLES)[number];

export const CONTENT_FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"] as const;
export type ContentFormat = (typeof CONTENT_FORMATS)[number];

export type ContentItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  score: number;
  keyword: string;
};

export type ContentInput = {
  item: ContentItem;
  /** Optional business context; prepended to the prompt when non-empty. */
  profile?: BusinessProfile | null;
};

/** A generated content draft for one item in one style × format. */
export type AiDraft = {
  draft: string;
};

/** Where a draft came from: fixture (mockup), live LLM, or rule-based fallback. */
export type ContentSource = "fixture" | "llm" | "fallback";

export function isContentStyle(value: unknown): value is ContentStyle {
  return typeof value === "string" && (CONTENT_STYLES as readonly string[]).includes(value);
}

export function isContentFormat(value: unknown): value is ContentFormat {
  return typeof value === "string" && (CONTENT_FORMATS as readonly string[]).includes(value);
}

export function isAiDraft(value: unknown): value is AiDraft {
  if (!value || typeof value !== "object") return false;
  const draft = (value as { draft?: unknown }).draft;
  return typeof draft === "string" && draft.trim().length > 0;
}

/** Fixture lookup key: one fixed draft per style × format. */
export function contentFixtureKey(style: ContentStyle, format: ContentFormat): string {
  return `${style}|${format}`;
}

const STYLE_TONE: Record<ContentStyle, string> = {
  formal: "น้ำเสียงทางการ สุภาพ น่าเชื่อถือ เหมาะกับองค์กร",
  casual: "น้ำเสียงกันเอง สนุก อ่านง่าย เหมือนเพื่อนเล่าให้ฟัง",
  sales: "น้ำเสียงชวนซื้อ เน้นประโยชน์และความคุ้มค่า ปิดด้วยคำชวนตัดสินใจ",
  storytelling: "น้ำเสียงเล่าเรื่อง มีตัวละคร สถานการณ์ และอารมณ์ร่วม",
};

const FORMAT_GUIDE: Record<ContentFormat, string> = {
  คลิปสั้น: "สคริปต์คลิปสั้น: เปิดด้วย hook 1 บรรทัด ตามด้วยประเด็นสั้นๆ 3 ข้อ ปิดด้วย CTA 1 บรรทัด",
  "โพสต์ SEO": "โพสต์ SEO: พาดหัวที่น่าคลิก เกริ่น 2-3 ประโยค หัวข้อย่อยพร้อมบูลเล็ต และสรุปทิ้งท้าย",
  "FAQ 3 ข้อ": "คำถามที่พบบ่อย 3 ข้อ แต่ละข้อมีคำตอบสั้นๆ 1-2 ประโยค",
};

function promptForContent(input: ContentInput, style: ContentStyle, format: ContentFormat): string {
  const item = input.item;
  const body = [
    "เขียนดราฟต์คอนเทนต์ภาษาไทยจากข่าวต่อไปนี้ ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:",
    '{"draft": "ดราฟต์คอนเทนต์ฉบับเต็ม"}',
    "",
    `หัวข้อ: ${item.title || "-"}`,
    `แหล่ง: ${item.source || "-"} · คีย์เวิร์ด: ${item.keyword || "-"}`,
    `สไตล์: ${STYLE_TONE[style]}`,
    `รูปแบบ: ${FORMAT_GUIDE[format]}`,
    "เงื่อนไข: อ้างอิงเฉพาะประเด็นจากหัวข้อที่ให้ ห้ามแต่งข้อเท็จจริงเพิ่ม",
  ].join("\n");
  const block = profileBlock(input.profile);
  return block ? `${block}\n\n${body}` : body;
}

function parseDraftText(text: string): AiDraft | null {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (isAiDraft(parsed)) return { draft: parsed.draft.trim() };
    // Some models split the draft into title + body instead of one field.
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      if (typeof record.title === "string" && typeof record.body === "string") {
        const draft = `${record.title.trim()}\n\n${record.body.trim()}`.trim();
        if (draft) return { draft };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function callGeminiDraft(
  input: ContentInput,
  style: ContentStyle,
  format: ContentFormat,
): Promise<AiDraft> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");
  // Body is built as an object (UTF-8 Thai safe) — never shell-interpolated.
  const body = {
    contents: [{ role: "user", parts: [{ text: promptForContent(input, style, format) }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.7,
      maxOutputTokens: 1024,
    },
  };
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // Network/timeout: one retry.
      lastError = error;
      continue;
    }
    if (response.status === 429 || response.status === 503) {
      lastError = new Error(`gemini ${response.status}`);
      continue;
    }
    if (!response.ok) throw new Error(`gemini ${response.status}`);
    const text = extractText(await response.json());
    const parsed = text ? parseDraftText(text) : null;
    if (!parsed) throw new Error("gemini response unparseable");
    return parsed;
  }
  throw lastError instanceof Error ? lastError : new Error("gemini request failed");
}

/** Rule-based draft from the collected item — never throws, never empty. */
export function fallbackDraft(
  input: ContentInput,
  style: ContentStyle,
  format: ContentFormat,
): AiDraft {
  const title = input.item.title?.trim() || "ประเด็นนี้";
  const keyword = input.item.keyword?.trim();
  const source = input.item.source?.trim();
  const context = [keyword ? `คีย์เวิร์ด “${keyword}”` : "", source ? `ที่มา ${source}` : ""]
    .filter(Boolean)
    .join(" · ");
  const openers: Record<ContentStyle, string> = {
    formal: `สรุปประเด็นสำคัญจากเรื่อง “${title}”${context ? ` (${context})` : ""} ดังนี้`,
    casual: `มาเมาท์เรื่อง “${title}” กันหน่อย${keyword ? ` สาย “${keyword}” ห้ามพลาด!` : "!"}`,
    sales: `อย่าพลาดกระแส “${title}”${keyword ? ` — โอกาสของคนทำ “${keyword}”` : ""} มาถึงแล้ว!`,
    storytelling: `เรื่องมันเริ่มจากข่าวหนึ่งพาดหัวว่า “${title}” — มาดูกันว่าเอาไปต่อยอดอะไรได้บ้าง`,
  };
  const opener = openers[style];
  if (format === "คลิปสั้น") {
    return {
      draft: [
        `HOOK: ${title} — เรื่องนี้มีอะไรซ่อนอยู่?`,
        `1. เกิดอะไรขึ้น: ${title}`,
        `2. ทำไมต้องสนใจ: ${keyword ? `เกี่ยวกับ “${keyword}” โดยตรง` : "กำลังเป็นกระแส"}`,
        `3. เอาไปใช้: หยิบประเด็นนี้ไปเล่าต่อในมุมของตัวเอง`,
        `CTA: กดติดตามไว้ เดี๋ยวมีตอนต่อ!`,
      ].join("\n"),
    };
  }
  if (format === "โพสต์ SEO") {
    return {
      draft: [
        `# ${title}: สรุปประเด็น${keyword ? `เรื่อง “${keyword}”` : ""}ที่ต้องรู้`,
        "",
        opener,
        "",
        `- ประเด็นหลัก: ${title}`,
        `- ที่มา: ${source || "แหล่งข่าวที่เก็บมา"}${keyword ? ` · คีย์เวิร์ดโฟกัส: ${keyword}` : ""}`,
        `- ต่อยอด: ใช้ประเด็นนี้ตั้งคำถามชวนคุยกับกลุ่มเป้าหมาย`,
        "",
        `สรุป: ${title} — เก็บไว้เป็นวัตถุดิบคอนเทนต์ชิ้นต่อไปได้เลย`,
      ].join("\n"),
    };
  }
  return {
    draft: [
      opener,
      "",
      `Q1: ข่าว “${title}” เกี่ยวกับอะไร?`,
      `A1: ${title}${context ? ` (${context})` : ""}`,
      "",
      `Q2: ทำไมเรื่องนี้ถึงน่าสนใจ?`,
      `A2: ${keyword ? `เพราะแตะคีย์เวิร์ด “${keyword}” ที่กำลังถูกพูดถึง` : "เพราะกำลังเป็นกระแสที่คนสนใจ"}`,
      "",
      "Q3: เอาไปทำคอนเทนต์ต่ออย่างไร?",
      "A3: หยิบคำตอบข้างบนไปขยายเป็นคลิปสั้นหรือโพสต์ แล้วชวนคนดูคอมเมนต์",
    ].join("\n"),
  };
}

export async function generateContentWithSource(
  input: ContentInput,
  style: ContentStyle,
  format: ContentFormat,
): Promise<{ draft: AiDraft; source: ContentSource }> {
  // Mockup: fixture only, no fetch, no Supabase.
  if (appVariant() === "mockup") {
    return { draft: mockDraftFor(style, format), source: "fixture" };
  }
  try {
    return { draft: await callGeminiDraft(input, style, format), source: "llm" };
  } catch {
    return { draft: fallbackDraft(input, style, format), source: "fallback" };
  }
}

/** Generate a draft; falls back to rule-based on any failure — never throws to the page. */
export async function generateContent(
  input: ContentInput,
  style: ContentStyle,
  format: ContentFormat,
): Promise<AiDraft> {
  return (await generateContentWithSource(input, style, format)).draft;
}

/* ------------------------------------------------------------------ */
/* Phase 3 — three-step content plan (F1 strategy → F2 pillars →       */
/* F3 weekly calendar). Every step is user-triggered and shares the    */
/* 20/day quota; mockup returns the fixture, prod falls back to       */
/* rule-based on any failure — never throws to the page.               */
/* ------------------------------------------------------------------ */

export const PLAN_STEPS = ["strategy", "pillars", "calendar"] as const;
export type PlanStep = (typeof PLAN_STEPS)[number];

/** Business interview answers driving all three plan steps. */
export type PlanInput = {
  product: string;
  audience: string;
  goal: string;
  /** Optional business context; prepended to the prompt when non-empty. */
  profile?: BusinessProfile | null;
};

/** F1: one-paragraph strategy + the angles to lean on. */
export type PlanStrategy = {
  summary: string;
  angles: string[];
};

/** F2: one pillar = topic + sample post idea + text-only image prompt. */
export type PlanPillar = {
  name: string;
  idea: string;
  imagePrompt: string;
};

/** F3: one row of the weekly calendar. */
export type PlanDay = {
  day: string;
  pillar: string;
  format: string;
  topic: string;
};

/** Where a plan step came from: fixture (mockup), live LLM, or rule-based fallback. */
export type PlanSource = "fixture" | "llm" | "fallback";

/** One step's generated payload (a step key is always present). */
export type PlanStepResult =
  | { strategy: PlanStrategy }
  | { pillars: PlanPillar[] }
  | { calendar: PlanDay[] };

/* ------------------------------------------------------------------ */
/* Business profile — per-workspace AI context (task-5 storage; task-7 */
/* prepends profileBlock to every prompt below when non-empty). The    */
/* type + validator live here; the store keeps its identical copy for   */
/* the settings path (provider must not import store: import cycle).   */
/* ------------------------------------------------------------------ */

/** One business profile per workspace; empty fields mean "unknown". */
export type BusinessProfile = {
  business_name: string;
  products: string;
  audience: string;
  goals: string;
  competitors?: string | null;
  tone?: string | null;
};

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Valid when at least one of products/audience/goals says something. */
export function isBusinessProfile(value: unknown): value is BusinessProfile {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (typeof record.business_name !== "string") return false;
  if (typeof record.products !== "string") return false;
  if (typeof record.audience !== "string") return false;
  if (typeof record.goals !== "string") return false;
  if (
    !nonEmptyString(record.products) &&
    !nonEmptyString(record.audience) &&
    !nonEmptyString(record.goals)
  )
    return false;
  if (
    record.competitors !== undefined &&
    record.competitors !== null &&
    typeof record.competitors !== "string"
  )
    return false;
  if (record.tone !== undefined && record.tone !== null && typeof record.tone !== "string")
    return false;
  return true;
}

/** Prompt budget for the profile block (chars); longer profiles truncate with a marker. */
export const PROFILE_BUDGET = 600;

/** Thai context block for prompts; empty string when the profile says nothing. */
export function profileBlock(profile: BusinessProfile | null | undefined): string {
  if (!profile || !isBusinessProfile(profile)) return "";
  const lines = [
    profile.business_name.trim() ? `ธุรกิจ: ${profile.business_name.trim()}` : "",
    profile.products.trim() ? `สินค้า/บริการ: ${profile.products.trim()}` : "",
    profile.audience.trim() ? `กลุ่มเป้าหมาย: ${profile.audience.trim()}` : "",
    profile.goals.trim() ? `เป้าหมาย: ${profile.goals.trim()}` : "",
    profile.competitors?.trim() ? `คู่แข่ง: ${profile.competitors.trim()}` : "",
    profile.tone?.trim() ? `โทนเสียง: ${profile.tone.trim()}` : "",
  ].filter(Boolean);
  if (!lines.length) return "";
  const block = `บริบทธุรกิจที่ใช้ประกอบการตอบ (ยึดตามนี้เหนือกระแสทั่วไป):\n${lines.join("\n")}`;
  return block.length > PROFILE_BUDGET ? `${block.slice(0, PROFILE_BUDGET - 1)}…[ตัดทอน]` : block;
}

/* ------------------------------------------------------------------ */
/* SWOT — strengths/weaknesses/opportunities/threats (task-7 wires the */
/* generator; the type + validator live here with the other AI types). */
/* ------------------------------------------------------------------ */

/** SWOT analysis: 3 bullets per quadrant. */
export type AiSwot = {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
};

function nonEmptyList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((entry) => typeof entry === "string" && (entry as string).trim().length > 0)
  );
}

/** Valid when all four quadrants hold exactly 3 non-empty bullets. */
export function isAiSwot(value: unknown): value is AiSwot {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    nonEmptyList(record.strengths) &&
    nonEmptyList(record.weaknesses) &&
    nonEmptyList(record.opportunities) &&
    nonEmptyList(record.threats)
  );
}

/* ------------------------------------------------------------------ */
/* SWOT generator (task-7): fixture in mockup, hardened LLM in prod,   */
/* rule-based fallback grounded in the summary input + profile.         */
/* ------------------------------------------------------------------ */

/** SWOT input: the same summary signal as summarize, plus optional profile. */
export type SwotInput = {
  items: SummarizeItem[];
  topTerms: [string, number][];
  /** Optional business context; prepended to the prompt when non-empty. */
  profile?: BusinessProfile | null;
};

/** Where a SWOT came from: fixture (mockup), live LLM, or rule-based fallback. */
export type SwotSource = "fixture" | "llm" | "fallback";

function promptForSwot(input: SwotInput): string {
  const lines = input.items.slice(0, MAX_ITEMS).map(formatPromptItem);
  const terms = input.topTerms
    .slice(0, MAX_TERMS)
    .map(([word, count]) => `${word} (${count})`)
    .join(", ");
  const body = [
    "วิเคราะห์ SWOT ต่อไปนี้เป็นภาษาไทย ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:",
    '{"strengths": ["จุดแข็ง 3 ข้อ"], "weaknesses": ["จุดอ่อน 3 ข้อ"], "opportunities": ["โอกาส 3 ข้อ"], "threats": ["อุปสรรค 3 ข้อ"]}',
    "เงื่อนไข: ใช้เฉพาะข้อมูลที่ให้มากับบริบทธุรกิจ ห้ามแต่งข้อเท็จจริง/ตัวเลขที่ไม่มีในข้อมูล ห้ามแต่งชื่อคู่แข่งเพิ่ม",
    "",
    "รายการเด่น:",
    ...lines,
    "",
    `คำยอดนิยม: ${terms || "-"}`,
  ].join("\n");
  const block = profileBlock(input.profile);
  return block ? `${block}\n\n${body}` : body;
}

function parseSwotText(text: string): AiSwot | null {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!isAiSwot(parsed)) return null;
    return {
      strengths: parsed.strengths.map((entry) => entry.trim()),
      weaknesses: parsed.weaknesses.map((entry) => entry.trim()),
      opportunities: parsed.opportunities.map((entry) => entry.trim()),
      threats: parsed.threats.map((entry) => entry.trim()),
    };
  } catch {
    return null;
  }
}

async function callGeminiSwot(input: SwotInput): Promise<AiSwot> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");
  // Body is built as an object (UTF-8 Thai safe) — never shell-interpolated.
  const body = {
    contents: [{ role: "user", parts: [{ text: promptForSwot(input) }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.4,
      maxOutputTokens: 1024,
    },
  };
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // Network/timeout: one retry.
      lastError = error;
      continue;
    }
    if (response.status === 429 || response.status === 503) {
      lastError = new Error(`gemini ${response.status}`);
      continue;
    }
    if (!response.ok) throw new Error(`gemini ${response.status}`);
    const text = extractText(await response.json());
    const parsed = text ? parseSwotText(text) : null;
    if (!parsed) throw new Error("gemini response unparseable");
    return parsed;
  }
  throw lastError instanceof Error ? lastError : new Error("gemini request failed");
}

/** Rule-based SWOT grounded in the summary input + profile — never throws, never empty. */
export function fallbackSwot(input: SwotInput): AiSwot {
  const items = Array.isArray(input?.items) ? input.items : [];
  const terms = Array.isArray(input?.topTerms) ? input.topTerms : [];
  const ranked = [...items].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  const firstTerm = terms[0]?.[0];
  const topTerm = typeof firstTerm === "string" ? firstTerm.trim() : "";
  const profile = input?.profile && isBusinessProfile(input.profile) ? input.profile : null;
  const business = profile?.products?.trim() || profile?.business_name?.trim() || "ธุรกิจของเรา";
  const audience = profile?.audience?.trim() || "";
  const goal = profile?.goals?.trim() || "";
  const competitor = profile?.competitors?.trim() || "";
  if (!ranked.length) {
    return {
      strengths: [
        `${business}ยังมีพื้นที่เล่าเรื่องของตัวเองก่อนกระแสจะมา`,
        audience
          ? `รู้ชัดว่าอยากคุยกับ${audience} — เริ่มจากคำถามของพวกเขาก่อนได้เลย`
          : "เริ่มจากคำถามยอดฮิตของกลุ่มเป้าหมายก่อนได้เลย",
        goal ? `ทุกคอนเทนต์ผูกกลับไปที่เป้าหมาย “${goal}” ได้ทันที` : "ทุกคอนเทนต์ผูกกลับไปที่เป้าหมายหลักได้ทันที",
      ],
      weaknesses: [
        "ยังไม่มีข้อมูลในขอบเขตนี้ — วิเคราะห์จากความว่างเปล่าเสี่ยงพลาด",
        audience
          ? `ยังไม่รู้ว่า${audience}สนใจประเด็นไหน — ต้องเก็บข้อมูลก่อน`
          : "ยังไม่รู้ว่ากลุ่มเป้าหมายสนใจประเด็นไหน — ต้องเก็บข้อมูลก่อน",
        "ไม่มีสัญญาณกระแสให้เทียบ — ตัดสินใจเรื่องคอนเทนต์ยาก",
      ],
      opportunities: [
        topTerm
          ? `เก็บข้อมูลรอบคำว่า “${topTerm}” แล้วเป็นเจ้าแรกที่สรุปให้ตลาด`
          : "เก็บข้อมูลแล้วเป็นเจ้าแรกที่สรุปให้ตลาด",
        audience
          ? `ทำ FAQ ตอบคำถามที่${audience}ถามบ่อย ปักธงความเชี่ยวชาญก่อน`
          : "ทำ FAQ ตอบคำถามยอดฮิต ปักธงความเชี่ยวชาญก่อน",
        goal ? `วางคอนเทนต์ชุดแรกให้พาไปสู่เป้าหมาย “${goal}”` : "วางคอนเทนต์ชุดแรกให้พาไปสู่เป้าหมายหลัก",
      ],
      threats: [
        competitor
          ? `คู่แข่งที่ระบุไว้ (${competitor}) อาจขยับก่อนถ้าเราช้า`
          : "เจ้าอื่นอาจหยิบกระแสเดียวกันไปทำก่อนถ้าเราช้า",
        "ตัดสินใจจากข้อมูลว่างเปล่าเสี่ยงหลงทิศ — เก็บข้อมูลก่อนค่อยทุ่มงบ",
        goal
          ? `ถ้าปล่อยเวลาโดยไม่ขยับเข้าใกล้เป้าหมาย “${goal}” จะเสียโอกาส`
          : "ถ้าปล่อยเวลาโดยไม่ขยับ จะเสียโอกาสให้คนที่เริ่มก่อน",
      ],
    };
  }
  const bySource = new Map<string, SummarizeItem[]>();
  for (const item of ranked) {
    const list = bySource.get(item.source) ?? [];
    list.push(item);
    bySource.set(item.source, list);
  }
  const sources = [...bySource.entries()].sort((a, b) => b[1].length - a[1].length);
  const [topSource, topList] = sources[0] as [string, SummarizeItem[]];
  const second = ranked[1]?.title?.trim() || "";
  return {
    strengths: [
      `เรื่องเด่น “${ranked[0]?.title}” มี reach สูงสุด — หยิบไปเล่าต่อได้ทันที`,
      topTerm
        ? `กระแสคำว่า “${topTerm}” ตรงกับสิ่งที่${business}เล่าได้ถนัด`
        : `ประเด็น “${ranked[0]?.title}” ตรงกับสิ่งที่${business}เล่าได้ถนัด`,
      second
        ? `มีวัตถุดิบสำรอง “${second}” ทำคอนเทนต์ต่อเนื่องได้`
        : `${business}มีพื้นที่เล่าเรื่องของตัวเองต่อจากกระแสนี้`,
    ],
    weaknesses: [
      `กระแสกระจุกที่ ${topSource} (${topList.length}/${ranked.length} รายการ) — มุมมองอาจด้านเดียว`,
      sources.length <= 1
        ? "มีเพียงแหล่งข่าวเดียว — สัญญาณยังไม่ครบ"
        : `มีเพียง ${sources.length} แหล่งข่าว — มุมมองอาจยังไม่ครบ`,
      topTerm
        ? `คำว่า “${topTerm}” อาจเป็น noise — ดูบริบทก่อนใช้ตัดสินใจ`
        : "ยังไม่มีคำยอดนิยมชัด — สัญญาณอาจน้อยเกินไป",
    ],
    opportunities: [
      topTerm
        ? `ทำคอนเทนต์เกาะคำว่า “${topTerm}”${audience ? ` เจาะ${audience}โดยตรง` : ""}`
        : `ทำคอนเทนต์เกาะเรื่อง “${ranked[0]?.title}”${audience ? ` เจาะ${audience}โดยตรง` : ""}`,
      audience
        ? `ทำ FAQ 3 ข้อตอบคำถามที่${audience}ถามบ่อย ปักธงก่อนคู่แข่ง`
        : "ทำ FAQ 3 ข้อตอบคำถามยอดฮิต ปักธงก่อนคู่แข่ง",
      goal ? `ผูกทุกชิ้นเข้ากับเป้าหมาย “${goal}” แล้ววัดผลได้ชัด` : "ผูกทุกชิ้นเข้ากับเป้าหมายหลัก แล้ววัดผลได้ชัด",
    ],
    threats: [
      competitor
        ? `คู่แข่งที่ระบุไว้ (${competitor}) อาจเกาะกระแสเดียวกัน — ต้องเล่ามุมต่างให้ชัด`
        : `เจ้าอื่นอาจเกาะกระแส “${topTerm || ranked[0]?.title}” เดียวกัน — ต้องเล่ามุมต่างให้ชัด`,
      `พึ่ง ${topSource} มากไปเสี่ยงข่าวซ้ำหรือข่าวลือที่ยังไม่ยืนยัน`,
      goal
        ? `ถ้าปล่อยกระแสผ่านโดยไม่ขยับเข้าใกล้เป้าหมาย “${goal}” จะเสียโอกาส`
        : "ถ้าปล่อยกระแสผ่านโดยไม่ขยับ จะเสียโอกาสให้คนที่เริ่มก่อน",
    ],
  };
}

export async function generateSwotWithSource(input: SwotInput): Promise<{
  swot: AiSwot;
  source: SwotSource;
}> {
  // Mockup: fixture only, no fetch, no Supabase.
  if (appVariant() === "mockup") return { swot: MOCK_AI_SWOT, source: "fixture" };
  try {
    return { swot: await callGeminiSwot(input), source: "llm" };
  } catch {
    return { swot: fallbackSwot(input), source: "fallback" };
  }
}

/** SWOT for a scope; falls back to rule-based on any failure — never throws to the page. */
export async function generateSwot(input: SwotInput): Promise<AiSwot> {
  return (await generateSwotWithSource(input)).swot;
}
export function isPlanStep(value: unknown): value is PlanStep {
  return typeof value === "string" && (PLAN_STEPS as readonly string[]).includes(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isPlanStrategy(value: unknown): value is PlanStrategy {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    nonEmpty(record.summary) &&
    Array.isArray(record.angles) &&
    record.angles.length > 0 &&
    record.angles.every(nonEmpty)
  );
}

export function isPlanPillars(value: unknown): value is PlanPillar[] {
  return (
    Array.isArray(value) &&
    value.length >= 3 &&
    value.length <= 5 &&
    value.every(
      (entry) =>
        !!entry &&
        typeof entry === "object" &&
        nonEmpty((entry as Record<string, unknown>).name) &&
        nonEmpty((entry as Record<string, unknown>).idea) &&
        nonEmpty((entry as Record<string, unknown>).imagePrompt),
    )
  );
}

const PLAN_DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"] as const;

export function isPlanCalendar(value: unknown): value is PlanDay[] {
  return (
    Array.isArray(value) &&
    value.length === 7 &&
    value.every(
      (entry) =>
        !!entry &&
        typeof entry === "object" &&
        nonEmpty((entry as Record<string, unknown>).day) &&
        nonEmpty((entry as Record<string, unknown>).pillar) &&
        nonEmpty((entry as Record<string, unknown>).format) &&
        nonEmpty((entry as Record<string, unknown>).topic),
    )
  );
}

export function isPlanStepResult(step: PlanStep, value: unknown): value is PlanStepResult {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (step === "strategy") return isPlanStrategy(record.strategy);
  if (step === "pillars") return isPlanPillars(record.pillars);
  return isPlanCalendar(record.calendar);
}

const PLAN_FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"] as const;

function briefOf(input: PlanInput): string {
  return [
    `สินค้า/บริการ: ${input.product.trim() || "-"}`,
    `กลุ่มเป้าหมาย: ${input.audience.trim() || "-"}`,
    `เป้าหมาย: ${input.goal.trim() || "-"}`,
  ].join("\n");
}

function promptForPlan(input: PlanInput, step: PlanStep, context: string): string {
  const head = "วางแผนคอนเทนต์ภาษาไทยจากบรีฟต่อไปนี้ ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:";
  const brief = `\n\nบรีฟ:\n${briefOf(input)}${context ? `\n\nบริบทจากขั้นตอนก่อน:\n${context}` : ""}`;
  let body: string;
  if (step === "strategy") {
    body = `${head}\n{"strategy": {"summary": "กลยุทธ์ 1 ย่อหน้า", "angles": ["มุมสื่อสาร 3 ข้อ"]}}${brief}`;
  } else if (step === "pillars") {
    body = `${head}\n{"pillars": [{"name": "ชื่อเสา", "idea": "ตัวอย่างคอนเทนต์ 1 ชิ้น", "imagePrompt": "คำบรรยายภาพประกอบ (ข้อความเท่านั้น)"}]}\nเงื่อนไข: เสาหลัก 3-5 เสา${brief}`;
  } else {
    body = `${head}\n{"calendar": [{"day": "จันทร์-อาทิตย์", "pillar": "ชื่อเสา", "format": "คลิปสั้น/โพสต์ SEO/FAQ 3 ข้อ", "topic": "หัวข้อของวัน"}]}\nเงื่อนไข: ครบ 7 วัน วันละ 1 ชิ้น เกาะเสาหลักที่อนุมัติ${brief}`;
  }
  const block = profileBlock(input.profile);
  return block ? `${block}\n\n${body}` : body;
}

function parsePlanText(text: string, step: PlanStep): PlanStepResult | null {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!isPlanStepResult(step, parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (step === "strategy") {
      const strategy = record.strategy as PlanStrategy;
      return {
        strategy: {
          summary: strategy.summary.trim(),
          angles: strategy.angles.map((angle) => angle.trim()).slice(0, 3),
        },
      };
    }
    if (step === "pillars") {
      const pillars = (record.pillars as PlanPillar[]).map((pillar) => ({
        name: pillar.name.trim(),
        idea: pillar.idea.trim(),
        imagePrompt: pillar.imagePrompt.trim(),
      }));
      return { pillars: pillars.slice(0, 5) };
    }
    const calendar = (record.calendar as PlanDay[]).map((row) => ({
      day: row.day.trim(),
      pillar: row.pillar.trim(),
      format: row.format.trim(),
      topic: row.topic.trim(),
    }));
    return { calendar: calendar.slice(0, 7) };
  } catch {
    return null;
  }
}

async function callGeminiPlan(
  input: PlanInput,
  step: PlanStep,
  context: string,
): Promise<PlanStepResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");
  // Body is built as an object (UTF-8 Thai safe) — never shell-interpolated.
  const body = {
    contents: [{ role: "user", parts: [{ text: promptForPlan(input, step, context) }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.6,
      maxOutputTokens: 2048,
    },
  };
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // Network/timeout: one retry.
      lastError = error;
      continue;
    }
    if (response.status === 429 || response.status === 503) {
      lastError = new Error(`gemini ${response.status}`);
      continue;
    }
    if (!response.ok) throw new Error(`gemini ${response.status}`);
    const text = extractText(await response.json());
    const parsed = text ? parsePlanText(text, step) : null;
    if (!parsed) throw new Error("gemini response unparseable");
    return parsed;
  }
  throw lastError instanceof Error ? lastError : new Error("gemini request failed");
}

function fallbackAngles(input: PlanInput): string[] {
  const product = input.product.trim() || "สินค้า";
  const audience = input.audience.trim();
  const goal = input.goal.trim();
  return [
    `เล่าประโยชน์ของ${product}ให้ชัดใน 1 ประโยค${audience ? ` สำหรับ${audience}` : ""}`,
    `ใช้รีวิว/ตัวอย่างจริงสร้างความเชื่อใจก่อนชวนตัดสินใจ`,
    goal ? `ทุกชิ้นปิดด้วยทางไปสู่เป้าหมาย “${goal}”` : "ทุกชิ้นปิดด้วยคำชวนลงมือทำอย่างใดอย่างหนึ่ง",
  ];
}

/**
 * Rule-based plan step grounded in the interview answers and the approved F2
 * pillars — never throws, never empty. Approved pillar names win over the
 * hardcoded calendar alternatives so a fallback calendar stays on-brand.
 */
export function fallbackPlan(
  input: PlanInput,
  step: PlanStep,
  approvedPillars: PlanPillar[] = [],
): PlanStepResult {
  const product = input.product.trim() || "สินค้า/บริการของเรา";
  const audience = input.audience.trim() || "กลุ่มเป้าหมายหลัก";
  const goal = input.goal.trim() || "เพิ่มยอดขายและการจดจำแบรนด์";
  if (step === "pillars") {
    const pillars: PlanPillar[] = [
      {
        name: `รู้จัก${product}`,
        idea: `คลิปสั้นแนะนำ ${product} ใน 60 วินาที: คืออะไร ช่วยใครได้บ้าง`,
        imagePrompt: `ภาพ${product}วางบนพื้นหลังสว่าง มีข้อความชื่อสินค้าตัวใหญ่`,
      },
      {
        name: "รีวิวและความเชื่อใจ",
        idea: `โพสต์ SEO รวมรีวิวลูกค้าจริงที่ใช้${product}แล้วเห็นผล`,
        imagePrompt: `ภาพ quote รีวิวลูกค้า 3 ใบเรียงกัน โทนอบอุ่น`,
      },
      {
        name: `เกร็ดน่ารู้สำหรับ${audience}`,
        idea: `FAQ 3 ข้อที่${audience}ถามบ่อยเกี่ยวกับ${product}`,
        imagePrompt: `ภาพอินโฟกราฟิกคำถาม 3 ข้อ ลายเส้นเรียบง่าย`,
      },
      {
        name: `เบื้องหลังและโปรโมชัน`,
        idea: `คลิปสั้นเบื้องหลังการทำ${product} ปิดด้วยข้อเสนอถึงเป้าหมาย “${goal}”`,
        imagePrompt: `ภาพทีมงานขณะทำงาน พร้อมป้ายข้อความโปรโมชัน`,
      },
    ];
    return { pillars };
  }
  if (step === "calendar") {
    const approvedNames = (Array.isArray(approvedPillars) ? approvedPillars : [])
      .map((pillar) => pillar.name.trim())
      .filter(Boolean);
    const names = approvedNames.length
      ? approvedNames
      : ["รู้จักสินค้า", "รีวิวและความเชื่อใจ", "เกร็ดน่ารู้", "เบื้องหลังและโปรโมชัน"];
    return {
      calendar: PLAN_DAYS.map((day, index) => ({
        day,
        pillar: names[index % names.length]!,
        format: PLAN_FORMATS[index % PLAN_FORMATS.length]!,
        topic: `${product} วันที่ ${index + 1}: ${names[index % names.length]} สำหรับ${audience}`,
      })),
    };
  }
  return {
    strategy: {
      summary: `สื่อสาร${product}ให้${audience}เข้าใจใน 1 ประโยค แล้วตอกย้ำด้วยรีวิวจริงทุกสัปดาห์เพื่อไปให้ถึงเป้าหมาย “${goal}”`,
      angles: fallbackAngles(input),
    },
  };
}

export async function generatePlanWithSource(
  input: PlanInput,
  step: PlanStep,
  context = "",
  approvedPillars: PlanPillar[] = [],
): Promise<{ plan: PlanStepResult; source: PlanSource }> {
  // Mockup: fixture only, no fetch, no Supabase.
  if (appVariant() === "mockup") {
    if (step === "pillars") return { plan: { pillars: MOCK_AI_PLAN.pillars }, source: "fixture" };
    if (step === "calendar")
      return { plan: { calendar: MOCK_AI_PLAN.calendar }, source: "fixture" };
    return { plan: { strategy: MOCK_AI_PLAN.strategy }, source: "fixture" };
  }
  try {
    return { plan: await callGeminiPlan(input, step, context), source: "llm" };
  } catch {
    return { plan: fallbackPlan(input, step, approvedPillars), source: "fallback" };
  }
}

/**
 * Generate one plan step; a bad step degrades to the strategy fallback
 * instead of throwing — callers validate first and toast.
 */
export async function generatePlan(
  input: PlanInput,
  step: PlanStep,
  context = "",
  approvedPillars: PlanPillar[] = [],
): Promise<PlanStepResult> {
  return (
    await generatePlanWithSource(
      input,
      isPlanStep(step) ? step : "strategy",
      context,
      approvedPillars,
    )
  ).plan;
}

/* ------------------------------------------------------------------ */
/* Analysis workbench synthesis (LLM grounded strictly in snapshotId) */
/* ------------------------------------------------------------------ */

function promptForAnalysisAssist(input: AnalysisAssistInput): string {
  const lang = input.lang === "en" ? "en" : "th";
  const langInstruction =
    lang === "en"
      ? "Answer in clear, plain business English."
      : "ตอบเป็นภาษาไทยสำหรับเจ้าของธุรกิจ ใช้ภาษาเข้าใจง่าย";
  const contextLines = Object.entries(input.context ?? {})
    .filter(([, value]) => typeof value === "string" && value.trim())
    .map(([key, value]) => `- ${key}: ${value}`);
  const evidenceLines = input.snapshots.slice(0, 20).map((s) => {
    const pub = s.publishedAt?.trim().slice(0, 10);
    const obs = s.observedAt?.trim().slice(0, 10);
    const date = pub ? `published ${pub}` : obs ? `observed ${obs}` : "date unknown";
    const metrics = s.metrics.length
      ? ` · metrics: ${s.metrics.map((m) => `${m.value} ${m.unit}`).join(", ")}`
      : "";
    return `[${s.id}] (${s.channel}, ${date}${metrics}) ${s.excerpt.replace(/\s+/g, " ").trim().slice(0, 400)}`;
  });

  return [
    `${langInstruction} Return JSON ONLY with no markdown or commentary:`,
    '{"rows": [{"snapshotId": "s1", "offer": "price/promo", "terms": ["condition"]}], "findings": [{"text": "concise finding", "snapshotIds": ["s1"]}], "gaps": ["what is still unknown"]}',
    "Rules:",
    "- Cite ONLY existing snapshot IDs (e.g. s1, s2) inside finding.snapshotIds and row.snapshotId.",
    "- Never invent metrics, prices, competitors, or lift estimates not written in the passages.",
    "- State explicitly in `gaps` whenever dates, inclusions, margin, or real customer demand are missing.",
    "",
    `Business question: ${input.question.trim()}`,
    ...(contextLines.length ? ["", "Business context:", ...contextLines] : []),
    "",
    "Selected evidence passages:",
    ...evidenceLines,
  ].join("\n");
}

async function callGeminiAnalysisAssist(input: AnalysisAssistInput): Promise<AnalysisAssistDraft> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");
  const validIds = new Set(input.snapshots.map((s) => s.id));
  const body = {
    contents: [{ role: "user", parts: [{ text: promptForAnalysisAssist(input) }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.3,
      maxOutputTokens: 1536,
    },
  };
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(endpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      lastError = error;
      continue;
    }
    if (response.status === 429 || response.status === 503) {
      lastError = new Error(`gemini ${response.status}`);
      continue;
    }
    if (!response.ok) throw new Error(`gemini ${response.status}`);
    const text = extractText(await response.json());
    if (!text) throw new Error("gemini response empty");
    const cleaned = text
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = null;
    }
    const sanitized = sanitizeAnalysisAssist(parsed, validIds);
    if (!sanitized) throw new Error("gemini response unparseable");
    return sanitized;
  }
  throw lastError instanceof Error ? lastError : new Error("gemini request failed");
}

/** Synthesize structured comparison rows, cited findings, and coverage gaps from selected evidence. */
export async function draftAnalysisWithSource(input: AnalysisAssistInput): Promise<{
  draft: AnalysisAssistDraft;
  source: "llm" | "fallback";
}> {
  if (appVariant() === "mockup") {
    return { draft: fallbackAnalysisDraft(input), source: "fallback" };
  }
  try {
    return { draft: await callGeminiAnalysisAssist(input), source: "llm" };
  } catch {
    return { draft: fallbackAnalysisDraft(input), source: "fallback" };
  }
}
