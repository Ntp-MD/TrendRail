/**
 * Hand-maintained preview fixtures for the mockup. This file is never written by
 * scripts/generate_fixtures.mjs, so regenerating the prod-mirroring data cannot
 * overwrite these deterministic UI states.
 */
import {
  type AiConclusion,
  type AiDraft,
  type AiSwot,
  type BusinessProfile,
  type CompetitorRecord,
  type PlanDay,
  type PlanInput,
  type PlanPillar,
  type PlanStrategy,
  PROMPT_VERSION,
} from "@/lib/ai/contracts";
import type { AnalysisDocument } from "@/lib/analysis/document";
import type { MarketBriefResult } from "@/lib/data/market-brief-runs";
import type {
  BilingualText,
  MonitorObservation,
  MonitorPreviewFixture,
} from "@/lib/monitor/preview-model";
import {
  type BriefSnapshot,
  buildAuthQuickLink,
  type PersistedRailMessage,
  type RailQuickLinkCard,
  type WorkspaceTodo,
} from "@/lib/lead/contracts";

/* ------------------------------------------------------------------ */
/* AI fixtures (Phase 1) — hand-maintained. NOT part of the generated  */
/* MOCK_* data blocks above; leave this section alone when re-running  */
/* scripts/generate_fixtures.mjs. Mockup-only, no network.             */
/* ------------------------------------------------------------------ */

/** Fixed offline queue preview for the shared shell and Collection jobs. */
export const MOCK_QUEUED_JOB = {
  id: 104,
  kind: "collect",
  status: "queued",
  progress: 0,
  total: 0,
  error: null,
  created_at: "2026-11-15T09:00:00Z",
};

export const MOCK_RUNNING_JOB = {
  id: 106,
  kind: "collect",
  status: "running",
  progress: 2,
  total: 4,
  error: null,
  created_at: "2026-11-17T15:00:00Z",
  payload: {
    keyword: "nvidia",
    perSource: {
      gnews: {
        source: "gnews",
        status: "done",
        startedAt: "2026-11-17T15:00:00Z",
        finishedAt: "2026-11-17T15:00:24Z",
        items: 2,
      },
      youtube: {
        source: "youtube",
        status: "running",
        startedAt: null,
        finishedAt: null,
        done: 0,
        total: 2,
      },
    },
  },
};

/**
 * Stale fetch job: queued with no lease and no worker ever claiming it, so the
 * mockup can show the Discard control and the worker-health notice together.
 */
export const MOCK_STALE_JOB = {
  id: 105,
  kind: "fetch",
  status: "queued",
  progress: 0,
  total: 0,
  error: null,
  created_at: "2026-11-17T14:30:00Z",
  payload: { q: "nvidia", sources: ["tiktok"] },
  lease_until: null,
  cancel_requested: false,
};

/** Per-keyword profile collection receipt for the offline preview. */
export const MOCK_PROFILE_COLLECTION = {
  added: 2,
  duplicates: 1,
  failed: [],
  skipped: ["tiktok", "fbads", "ttads"],
};

export const MOCK_FINISHED_PROFILE_JOB = {
  id: 107,
  kind: "fetch",
  status: "done",
  progress: 5,
  total: 5,
  error: null,
  created_at: "2026-11-17T15:02:00Z",
  payload: { profile_id: "mock-profile-1" },
};

const activePreviewJobs = [MOCK_QUEUED_JOB, MOCK_RUNNING_JOB, MOCK_STALE_JOB];
export const MOCK_QUEUE_ACTIVITY = {
  count: activePreviewJobs.length,
  running: activePreviewJobs.some((job) => job.status === "running"),
};

/* ------------------------------------------------------------------ */
/* Source connections fixture — hand-maintained. NOT part of the       */
/* generated MOCK_* data blocks. Mockup-only, no network.              */
/* ------------------------------------------------------------------ */

/**
 * Fixed connection states for the mockup picker and Sources page: TikTok has a
 * local login session (connected), FB Ads still needs setup. Neither value is a
 * secret — only worker-reported status, never session or key contents.
 */
export const MOCK_SOURCE_CONNECTIONS: Record<string, "connected" | "needs_setup" | "disconnected"> =
  {
    tiktok: "connected",
    fbads: "needs_setup",
  };

/**
 * Mockup-only enable settings for the Search Now picker. Hints are display-only,
 * never credentials, and this branch never reaches Supabase or a server action.
 */
export const MOCK_INTEGRATION_SETTINGS: {
  sourceId: string;
  enabled: boolean;
  keyHint: string | null;
}[] = [
  { sourceId: "tiktok", enabled: true, keyHint: null },
  { sourceId: "ttads", enabled: false, keyHint: null },
  { sourceId: "fbads", enabled: true, keyHint: null },
  { sourceId: "S01", enabled: false, keyHint: "1234" },
  { sourceId: "wikipedia", enabled: true, keyHint: null },
  { sourceId: "youtube", enabled: true, keyHint: null },
];

/** Fixed AI summary shown in mockup instead of calling the LLM. */
export const MOCK_AI_CONCLUSION: AiConclusion = {
  issues: [
    "กระแสหลักยังเกาะข่าว Nvidia ฝั่งกูเกิลนิวส์ — หัวข้อซ้ำเรื่องผู้บริหารจนประเด็นอื่นถูกกลบ",
    "คอนเทนต์ SEO/AI Search มาแรงในกลุ่มเอเจนซี — คีย์เวิร์ด “รับทำ SEO” แข่งกันดุ",
    "โฆษณา FB/TikTok กลุ่ม Nvidia เป็นคอนเทนต์ขายสเปกคอม — reach สูงแต่ไม่ใช่ข่าว",
  ],
  risks: [
    "พึ่งแหล่งข่าวเดียว (gnews) เสี่ยงประเด็นซ้ำและข่าวลือที่ยังไม่ยืนยัน",
    "หัวข้อเซนซิทีฟเรื่องบุคคลเสี่ยงผิดนโยบายแพลตฟอร์มถ้านำไปทำคอนเทนต์ตรง ๆ",
    "คีย์เวิร์ด “SEO” ปนกับชื่อบุคคล (Seo Ye Ji) ทำให้สัญญาณเสีย — ควรกรองก่อนต่อยอด",
  ],
  suggestions: [
    "ทำคลิปสั้นสรุป “ประวัติเจนเซน หวง” แบบข้อเท็จจริงล้วน ไม่เล่นประเด็นข่าวลือ",
    "เขียนโพสต์ SEO เปรียบเทียบ “เอเจนซี AI SEO” จาก 5 สำนักในกระแส",
    "ทำ FAQ 3 ข้อตอบ “AI Watermark มีผลต่อ SEO จริงไหม” จากบทความ Marketing Oops!",
  ],
};

/* ------------------------------------------------------------------ */
/* AI content fixtures (Phase 2) — hand-maintained. NOT part of the   */
/* generated MOCK_* data blocks above; leave this section alone when   */
/* re-running scripts/generate_fixtures.mjs. Mockup-only, no network.  */
/* One fixed draft per style × format (4 × 3 = 12). The Ideas page     */
/* shows the collected item above the draft card, so these stay        */
/* generic on purpose — swap the item, keep the style × format shape.   */
/* ------------------------------------------------------------------ */

