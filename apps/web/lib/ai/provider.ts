import "server-only";

import { callServerLlm, type ServerLlmProvider } from "@/lib/ai/adapters/server";
import {
  type AiConclusion,
  type AiDraft,
  type AiSwot,
  type BusinessProfile,
  CONTENT_FORMATS,
  CONTENT_STYLES,
  type ConclusionSource,
  type ContentFormat,
  type ContentInput,
  type ContentSource,
  type ContentStyle,
  isAiConclusion,
  isAiDraft,
  isAiSwot,
  isBusinessProfile,
  isContentFormat,
  isContentStyle,
  isPlanCalendar,
  isPlanPillars,
  isPlanStep,
  isPlanStepResult,
  isPlanStrategy,
  PLAN_STEPS,
  type PlanDay,
  type PlanInput,
  type PlanPillar,
  type PlanSource,
  type PlanStep,
  type PlanStepResult,
  type PlanStrategy,
  PROFILE_BUDGET,
  type SummarizeInput,
  type SummarizeItem,
  type SwotInput,
  type SwotSource,
  parseConclusion,
  parseContent,
  parsePlanStep,
  parseSwot,
  stripJsonFences,
} from "@/lib/ai/contracts";
import {
  profileBlock,
  promptForAnalysisAssist,
  promptForContent,
  promptForPlan,
  promptForSummary,
  promptForSwot,
} from "@/lib/ai/prompts";
import {
  type AnalysisAssistDraft,
  type AnalysisAssistInput,
  fallbackAnalysisDraft,
  sanitizeAnalysisAssist,
} from "@/lib/analysis/assist";
import { MOCK_AI_CONCLUSION, MOCK_AI_PLAN, MOCK_AI_SWOT, mockDraftFor } from "@/lib/mock/fixtures";
import { appVariant } from "@/lib/variant";

export {
  type AiConclusion,
  type AiDraft,
  type AiSwot,
  type BusinessProfile,
  CONTENT_FORMATS,
  CONTENT_STYLES,
  type ConclusionSource,
  type ContentFormat,
  type ContentInput,
  type ContentSource,
  type ContentStyle,
  isAiConclusion,
  isAiDraft,
  isAiSwot,
  isBusinessProfile,
  isContentFormat,
  isContentStyle,
  isPlanCalendar,
  isPlanPillars,
  isPlanStep,
  isPlanStepResult,
  isPlanStrategy,
  PLAN_STEPS,
  type PlanDay,
  type PlanInput,
  type PlanPillar,
  type PlanSource,
  type PlanStep,
  type PlanStepResult,
  type PlanStrategy,
  PROFILE_BUDGET,
  profileBlock,
  type SummarizeInput,
  type SummarizeItem,
  type SwotInput,
  type SwotSource,
};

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
  provider?: ServerLlmProvider;
  model?: string;
  errorCode?: string;
}> {
  if (appVariant() === "mockup") return { conclusion: MOCK_AI_CONCLUSION, source: "fixture" };
  const res = await callServerLlm(promptForSummary(input), {
    temperature: 0.4,
    maxOutputTokens: 1024,
  });
  if (res.ok) {
    const parsed = parseConclusion(res.text);
    if (parsed) {
      return { conclusion: parsed, source: "llm", provider: res.provider, model: res.model };
    }
    return {
      conclusion: fallbackConclusion(input),
      source: "fallback",
      model: res.model,
      errorCode: "unparseable",
    };
  }
  return {
    conclusion: fallbackConclusion(input),
    source: "fallback",
    model: res.model,
    errorCode: res.code,
  };
}

/** Summarize a scope; falls back to rule-based on any failure — never throws to the page. */
export async function summarize(input: SummarizeInput): Promise<AiConclusion> {
  return (await summarizeWithSource(input)).conclusion;
}

/** Fixture lookup key: one fixed draft per style × format. */
export function contentFixtureKey(style: ContentStyle, format: ContentFormat): string {
  return `${style}|${format}`;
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
): Promise<{
  draft: AiDraft;
  source: ContentSource;
  provider?: ServerLlmProvider;
  model?: string;
  errorCode?: string;
}> {
  if (appVariant() === "mockup") {
    return { draft: mockDraftFor(style, format), source: "fixture" };
  }
  const res = await callServerLlm(promptForContent(input, style, format), {
    temperature: 0.7,
    maxOutputTokens: 1024,
  });
  if (res.ok) {
    const parsed = parseContent(res.text);
    if (parsed) {
      return { draft: parsed, source: "llm", provider: res.provider, model: res.model };
    }
    return {
      draft: fallbackDraft(input, style, format),
      source: "fallback",
      model: res.model,
      errorCode: "unparseable",
    };
  }
  return {
    draft: fallbackDraft(input, style, format),
    source: "fallback",
    model: res.model,
    errorCode: res.code,
  };
}