/** Fixed AI drafts shown in mockup instead of calling the LLM. */
export const MOCK_AI_DRAFTS: Record<string, string> = {
  "formal|คลิปสั้น":
    "HOOK: สรุปประเด็นสำคัญใน 60 วินาที\n1. เกิดอะไรขึ้น: เกริ่นข้อเท็จจริงหลักของข่าว\n2. ผลกระทบ: ใครได้รับผลกระทบบ้าง\n3. สิ่งที่ควรจับตา: ประเด็นต่อเนื่องในสัปดาห์นี้\nCTA: ติดตามสรุปข่าวประจำสัปดาห์ได้ที่เพจของเรา",
  "formal|โพสต์ SEO":
    "# สรุปประเด็นข่าว: ข้อเท็จจริงและสิ่งที่ควรจับตา\n\nบทความนี้สรุปประเด็นสำคัญจากข่าวที่กำลังได้รับความสนใจ พร้อมแหล่งอ้างอิงครบถ้วน\n\n- ประเด็นหลัก: ข้อเท็จจริงที่ยืนยันแล้ว\n- ที่มา: แหล่งข่าวต้นทางที่ตรวจสอบได้\n- ผลกระทบ: กลุ่มที่ได้รับผลกระทบโดยตรง\n\nสรุป: ติดตามพัฒนาการของประเด็นนี้ก่อนตัดสินใจต่อยอดทางธุรกิจ",
  "formal|FAQ 3 ข้อ":
    "คำถามที่พบบ่อยเกี่ยวกับประเด็นข่าวนี้\n\nQ1: ข่าวนี้มีที่มาอย่างไร?\nA1: สรุปที่มาของข่าวพร้อมแหล่งอ้างอิงที่ตรวจสอบได้\n\nQ2: ข้อเท็จจริงที่ยืนยันแล้วมีอะไรบ้าง?\nA2: เฉพาะประเด็นที่มีหลักฐานรองรับ ไม่รวมข่าวลือ\n\nQ3: ควรติดตามประเด็นนี้ต่ออย่างไร?\nA3: ติดตามแถลงการณ์อย่างเป็นทางการก่อนสรุปผล",
  "casual|คลิปสั้น":
    "HOOK: เรื่องนี้ต้องรู้! มาสรุปให้ฟังใน 1 นาที\n1. เกิดอะไรขึ้น: เล่าแบบสั้นๆ เข้าใจง่าย\n2. ทำไมต้องสนใจ: มันเกี่ยวกับเรายังไง\n3. เอาไปเมาท์ต่อ: ประโยคเด็ดไว้คุยกับเพื่อน\nCTA: กดติดตามไว้ เดี๋ยวมีเรื่องมาเมาท์อีก!",
  "casual|โพสต์ SEO":
    "# มาสรุปเรื่องนี้ให้ฟังแบบเข้าใจง่าย\n\nเห็นข่าวนี้กำลังเป็นกระแส เลยขอมาสรุปให้ฟังแบบไม่ต้องอ่านยาว\n\n- เรื่องมันเป็นแบบนี้: เกริ่นสั้นๆ ว่าเกิดอะไรขึ้น\n- ไฮไลต์ที่ต้องรู้: 3 ประเด็นเด็ด\n- แล้วไงต่อ: เรื่องนี้ส่งผลอะไรกับเรา\n\nสรุป: อ่านจบ เมาท์กับเพื่อนรู้เรื่องแน่นอน!",
  "casual|FAQ 3 ข้อ":
    "รวมคำถามที่ทุกคนสงสัยเกี่ยวกับเรื่องนี้\n\nQ1: สรุปสั้นๆ มันคือเรื่องอะไร?\nA1: อธิบายแบบภาษาคน ไม่ใช้ศัพท์ยาก\n\nQ2: ทำไมถึงเป็นกระแส?\nA2: เพราะมันแตะเรื่องที่ทุกคนกำลังสนใจอยู่\n\nQ3: แล้วเราต้องทำอะไรไหม?\nA3: แค่รู้ไว้คุยกับเพื่อนได้ก็พอ หรือหยิบไปทำคอนเทนต์ต่อก็ได้!",
  "sales|คลิปสั้น":
    "HOOK: หยุดเลื่อน! โอกาสแบบนี้ไม่ได้มีบ่อยๆ\n1. ปัญหา: กระแสนี้กำลังบอกอะไรตลาด\n2. ทางออก: สินค้า/บริการของเราช่วยได้ยังไง\n3. หลักฐาน: ลูกค้าที่ใช้แล้วเห็นผลจริง\nCTA: ทักแชทด่วนตอนนี้ รับข้อเสนอพิเศษเฉพาะวันนี้!",
  "sales|โพสต์ SEO":
    "# กระแสนี้คือโอกาส: วิธีเปลี่ยนความสนใจให้เป็นยอดขาย\n\nกระแสที่กำลังมาแรงคือสัญญาณความต้องการของตลาด มาดูวิธีเกาะกระแสให้คุ้ม\n\n- เทรนด์บอกอะไร: ความต้องการที่ซ่อนอยู่ในกระแส\n- ทำไมต้องเรา: จุดแข็งที่ตอบโจทย์เทรนด์นี้โดยตรง\n- รีวิวจากลูกค้าจริง: ผลลัพธ์ที่พิสูจน์แล้ว\n\nสรุป: อย่าปล่อยให้กระแสผ่านไป ทักมาปรึกษาฟรีวันนี้ รับส่วนลดพิเศษ!",
  "sales|FAQ 3 ข้อ":
    "คำถามที่พบบ่อยก่อนตัดสินใจ\n\nQ1: กระแสนี้เกี่ยวอะไรกับฉัน?\nA1: เกี่ยวโดยตรง เพราะมันสะท้อนปัญหาที่สินค้าของเราแก้ได้\n\nQ2: ทำไมต้องตัดสินใจตอนนี้?\nA2: เพราะข้อเสนอพิเศษมีจำนวนจำกัด และกระแสมาแล้วก็ไป\n\nQ3: เริ่มยังไงดี?\nA3: ทักแชทมาเลย ทีมงานช่วยวางแผนให้ฟรี ไม่มีค่าใช้จ่าย!",
  "storytelling|คลิปสั้น":
    "HOOK: วันนั้น...ทุกอย่างเปลี่ยนไปในพริบตา\n1. จุดเริ่ม: ตัวละครหลักเจอกับอะไร\n2. จุดพลิก: เหตุการณ์ที่ทำให้เรื่องพลิกผัน\n3. บทเรียน: สิ่งที่ตัวละครได้เรียนรู้\nCTA: เรื่องของคุณล่ะเป็นยังไง? คอมเมนต์มาเล่าให้ฟังหน่อย!",
  "storytelling|โพสต์ SEO":
    "# เรื่องเล่าจากกระแส: เบื้องหลังข่าวที่ไม่มีใครเล่า\n\nทุกข่าวมีเรื่องราวของคนซ่อนอยู่ มาฟังมุมที่ไม่มีใครเล่ากัน\n\n- ตัวละคร: ใครคือคนในข่าวนี้\n- จุดพลิกผัน: เหตุการณ์ที่เปลี่ยนทุกอย่าง\n- บทเรียน: สิ่งที่เราทุกคนเอาไปใช้ได้\n\nสรุป: เรื่องราวดีๆ สมควรถูกเล่าต่อ — แชร์โพสต์นี้ให้เพื่อนที่ต้องอ่าน!",
  "storytelling|FAQ 3 ข้อ":
    "คำถามจากคนอ่านที่อินกับเรื่องนี้\n\nQ1: เรื่องนี้เริ่มขึ้นได้ยังไง?\nA1: ย้อนกลับไปที่จุดเริ่มต้นของเหตุการณ์ทั้งหมด\n\nQ2: ตัวละครในเรื่องรู้สึกอย่างไร?\nA2: มุมมองความรู้สึกที่ข่าวทั่วไปไม่ได้เล่า\n\nQ3: เรื่องนี้จะจบลงอย่างไร?\nA3: บทสรุปและสิ่งที่เราทุกคนเรียนรู้ไปด้วยกัน",
};

/** Type-checked view of the fixture drafts (one per style × format). */
export function mockDraftFor(style: string, format: string): AiDraft {
  const key = `${style}|${format}`;
  return { draft: MOCK_AI_DRAFTS[key] ?? MOCK_AI_DRAFTS["casual|คลิปสั้น"]! };
}

/* ------------------------------------------------------------------ */
/* AI plan fixture (Phase 3) — hand-maintained. NOT part of the       */
/* generated MOCK_* data blocks above; leave this section alone when  */
/* re-running scripts/generate_fixtures.mjs. Mockup-only, no network. */
/* Covers all three steps: F1 interview + strategy, F2 pillars,       */
/* F3 weekly calendar. Deterministic Thai copy.                       */
/* ------------------------------------------------------------------ */

/** Fixed business interview shown in the mockup plan flow. */
export const MOCK_AI_PLAN_INPUT: PlanInput = {
  product: "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง",
  audience: "คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า",
  goal: "เพิ่มลูกค้าประจำและยอดขายช่วงเช้า",
};

/** Fixed strategy draft (F1) shown in mockup instead of calling the LLM. */
export const MOCK_AI_PLAN_STRATEGY: PlanStrategy = {
  summary:
    "สื่อสารร้านกาแฟสเปเชียลตี้ให้คนทำงานวัย 25-35 ปีเข้าใจใน 1 ประโยค — กาแฟดีที่ไม่ต้องรอคิวนาน แล้วตอกย้ำด้วยรีวิวจริงทุกสัปดาห์เพื่อเพิ่มลูกค้าประจำและยอดขายช่วงเช้า",
  angles: [
    "เล่าประโยชน์ของกาแฟสเปเชียลตี้ให้ชัดใน 1 ประโยค สำหรับคนรีบตอนเช้า",
    "ใช้รีวิว/ตัวอย่างจริงสร้างความเชื่อใจก่อนชวนแวะมาลอง",
    "ทุกชิ้นปิดด้วยทางไปสู่เป้าหมาย “เพิ่มลูกค้าประจำและยอดขายช่วงเช้า”",
  ],
};

/** Fixed pillars (F2) shown in mockup instead of calling the LLM. */
export const MOCK_AI_PLAN_PILLARS: PlanPillar[] = [
  {
    name: "รู้จักร้านของเรา",
    idea: "คลิปสั้นแนะนำร้านใน 60 วินาที: เมล็ดจากไหน ชงยังไง ทำไมเช้าๆ ต้องแวะ",
    imagePrompt: "ภาพหน้าร้านตอนเช้า แสงอบอุ่น มีข้อความชื่อร้านตัวใหญ่",
  },
  {
    name: "รีวิวและความเชื่อใจ",
    idea: "โพสต์ SEO รวมรีวิวลูกค้าประจำ: สั่งเมนูไหนบ่อยสุด เร็วยังไง",
    imagePrompt: "ภาพ quote รีวิวลูกค้า 3 ใบเรียงกัน โทนอบอุ่น",
  },
  {
    name: "เกร็ดกาแฟยามเช้า",
    idea: "FAQ 3 ข้อที่คนทำงานถามบ่อย: เอสเพรสโซต่างจากอเมริกาโน่อย่างไร",
    imagePrompt: "ภาพอินโฟกราฟิกคำถาม 3 ข้อ ลายเส้นเรียบง่าย",
  },
  {
    name: "เบื้องหลังและโปรเช้า",
    idea: "คลิปสั้นเบื้องหลังบาริสต้าช่วงเร่งด่วน ปิดด้วยโปรเครื่องดื่มเช้า",
    imagePrompt: "ภาพบาริสต้าขณะชงกาแฟ พร้อมป้ายข้อความโปรโมชัน",
  },
];

/** Fixed weekly calendar (F3) shown in mockup instead of calling the LLM. */
export const MOCK_AI_PLAN_CALENDAR: PlanDay[] = [
  { day: "จันทร์", pillar: "รู้จักร้านของเรา", format: "คลิปสั้น", topic: "60 วินาทีในร้าน: เช้านี้มีอะไรบ้าง" },
  {
    day: "อังคาร",
    pillar: "เกร็ดกาแฟยามเช้า",
    format: "โพสต์ SEO",
    topic: "เอสเพรสโซ vs อเมริกาโน่ เลือกแบบไหนดี",
  },
  {
    day: "พุธ",
    pillar: "รีวิวและความเชื่อใจ",
    format: "FAQ 3 ข้อ",
    topic: "ลูกค้าถามบ่อย: คิวยาวไหม รอเท่าไร",
  },
  {
    day: "พฤหัสบดี",
    pillar: "เบื้องหลังและโปรเช้า",
    format: "คลิปสั้น",
    topic: "เบื้องหลังบาริสต้าช่วง 7 โมงเช้า",
  },
  { day: "ศุกร์", pillar: "รีวิวและความเชื่อใจ", format: "โพสต์ SEO", topic: "3 เมนูขายดีที่ลูกค้าประจำสั่งซ้ำ" },
  { day: "เสาร์", pillar: "รู้จักร้านของเรา", format: "FAQ 3 ข้อ", topic: "มาร้านครั้งแรกควรรู้อะไรบ้าง" },
  { day: "อาทิตย์", pillar: "เกร็ดกาแฟยามเช้า", format: "คลิปสั้น", topic: "ชงกาแฟดื่มเองที่บ้านฉบับง่าย" },
];

/** Whole plan fixture (F1 + F2 + F3) for the mockup plan flow. */
export const MOCK_AI_PLAN: {
  input: PlanInput;
  strategy: PlanStrategy;
  pillars: PlanPillar[];
  calendar: PlanDay[];
} = {
  input: MOCK_AI_PLAN_INPUT,
  strategy: MOCK_AI_PLAN_STRATEGY,
  pillars: MOCK_AI_PLAN_PILLARS,
  calendar: MOCK_AI_PLAN_CALENDAR,
};

/* ------------------------------------------------------------------ */
/* Business profile + quota + SWOT fixtures — hand-maintained. NOT part */
/* of the generated MOCK_* data blocks above. Mockup-only, no network.  */
/* ------------------------------------------------------------------ */

/** Fixed business profile shown in mockup Settings (mirrors the plan brief). */
export const MOCK_BUSINESS_PROFILE: BusinessProfile = {
  business_name: "ร้านกาแฟสเปเชียลตี้",
  products: "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง",
  audience: "คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า",
  market: "กรุงเทพฯ และปริมณฑล",
  goals: "เพิ่มลูกค้าประจำและยอดขายช่วงเช้า",
  competitors: "ร้านกาแฟเจ้าดังในย่าน",
  tone: "casual",
};

/** Fixed quota shown in mockup (100 MB cap for the demo workspace). */
export const MOCK_QUOTA: { maxBytes: number | null } = { maxBytes: 100 * 1024 * 1024 };

/** Fixed market brief shown in the mockup Overview: real panel, fixture evidence. */
export const MOCK_MARKET_BRIEF_RESULT: MarketBriefResult = {
  version: 2,
  status: "found",
  name: "Bay Hotel Supplies",
  scopeKey: "mock-market-scope",
  checkedAt: "2026-11-29T09:00:00Z",
  plan: {
    questions: [
      {
        id: "mock-question-discovery",
        kind: "discovery",
        query: "refill packaging hotels",
        sources: ["web"],
        decision: "same-customers",
        missingFact: "recent-offer",
      },
      {
        id: "mock-question-competitor",
        kind: "competitor",
        query: "bay hotel supplies",
        sources: ["web"],
        decision: "competitor-change",
        missingFact: "competitor-change",
      },
    ],
    gaps: [],
  },
  questions: [
    {
      questionId: "mock-question-discovery",
      status: "found",
      calls: 1,
      evidenceIds: ["https://hotel.example/notice"],
    },
    {
      questionId: "mock-question-competitor",
      status: "found",
      calls: 1,
      evidenceIds: ["https://hotel.example/notice"],
    },
  ],
  attempts: [
    {
      questionId: "mock-question-discovery",
      source: "web",
      query: "refill packaging hotels",
      outcome: "found",
      at: "2026-11-29T09:00:00Z",
    },
  ],
  findings: [
    {
      id: "mock-finding-bay-hotel",
      questionId: "mock-question-discovery",
      kind: "discovery",
      title: "Bay Hotel accepts refill bottle samples until 15 December",
      body: "Submit a 500 ml refill bottle sample by 15 December. Order volume has yet to be determined.",
      why: "same-customers",
      url: "https://hotel.example/notice",
      source: "web",
      author: "Bay Hotel",
      published: "2026-11-28",
      observedAt: "2026-11-29T09:00:00Z",
      matches: ["refill", "packaging", "hotels"],
      goalMatch: true,
      limitation: "",
    },
  ],
  gaps: [],
  comparison: {
    baseline: false,
    changes: [{ kind: "new", findingId: "mock-finding-bay-hotel" }],
  },
};