/** Generate a draft; falls back to rule-based on any failure — never throws to the page. */
export async function generateContent(
  input: ContentInput,
  style: ContentStyle,
  format: ContentFormat,
): Promise<AiDraft> {
  return (await generateContentWithSource(input, style, format)).draft;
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
  provider?: ServerLlmProvider;
  model?: string;
  errorCode?: string;
}> {
  if (appVariant() === "mockup") return { swot: MOCK_AI_SWOT, source: "fixture" };
  const res = await callServerLlm(promptForSwot(input), {
    temperature: 0.4,
    maxOutputTokens: 1024,
  });
  if (res.ok) {
    const parsed = parseSwot(res.text);
    if (parsed) return { swot: parsed, source: "llm", provider: res.provider, model: res.model };
    return {
      swot: fallbackSwot(input),
      source: "fallback",
      model: res.model,
      errorCode: "unparseable",
    };
  }
  return {
    swot: fallbackSwot(input),
    source: "fallback",
    model: res.model,
    errorCode: res.code,
  };
}

/** SWOT for a scope; falls back to rule-based on any failure — never throws to the page. */
export async function generateSwot(input: SwotInput): Promise<AiSwot> {
  return (await generateSwotWithSource(input)).swot;
}

const PLAN_DAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"] as const;
const PLAN_FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"] as const;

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

/** Rule-based plan step grounded in interview answers and approved F2 pillars. */
export function fallbackPlan(
  input: PlanInput,
  step: PlanStep,
  approvedPillars: PlanPillar[] = [],
): PlanStepResult {
  const product = input.product.trim() || "สินค้า/บริการของเรา";
  const audience = input.audience.trim() || "กลุ่มเป้าหมายหลัก";
  const goal = input.goal.trim() || "เพิ่มยอดขายและการจดจำแบรนด์";
  if (step === "pillars") {
    return {
      pillars: [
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
      ],
    };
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
): Promise<{
  plan: PlanStepResult;
  source: PlanSource;
  provider?: ServerLlmProvider;
  model?: string;
  errorCode?: string;
}> {
  if (appVariant() === "mockup") {
    if (step === "pillars") return { plan: { pillars: MOCK_AI_PLAN.pillars }, source: "fixture" };
    if (step === "calendar")
      return { plan: { calendar: MOCK_AI_PLAN.calendar }, source: "fixture" };
    return { plan: { strategy: MOCK_AI_PLAN.strategy }, source: "fixture" };
  }
  const safeStep = isPlanStep(step) ? step : "strategy";
  const res = await callServerLlm(promptForPlan(input, safeStep, context), {
    temperature: 0.6,
    maxOutputTokens: 2048,
  });
  if (res.ok) {
    const parsed = parsePlanStep(res.text, safeStep);
    if (parsed) return { plan: parsed, source: "llm", provider: res.provider, model: res.model };
    return {
      plan: fallbackPlan(input, safeStep, approvedPillars),
      source: "fallback",
      model: res.model,
      errorCode: "unparseable",
    };
  }
  return {
    plan: fallbackPlan(input, safeStep, approvedPillars),
    source: "fallback",
    model: res.model,
    errorCode: res.code,
  };
}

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

/** Synthesize structured comparison rows, cited findings, and coverage gaps from selected evidence. */
export async function draftAnalysisWithSource(input: AnalysisAssistInput): Promise<{
  draft: AnalysisAssistDraft;
  source: "llm" | "fallback";
  provider?: ServerLlmProvider;
  model?: string;
  errorCode?: string;
}> {
  if (appVariant() === "mockup") {
    return { draft: fallbackAnalysisDraft(input), source: "fallback" };
  }
  const validIds = new Set(input.snapshots.map((s) => s.id));
  const res = await callServerLlm(promptForAnalysisAssist(input), {
    temperature: 0.3,
    maxOutputTokens: 1536,
  });
  if (res.ok) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(stripJsonFences(res.text));
    } catch {
      parsed = null;
    }
    const sanitized = sanitizeAnalysisAssist(parsed, validIds);
    if (sanitized) return { draft: sanitized, source: "llm", provider: res.provider, model: res.model };
    return {
      draft: fallbackAnalysisDraft(input),
      source: "fallback",
      model: res.model,
      errorCode: "unparseable",
    };
  }
  return {
    draft: fallbackAnalysisDraft(input),
    source: "fallback",
    model: res.model,
    errorCode: res.code,
  };
}