/** Fixed SWOT shown in mockup instead of calling the LLM. */
export const MOCK_AI_SWOT: AiSwot = {
  strengths: [
    "เมล็ดกาแฟสเปเชียลตี้คุณภาพดี มีเรื่องเล่าชัดเจน",
    "ทำเลใจกลางเมือง ใกล้กลุ่มคนทำงานตอนเช้า",
    "มีลูกค้าประจำที่รีวิวให้จริง",
  ],
  weaknesses: [
    "ช่วงเร่งด่วนคิวยาว ลูกค้าใหม่อาจหนี",
    "เมนูเยอะ ลูกค้าใหม่เลือกไม่ถูก",
    "ยังไม่มีระบบสะสมแต้มลูกค้าประจำ",
  ],
  opportunities: [
    "กระแสรีวิวร้านกาแฟยามเช้ากำลังมาแรงในโซเชียล",
    "ออฟฟิศรอบข้างเริ่มสั่งเดลิเวอรีเป็นกลุ่ม",
    "คอนเทนต์เบื้องหลังบาริสต้ายังมีน้อย คู่แข่งทำไม่เยอะ",
  ],
  threats: [
    "ร้านเจ้าใหญ่เปิดสาขาใหม่ห่างออกไป 200 เมตร",
    "ราคาวัตถุดิบมีแนวโน้มขึ้น อาจกระทบกำไร",
    "รีวิวเชิงลบเรื่องคิวช้าอาจลามถ้าไม่แก้",
  ],
};

/** Saved analysis records for offline workspace context and download fixtures. */
export const MOCK_ANALYSES = [
  {
    id: "mock-a",
    current_revision: 1,
    origin: "manual",
    updated_at: "2026-11-21T00:00:00Z",
  },
];

export const MOCK_ANALYSIS_REVISION: {
  id: string;
  workspace_id: string;
  current_revision: number;
  origin: string;
  revision: number;
  document: AnalysisDocument;
} = {
  id: "mock-a",
  workspace_id: "mock-ws",
  current_revision: 1,
  origin: "manual",
  revision: 1,
  document: {
    question: "Which lunch offers should we match or differentiate from?",
    context: {
      businessName: "Sakura House",
      topic: "Weekday lunch offers",
      market: "Bangkok",
      audience: "Office workers ordering lunch individually or in small groups",
      goals: "Choose a competitive weekday lunch offer with clear terms",
      competitors: "Siam Kitchen, Bangkok Bites, Noodle Works",
      tone: "Evidence-led",
    },
    snapshots: [
      {
        id: "s1",
        channel: "facebook",
        url: "https://ads.example/weekday-set",
        excerpt:
          "Weekday lunch set 199 baht. Includes rice, main dish, and drink. Valid Monday-Friday 11:00-14:00.",
        publishedAt: "2026-11-18T00:00:00Z",
        observedAt: null,
        metrics: [{ name: "likes", value: 12, unit: "likes" }],
      },
      {
        id: "s2",
        channel: "tiktok",
        url: "https://ads.example/lunch-clip",
        excerpt: "ชุดอาหารกลางวัน 249 บาท รวมข้าว เมนูหลัก และเครื่องดื่ม จันทร์-ศุกร์ 11.00-14.00",
        publishedAt: null,
        observedAt: "2026-11-20T00:00:00Z",
        metrics: [{ name: "views", value: 1840, unit: "views" }],
      },
      {
        id: "s3",
        channel: "google_news",
        url: "https://news.example/siam-kitchen-lunch-promo",
        excerpt:
          "Siam Kitchen says its 179 baht lunch set is available Monday-Friday before 13:00, excluding public holidays.",
        publishedAt: "2026-11-19T00:00:00Z",
        observedAt: "2026-11-21T00:00:00Z",
        metrics: [],
      },
      {
        id: "s4",
        channel: "website",
        url: "https://bangkokbites.example/lunch",
        excerpt:
          "Bangkok Bites lists a 219 baht buffet-style lunch set. Terms say no combining with other promotions.",
        publishedAt: null,
        observedAt: "2026-11-21T00:00:00Z",
        metrics: [],
      },
      {
        id: "s5",
        channel: "facebook",
        url: "https://ads.example/noodle-works-group",
        excerpt:
          "Noodle Works offers 159 baht per person for groups of four or more. Separate menu required.",
        publishedAt: "2026-11-17T00:00:00Z",
        observedAt: "2026-11-21T00:00:00Z",
        metrics: [{ name: "likes", value: 27, unit: "likes" }],
      },
    ],
    rows: [
      {
        id: "r1",
        snapshotId: "s1",
        message: "Weekday lunch set",
        offer: "199 baht including rice, main dish, drink",
        terms: ["Monday-Friday", "11:00-14:00"],
        note: "Compare with our own set",
        includeInCsv: true,
      },
      {
        id: "r2",
        snapshotId: "s2",
        message: "ชุดอาหารกลางวัน",
        offer: "249 บาท",
        terms: ["จันทร์-ศุกร์", "11.00-14.00"],
        note: "Private note",
        includeInCsv: false,
      },
      {
        id: "r3",
        snapshotId: "s3",
        message: "Siam Kitchen weekday promo",
        offer: "179 baht",
        terms: ["Monday-Friday", "before 13:00", "public holidays excluded"],
        note: "Lower headline price; check inclusions before comparing",
        includeInCsv: true,
      },
      {
        id: "r4",
        snapshotId: "s4",
        message: "Bangkok Bites lunch set",
        offer: "219 baht",
        terms: ["no combining with other promotions"],
        note: "Higher price but buffet-style positioning",
        includeInCsv: true,
      },
      {
        id: "r5",
        snapshotId: "s5",
        message: "Noodle Works group lunch",
        offer: "159 baht per person",
        terms: ["groups of four or more", "separate menu"],
        note: "Not directly comparable for solo office lunch",
        includeInCsv: true,
      },
    ],
    findings: [
      { id: "f1", text: "Two nearby lunch sets in the selected sample", snapshotIds: ["s1", "s2"] },
      {
        id: "f2",
        text: "Siam Kitchen advertises a lower weekday price with a stricter 13:00 cutoff",
        snapshotIds: ["s3"],
      },
      {
        id: "f3",
        text: "Bangkok Bites uses a higher price with buffet-style positioning and no promotion stacking",
        snapshotIds: ["s4"],
      },
      {
        id: "f4",
        text: "Noodle Works has a lower group-lunch price but requires four people and a separate menu",
        snapshotIds: ["s5"],
      },
    ],
    keywords: [
      {
        id: "k1",
        text: "office lunch set",
        observed: false,
        rationale: "Both ads mention a weekday lunch window",
        findingId: "f1",
      },
      {
        id: "k2",
        text: "Monday-Friday before 13:00",
        observed: true,
        rationale: "",
        findingId: "f2",
      },
      {
        id: "k3",
        text: "groups of four or more",
        observed: true,
        rationale: "",
        findingId: "f4",
      },
    ],
    gaps: [
      "No confirmed solo-lunch price for Noodle Works",
      "No evidence yet that lower headline prices include the same menu items",
      "No current data on actual sales, queue length, or customer satisfaction",
    ],
    actions: [
      {
        id: "action-f2",
        objective: "Which lunch offers should we match or differentiate from?",
        findingIds: ["f2"],
        evidence: [
          "Google News: Siam Kitchen says its 179 baht lunch set is available Monday-Friday before 13:00, excluding public holidays. — https://news.example/siam-kitchen-lunch-promo (published 2026-11-19)",
          "Facebook: Weekday lunch set 199 baht. Includes rice, main dish, and drink. Valid Monday-Friday 11:00-14:00. — https://ads.example/weekday-set (published 2026-11-18)",
        ],
        uncertainty:
          "No confirmed solo-lunch price for Noodle Works; no evidence yet that lower headline prices include the same menu items; no current data on actual sales or queue length.",
        downside:
          "Matching the 179 baht headline before verifying inclusions or food cost could compress weekday lunch margin.",
        steps: [
          "Verify exact dish portions and drink inclusions on Siam Kitchen's 179 baht set.",
          "Test a weekday 11:00–13:00 express set with Sakura House's office-worker audience instead of discounting all day.",
          "Compare weekday lunch orders and contribution margin against Sakura House's prior 2-week baseline.",
        ],
        successMeasure:
          "Measure weekday lunch orders and contribution margin over a 14-day trial against Sakura House's baseline; expected lift is unknown until measured.",
      },
    ],
    provenance: {
      mode: "owner",
      provider: "fixture",
      model: "sensenova-6.8-flash",
      promptVersion: PROMPT_VERSION,
      generatedAt: "2026-11-20T09:00:00Z",
    },
  },
};

/** Fixed showcase data for the self-hosted price monitor preview (mockup only). */
export const MOCK_PRICE_MONITOR: MonitorPreviewFixture = {
  ownerQuestion: {
    th: "ข้อเสนอมื้อกลางวันร้านใกล้เคียงไหนเปลี่ยนราคาตั้งแต่เช็กล่าสุด?",
    en: "Which nearby lunch offer changed price since I last checked?",
  },
  workerLabel: {
    th: "ตัวติดตามบนเครื่องเจ้าของ (Windows PC)",
    en: "Owner PC monitor (Windows)",
  },
  monitorLastContact: {
    offline: "2026-11-27T13:05:00Z",
    online: "2026-11-27T16:15:00Z",
  },
  savedSearches: [
    {
      id: "nearby-lunch",
      title: {
        th: "ชุดอาหารกลางวันใกล้ร้าน (3 เมนู)",
        en: "Nearby weekday lunch sets (3 menus)",
      },
      query: {
        th: "ชุดอาหารกลางวัน วันธรรมดา ราคา",
        en: "nearby weekday lunch set price",
      },
      savedAt: "2026-11-24T04:00:00Z",
      menuIds: ["siam-bento", "aree-noodle", "curry-corner"],
    },
    {
      id: "lunch-under-100",
      title: {
        th: "ชุดมื้อกลางวันไม่เกิน 100 บาท (1 เมนู)",
        en: "Weekday lunch sets under THB 100 (1 menu)",
      },
      query: {
        th: "ชุดอาหารกลางวัน ไม่เกิน 100 บาท",
        en: "weekday lunch set under THB 100",
      },
      savedAt: "2026-11-26T04:30:00Z",
      menuIds: ["siam-bento"],
    },
  ],
  menus: [
    {
      id: "siam-bento",
      savedSearchId: "nearby-lunch",
      shopName: { th: "ข้าวกล่องสยาม", en: "Siam Bento Box" },
      menuName: {
        th: "เซตข้าวหมูกระเทียมมื้อกลางวัน",
        en: "Weekday Garlic Pork Lunch Set",
      },
      portion: { th: "1 กล่อง + ชาเย็น", en: "1 rice box + iced tea" },
      sourceUrl: "https://siambento.example/lunch-set",
      initialWatchStatus: "watching",
      lastSuccessfulReadingAt: "2026-11-27T11:30:00Z",
      observations: [
        {
          checkId: "chk-sb-01",
          evidenceId: "snap-sb-20261124",
          observedAt: "2026-11-24T11:30:00Z",
          outcome: "observed",
          amount: 99,
          currency: "THB",
          portion: { th: "1 กล่อง + ชาเย็น", en: "1 rice box + iced tea" },
          sourceUrl: "https://siambento.example/lunch-set",
          quote: {
            th: "เซตข้าวหมูกระเทียมมื้อกลางวัน (1 กล่อง + ชาเย็น) ราคา THB 99 เฉพาะวันจันทร์–ศุกร์ 11:00–14:00 น. (เก็บหลักฐาน 24 พ.ย. 2026)",
            en: "Weekday Garlic Pork Lunch Set (1 rice box + iced tea) — THB 99, Monday–Friday 11:00–14:00 (captured 24 Nov 2026).",
          },
        },
        {
          checkId: "chk-sb-02",
          evidenceId: "snap-sb-20261127",
          observedAt: "2026-11-27T11:30:00Z",
          outcome: "observed",
          amount: 89,
          currency: "THB",
          portion: { th: "1 กล่อง + ชาเย็น", en: "1 rice box + iced tea" },
          sourceUrl: "https://siambento.example/lunch-set",
          quote: {
            th: "อัปเดตโปรเดือนพฤศจิกายน: เซตข้าวหมูกระเทียมมื้อกลางวัน (1 กล่อง + ชาเย็น) ลดจาก THB 99 เหลือ THB 89 วันจันทร์–ศุกร์ 11:00–14:00 น.",
            en: "November lunch update: Weekday Garlic Pork Lunch Set (1 rice box + iced tea) is now THB 89 (down from THB 99), Monday–Friday 11:00–14:00.",
          },
        },
      ],
    },
    {
      id: "aree-noodle",
      savedSearchId: "nearby-lunch",
      shopName: { th: "อารีย์ก๋วยเตี๋ยวบาร์", en: "Aree Noodle Bar" },
      menuName: { th: "เซตต้มยำมื้อกลางวัน", en: "Tom Yum Lunch Combo" },
      portion: { th: "ก๋วยเตี๋ยว 1 ชาม + เกี๊ยว", en: "1 noodle bowl + dumplings" },
      sourceUrl: "https://areenoodle.example/menu/lunch",
      initialWatchStatus: "watching",
      lastSuccessfulReadingAt: "2026-11-27T05:00:00Z",
      observations: [
        {
          checkId: "chk-an-01",
          evidenceId: "snap-an-20261125",
          observedAt: "2026-11-25T05:00:00Z",
          outcome: "observed",
          amount: 119,
          currency: "THB",
          portion: { th: "ก๋วยเตี๋ยว 1 ชาม + เกี๊ยว", en: "1 noodle bowl + dumplings" },
          sourceUrl: "https://areenoodle.example/menu/lunch",
          quote: {
            th: "เซตต้มยำมื้อกลางวัน (ก๋วยเตี๋ยว 1 ชาม + เกี๊ยว) ราคา THB 119 วันจันทร์–ศุกร์",
            en: "Tom Yum Lunch Combo (1 noodle bowl + dumplings) — THB 119, Monday–Friday.",
          },
        },
        {
          checkId: "chk-an-02",
          evidenceId: "snap-an-20261127",
          observedAt: "2026-11-27T05:00:00Z",
          outcome: "observed",
          amount: 119,
          currency: "THB",
          portion: { th: "ก๋วยเตี๋ยว 1 ชาม + เกี๊ยว", en: "1 noodle bowl + dumplings" },
          sourceUrl: "https://areenoodle.example/menu/lunch",
          quote: {
            th: "เซตต้มยำมื้อกลางวัน (ก๋วยเตี๋ยว 1 ชาม + เกี๊ยว) ยังคงราคา THB 119",
            en: "Tom Yum Lunch Combo (1 noodle bowl + dumplings) remains THB 119.",
          },
          note: {
            th: "หน้าเว็บแก้ข้อความเวลาปิดร้านในส่วนท้ายหน้า ไม่ใช่ราคา — ไม่แจ้งเตือนเปลี่ยนราคา",
            en: "Page footer closing hours changed while menu price stayed THB 119 — zero price alerts raised.",
          },
        },
      ],
    },
    {
      id: "curry-corner",
      savedSearchId: "nearby-lunch",
      shopName: { th: "แกงกะหรี่สุขุมวิท", en: "Sukhumvit Curry Corner" },
      menuName: { th: "เซตแกงกะหรี่จานด่วน", en: "Express Curry Lunch Set" },
      portion: { th: "ข้าวแกงกะหรี่ + ซุปมิโสะ", en: "Curry rice + miso soup" },
      sourceUrl: "https://currycorner.example/weekday-deals",
      initialWatchStatus: "watching",
      lastSuccessfulReadingAt: "2026-11-26T05:15:00Z",
      observations: [
        {
          checkId: "chk-cc-01",
          evidenceId: "snap-cc-20261126",
          observedAt: "2026-11-26T05:15:00Z",
          outcome: "observed",
          amount: 129,
          currency: "THB",
          portion: { th: "ข้าวแกงกะหรี่ + ซุปมิโสะ", en: "Curry rice + miso soup" },
          sourceUrl: "https://currycorner.example/weekday-deals",
          quote: {
            th: "เซตแกงกะหรี่จานด่วน (ข้าวแกงกะหรี่ + ซุปมิโสะ) ราคา THB 129 เฉพาะมื้อกลางวัน",
            en: "Express Curry Lunch Set (Curry rice + miso soup) — THB 129 weekday lunch special.",
          },
        },
        {
          checkId: "chk-cc-02",
          evidenceId: "snap-cc-20261127-err",
          observedAt: "2026-11-27T05:15:00Z",
          outcome: "read_failed",
          amount: null,
          currency: "THB",
          portion: { th: "ข้าวแกงกะหรี่ + ซุปมิโสะ", en: "Curry rice + miso soup" },
          sourceUrl: "https://currycorner.example/weekday-deals",
          quote: {
            th: "หน้าโปรโมชันแสดงป้าย 'สอบถามราคาหน้าร้าน' และไม่พบตัวเลขราคาในแท็บที่เลือก",
            en: "Promotions tab showed 'Ask in store' with no numeric THB price in the watched section.",
          },
          note: {
            th: "อ่านราคาไม่สำเร็จในรอบนี้ จึงคงเวลาการอ่านที่สำเร็จล่าสุดไว้ที่ 26 พ.ย. 2026",
            en: "Read failed on this check, so last successful reading remains at 26 Nov 2026.",
          },
        },
      ],
    },
  ],
  queuedCheck: {
    jobLabel: "#M-204",
    menuId: "siam-bento",
    queuedAt: "2026-11-27T15:40:00Z",
    requestedBy: { th: "เจ้าของพื้นที่ทำงาน", en: "Workspace owner" },
  },
};

/* ------------------------------------------------------------------ */
/* Overview known-URL pilot walkthrough fixture (mockup only).        */
/* Distinct from MOCK_PRICE_MONITOR (THB 99 -> THB 89 stays intact).  */
/* ------------------------------------------------------------------ */

export const MOCK_COMPETITOR_PILOT_SCENARIOS = [
  ["start", "เริ่มจากบันทึกรายการ", "Start by saving an offer"],
  ["baseline", "ราคาเริ่มต้น", "Initial price"],
  ["changed", "ราคาเปลี่ยน", "Price changed"],
  ["unchanged", "ราคาคงเดิม", "Price unchanged"],
  ["read_failed", "อ่านหน้าไม่ได้", "Page unreadable"],
  ["unsupported", "หน้าไม่รองรับ", "Unsupported page"],
  ["running", "กำลังตรวจอยู่", "Check already running"],
  ["viewer", "สิทธิ์ดูอย่างเดียว", "Viewer access"],
] as const;

export type OverviewWalkthroughFixture = {
  sampleLink: string;
  sampleDescription: BilingualText;
  unsureAnswer: BilingualText;
  marketPosition: BilingualText;
  inScopeSources: ("web" | "gnews" | "youtube")[];
  excludedScopeNote: BilingualText;
  weakEvidence: { title: BilingualText; reason: BilingualText };
  competitor: {
    id: string;
    name: BilingualText;
    menuUrl: string;
    offerName: BilingualText;
    portion: BilingualText;
    reason: BilingualText;
    discoveryTitle: BilingualText;
    discoveryExcerpt: BilingualText;
    discoveryObservedAt: string;
    discoveryEvidenceId: string;
    coverageUrl: string;
    coverageExcerpt: BilingualText;
  };
  suggestedNextAction: BilingualText;
  observations: {
    baseline: MonitorObservation;
    changed: MonitorObservation;
    unchanged: MonitorObservation;
    failed: MonitorObservation;
  };
};

/** Fixed offline walkthrough fixture for Overview: unsure owner -> known URL THB 99 -> THB 119. */
export const MOCK_OVERVIEW_WALKTHROUGH: OverviewWalkthroughFixture = {
  sampleLink: "https://sakurahouse.example/lunch",
  sampleDescription: {
    th: "ข้าวกล่องและเซตอาหารกลางวันวันธรรมดาสำหรับพนักงานออฟฟิศย่านสีลม–สาทร",
    en: "Weekday bento boxes and lunch sets for office workers in Silom–Sathorn",
  },
  unsureAnswer: {
    th: "ยังไม่แน่ใจ — ช่วยระบุตำแหน่งตลาดและแนะนำคู่แข่งที่เกี่ยวข้อง",
    en: "I'm unsure — suggest a scoped market position and relevant competitor",
  },
  marketPosition: {
    th: "ตำแหน่งตลาดที่จัดขอบเขต: เซตอาหารกลางวันวันธรรมดาสำหรับพนักงานออฟฟิศย่านสีลม–สาทร ช่วงราคาเปรียบเทียบหลัก THB 99–149 (ค้นหาจากเว็บสาธารณะและ Google News เท่านั้น)",
    en: "Scoped market position: Weekday office lunch sets in Silom–Sathorn centered in the THB 99–149 band (checked from public web search and Google News only).",
  },
  inScopeSources: ["web", "gnews"],
  excludedScopeNote: {
    th: "ขอบเขตอัตโนมัติรวมเฉพาะเว็บสาธารณะ Google News และ YouTube สาธารณะ — ไม่ตรวจโพสต์เพจ Facebook และวิดีโอ TikTok",
    en: "Automatic scope covers public web search, Google News, and public YouTube only — Facebook Page posts and TikTok videos are excluded and not checked.",
  },
  weakEvidence: {
    title: { th: "คู่มือร้านอาหารกลางวันในสีลม", en: "Silom lunch restaurant guide" },
    reason: {
      th: "พบอาหารกลางวันในพื้นที่ แต่หลักฐานยังไม่บอกว่าร้านไหนขายให้พนักงานออฟฟิศกลุ่มเดียวกัน",
      en: "The guide covers lunch in the area, but it does not show which restaurant serves the same office customers.",
    },
  },
  competitor: {
    id: "silom-bento",
    name: { th: "ครัวเบนโตะสีลม (Silom Bento Kitchen)", en: "Silom Bento Kitchen" },
    menuUrl: "https://silombento.example/lunch-menu",
    offerName: {
      th: "เซตข้าวไก่เทอริยากิมื้อกลางวัน",
      en: "Weekday Teriyaki Chicken Lunch Set",
    },
    portion: { th: "1 กล่อง + ชาเขียว", en: "1 rice box + green tea" },
    reason: {
      th: "เหตุผลที่เกี่ยวข้อง: เสิร์ฟเซตอาหารกลางวันวันธรรมดาให้พนักงานออฟฟิศย่านสีลม–สาทรกลุ่มเดียวกัน และมีราคาชุดมาตรฐานทับซ้อนกัน",
      en: "Why relevant: Serves the same Silom–Sathorn weekday office lunch audience with an overlapping standard lunch-set price band.",
    },
    discoveryTitle: {
      th: "พบหน้าเมนูมื้อกลางวันของ Silom Bento Kitchen ในผลค้นหาสาธารณะ",
      en: "Public weekday menu page found for Silom Bento Kitchen",
    },
    discoveryExcerpt: {
      th: "เซตอาหารกลางวันสำหรับพนักงานออฟฟิศ ข้าวไก่เทอริยากิและชาเขียว 99 บาท วันจันทร์–ศุกร์ 11:00–14:00 น.",
      en: "Lunch sets for office workers. Teriyaki chicken and green tea, THB 99, Mon–Fri 11:00–14:00.",
    },
    discoveryObservedAt: "2026-11-24T04:30:00Z",
    discoveryEvidenceId: "disc-sbk-20261124",
    coverageUrl: "https://silombento.example/lunch-delivery",
    coverageExcerpt: {
      th: "ให้บริการส่งเซตอาหารกลางวันสำหรับพนักงานออฟฟิศในย่านสีลมและสาทรในวันทำการ",
      en: "We deliver weekday lunch sets to office workers in Silom and Sathorn.",
    },
  },
  suggestedNextAction: {
    th: "ข้อเสนอแนะ: ลองตรวจว่าชุด THB 119 ของคู่แข่งเพิ่มปริมาณหรือเปลี่ยนเครื่องดื่มหรือไม่ แล้วพิจารณาคงราคาชุดหลักของร้านไว้ที่ THB 99 ช่วง 11:00–13:00 น. เพื่อรักษาฐานลูกค้าที่เทียบราคา",
    en: "Suggested next step: Check whether their THB 119 set added items or upgraded the drink, and consider holding your standard weekday set at THB 99 during 11:00–13:00 to appeal to price-sensitive office buyers.",
  },
  observations: {
    baseline: {
      checkId: "chk-sbk-01",
      evidenceId: "snap-sbk-20261124",
      observedAt: "2026-11-24T04:30:00Z",
      outcome: "observed",
      amount: 99,
      currency: "THB",
      portion: { th: "1 กล่อง + ชาเขียว", en: "1 rice box + green tea" },
      sourceUrl: "https://silombento.example/lunch-menu",
      quote: {
        th: "เซตข้าวไก่เทอริยากิมื้อกลางวัน (1 กล่อง + ชาเขียว) ราคา THB 99 เฉพาะวันจันทร์–ศุกร์ 11:00–14:00 น.",
        en: "Weekday Teriyaki Chicken Lunch Set (1 rice box + green tea) — THB 99, Monday–Friday 11:00–14:00.",
      },
      note: {
        th: "บันทึกค่าฐานเริ่มต้น THB 99 สำเร็จเมื่อยืนยัน URL เมนูของคู่แข่ง",
        en: "Initial THB 99 baseline established when saving the confirmed competitor menu URL.",
      },
    },
    changed: {
      checkId: "chk-sbk-02",
      evidenceId: "snap-sbk-20261127",
      observedAt: "2026-11-27T04:45:00Z",
      outcome: "observed",
      amount: 119,
      currency: "THB",
      portion: { th: "1 กล่อง + ชาเขียว", en: "1 rice box + green tea" },
      sourceUrl: "https://silombento.example/lunch-menu",
      quote: {
        th: "อัปเดตเมนูมื้อกลางวัน: เซตข้าวไก่เทอริยากิมื้อกลางวัน (1 กล่อง + ชาเขียว) ปรับราคาจาก THB 99 เป็น THB 119 มีผลจันทร์–ศุกร์ 11:00–14:00 น.",
        en: "Updated lunch menu: Weekday Teriyaki Chicken Lunch Set (1 rice box + green tea) is now THB 119 (up from THB 99), Mon–Fri 11:00–14:00.",
      },
      note: {
        th: "เทียบเมนูเดิมบนหน้าเดียวกัน (THB 99 → THB 119) และข้ามข้อความประกาศวันหยุดที่ส่วนท้ายหน้าเว็บ",
        en: "Compared the same offer on the saved page (THB 99 → THB 119); unrelated footer holiday notice was ignored.",
      },
    },
    unchanged: {
      checkId: "chk-sbk-03",
      evidenceId: "snap-sbk-20261128",
      observedAt: "2026-11-28T04:45:00Z",
      outcome: "observed",
      amount: 119,
      currency: "THB",
      portion: { th: "1 กล่อง + ชาเขียว", en: "1 rice box + green tea" },
      sourceUrl: "https://silombento.example/lunch-menu",
      quote: {
        th: "เซตข้าวไก่เทอริยากิมื้อกลางวัน (1 กล่อง + ชาเขียว) ยังคงราคา THB 119",
        en: "Weekday Teriyaki Chicken Lunch Set (1 rice box + green tea) remains THB 119.",
      },
      note: {
        th: "การตรวจเสร็จสมบูรณ์ — ราคาคงเดิมที่ THB 119 ไม่พบการเปลี่ยนแปลงสำคัญ",
        en: "Complete check — price stayed at THB 119 with no material change; no new finding raised.",
      },
    },
    failed: {
      checkId: "chk-sbk-04",
      evidenceId: "snap-sbk-20261129-err",
      observedAt: "2026-11-29T04:45:00Z",
      outcome: "read_failed",
      amount: null,
      currency: "THB",
      portion: { th: "1 กล่อง + ชาเขียว", en: "1 rice box + green tea" },
      sourceUrl: "https://silombento.example/lunch-menu",
      quote: {
        th: "หน้าเมนูแสดงข้อความ 'กำลังปรับปรุงรายการ — สอบถามราคาหน้าร้าน' และไม่พบตัวเลขราคา THB",
        en: "Menu page displayed 'Menu updating — ask staff in store' with no numeric THB price in the tracked offer.",
      },
      note: {
        th: "เช็กไม่สมบูรณ์ — อ่านราคาใหม่ไม่ได้ จึงคงค่าที่ตรวจสำเร็จล่าสุดไว้ที่ THB 119",
        en: "Incomplete check — could not read a new price, so the last successful THB 119 value stays visible.",
      },
    },
  },
};

/* ------------------------------------------------------------------ */
/* Multi-mode Brain + workspace competitors fixtures (mockup only).    */
/* ------------------------------------------------------------------ */

export const MOCK_COMPETITORS: CompetitorRecord[] = [
  {
    id: "comp-siam-kitchen",
    workspaceId: "mock-ws",
    name: "Siam Kitchen",
    aliases: ["ครัวสยาม", "Siam Kitchen BKK"],
    urls: ["https://news.example/siam-kitchen-lunch-promo"],
    category: "มื้อกลางวันออฟฟิศ",
    notes: "โปรเซต 179 บาท จันทร์–ศุกร์ ก่อน 13:00 น. (ยังไม่ยืนยันปริมาณอาหารรวม)",
    confirmed: true,
    createdAt: "2026-11-18T08:00:00Z",
    updatedAt: "2026-11-21T09:00:00Z",
  },
  {
    id: "comp-bangkok-bites",
    workspaceId: "mock-ws",
    name: "Bangkok Bites",
    aliases: ["บางกอกไบท์"],
    urls: ["https://bangkokbites.example/lunch"],
    category: "บุฟเฟต์มื้อกลางวัน",
    notes: "ราคา 219 บาท ห้ามใช้ร่วมกับโปรอื่น",
    confirmed: true,
    createdAt: "2026-11-19T08:00:00Z",
    updatedAt: "2026-11-21T09:30:00Z",
  },
  {
    id: "comp-noodle-works",
    workspaceId: "mock-ws",
    name: "Noodle Works",
    aliases: [],
    urls: ["https://ads.example/noodle-works-group"],
    category: "กลุ่มลูกค้าออฟฟิศ",
    notes: "นำเข้าจาก Business Profile — รอเจ้าของร้านยืนยัน (โปร 159 บาท/คน เฉพาะกลุ่ม 4 คนขึ้นไป)",
    confirmed: false,
    createdAt: "2026-11-20T08:00:00Z",
    updatedAt: "2026-11-20T08:00:00Z",
  },
];

export const MOCK_BRAIN_PREVIEW = {
  monthlyQuota: {
    used: 4,
    limit: 20,
    remaining: 16,
    period: "2026-11",
    scope: "user_monthly",
  },
} as const;

export const MOCK_BRIEF_SNAPSHOT: BriefSnapshot = {
  id: "mock-brief-2026-12-03",
  briefDate: "2026-12-03",
  origin: "onboarding",
  generatedAt: "2026-12-03T02:00:00.000Z",
  heroHighlight: {
    headline: "คู่แข่งหลักปรับโปรบริการ AI SEO ปลายปี — มีช่องว่างเรื่องราคาสำหรับ SME",
    summary:
      "พบความเคลื่อนไหวจากข่าวและวิดีโอในตลาด 7 วันที่ผ่านมาว่าแบรนด์คู่แข่งเน้นแพ็กเกจรายเดือนระยะยาว ขณะที่ลูกค้ากลุ่มร้านค้าปลีกกำลังค้นหาบริการทดลองระยะสั้นและวัดผลเร็ว",
    signalKind: "opportunity",
    sourceLabel: "Google News Thailand",
    sourceUrl: "https://news.google.com/search?q=AI+SEO+Thailand&hl=th&gl=TH",
    observedAt: "2026-12-03",
    followUpPrompt: "ช่วยวิเคราะห์ช่องว่างแพ็กเกจระยะสั้นเทียบกับคู่แข่งให้หน่อย",
  },
  trendSeries: [
    { label: "27 พ.ย.", marketSignals: 12, competitorSignals: 4 },
    { label: "28 พ.ย.", marketSignals: 15, competitorSignals: 5 },
    { label: "29 พ.ย.", marketSignals: 14, competitorSignals: 7 },
    { label: "30 พ.ย.", marketSignals: 19, competitorSignals: 6 },
    { label: "1 ธ.ค.", marketSignals: 22, competitorSignals: 9 },
    { label: "2 ธ.ค.", marketSignals: 25, competitorSignals: 11 },
    { label: "3 ธ.ค.", marketSignals: 29, competitorSignals: 12 },
  ],
  newsHighlights: [
    {
      id: "news-1",
      title: "AI Search และ GEO ดันความต้องการคอนเทนต์เชิงลึกของ SME ไทยช่วงปลายปี",
      summary: "บทความการตลาดชี้ว่าผู้ประกอบการเริ่มถามหาวิธีติดอันดับในคำตอบ AI ควบคู่ SEO ปกติ",
      category: "market",
      sourceLabel: "Google News",
      url: "https://news.google.com/",
      publishedAt: "2026-12-02",
    },
    {
      id: "news-2",
      title: "เอเจนซีคู่แข่งเปิดตัวเช็กลิสต์เตรียมร้านค้าสำหรับแคมเปญต้นปี",
      summary: "มีคลิปแนะนำและโพสต์เปรียบเทียบแพ็กเกจดูแลเพจ + โฆษณาบน YouTube",
      category: "competitor",
      sourceLabel: "YouTube",
      url: "https://www.youtube.com/",
      publishedAt: "2026-12-01",
    },
    {
      id: "news-3",
      title: "เทรนด์วิดีโอสั้นอธิบายเคสจริงเริ่มชนะโพสต์โปรโมชันล้วน",
      summary: "กลุ่มเจ้าของธุรกิจตอบรับคอนเทนต์สั้นที่ยกตัวเลขจริงหรือหน้างานชัดเจนมากขึ้น",
      category: "market",
      sourceLabel: "Web Search",
      url: "https://www.google.com/",
      publishedAt: "2026-11-30",
    },
  ],
  suggestions: [
    {
      id: "sug-1",
      title: "ควรทำช่วงนี้: ออกข้อเสนอทดลองตรวจเว็บไซต์และคีย์เวิร์ด 14 วัน",
      rationale: "สอดคล้องกับกลุ่มเป้าหมาย SME ที่ยังไม่อยากผูกสัญญารายปีทันที",
      horizon: "now",
      relatedUrls: ["https://news.google.com/"],
    },
    {
      id: "sug-2",
      title: "ควรดูช่วงนี้: เทียบหน้าขายและโฆษณาใหม่ของคู่แข่งบน Meta Ad Library",
      rationale: "เพื่อดูว่าคู่แข่งใช้จุดขายเรื่อง AI SEO หรือโปรลดราคาในแอดล่าสุด",
      horizon: "this_week",
    },
    {
      id: "sug-3",
      title: "จับตาต่อ: คำค้นเกี่ยวกับการติดอันดับบน AI Assistant",
      rationale: "สัญญาณความสนใจในตลาดเพิ่มขึ้นต่อเนื่องตลอด 7 วัน",
      horizon: "watch",
    },
  ],
};

export const MOCK_WORKSPACE_TODOS: WorkspaceTodo[] = [
  {
    id: "mock-todo-1",
    briefId: "mock-brief-2026-12-03",
    title: "เช็กโฆษณาใหม่ของคู่แข่งบน Meta Ad Library และสรุปโปรปลายปี",
    rationale: "ข้อมูลแอดต้องล็อกอินเปิดดูบนเว็บ Meta โดยตรงเพื่อเทียบข้อความขายล่าสุด",
    priority: "high",
    status: "pending",
    sourceKind: "suggestion",
    evidenceUrls: ["https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=TH"],
    feedbackNote: "",
    idempotencyKey: "mock-todo-1",
    createdAt: "2026-12-03T02:05:00.000Z",
    updatedAt: "2026-12-03T02:05:00.000Z",
    completedAt: null,
  },
  {
    id: "mock-todo-2",
    briefId: "mock-brief-2026-12-03",
    title: "ให้ Raily ร่างข้อความหน้าแรกเน้นข้อเสนอทดลอง 14 วันสำหรับ SME",
    rationale: "ช่วยลดแรงต้านการตัดสินใจเทียบกับแพ็กเกจรายปีของคู่แข่ง",
    priority: "medium",
    status: "pending",
    sourceKind: "raily",
    evidenceUrls: [],
    feedbackNote: "",
    idempotencyKey: "mock-todo-2",
    createdAt: "2026-12-03T02:06:00.000Z",
    updatedAt: "2026-12-03T02:06:00.000Z",
    completedAt: null,
  },
  {
    id: "mock-todo-3",
    briefId: "mock-brief-2026-12-03",
    title: "ยืนยันรายชื่อคู่แข่งหลักใน Business Persona กับ Raily",
    rationale: "ทำให้รอบ Monitor พรุ่งนี้จับข่าวคู่แข่งโดยตรงได้แม่นขึ้น",
    priority: "low",
    status: "done",
    sourceKind: "user",
    evidenceUrls: [],
    feedbackNote: "ตั้งค่าเรียบร้อยแล้ว",
    idempotencyKey: "mock-todo-3",
    createdAt: "2026-12-02T09:00:00.000Z",
    updatedAt: "2026-12-03T01:30:00.000Z",
    completedAt: "2026-12-03T01:30:00.000Z",
  },
];

export const MOCK_AUTH_QUICK_LINKS: RailQuickLinkCard[] = [
  buildAuthQuickLink({
    channelKind: "meta_ads",
    query: "AI SEO",
    reasonTh: "ดูแอดที่คู่แข่งกำลังยิงบน Facebook / Instagram (ช่องทางนี้ต้องเปิดดูในเว็บ Meta)",
  })!,
  buildAuthQuickLink({
    channelKind: "tiktok_ads",
    reasonTh: "เช็กเทรนด์วิดีโอโฆษณาที่กำลังขึ้นบน TikTok Creative Center",
  })!,
];

export const MOCK_RAIL_CONVERSATION: PersistedRailMessage[] = [
  {
    id: "mock-msg-1",
    role: "user",
    content: "ช่วงนี้ตลาดและคู่แข่งมีอะไรขยับบ้าง เราควรโฟกัสอะไรดี?",
    createdAt: "2026-12-03T02:10:00.000Z",
  },
  {
    id: "mock-msg-2",
    role: "assistant",
    content:
      "จากข้อมูลข่าว 7 วันล่าสุด ตลาดเริ่มสนใจแพ็กเกจทดลองระยะสั้นสำหรับ SME มากขึ้น ส่วนแอดที่ต้องล็อกอินดูบน Meta/TikTok ผมแนบ Quick Link ไว้ให้กดเช็กต่อด้านล่างครับ",
    payload: { quickLinks: MOCK_AUTH_QUICK_LINKS },
    createdAt: "2026-12-03T02:10:15.000Z",
  },
];
