import type { RailAction, StaticFaqCategory } from "@/lib/rail/contracts";

export const DEFAULT_STATIC_CACHE_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_STATIC_CACHE_MAX = 256;

export type StaticFaqEntry = {
  category: Exclude<StaticFaqCategory, "product_knowledge">;
  th: string;
  en: string;
  actions: RailAction[];
};

export type StaticInquiryHit = {
  cacheKey: string;
  category: StaticFaqCategory;
  text: string;
  actions: RailAction[];
  cached: boolean;
};

/**
 * Bounded LRU + TTL cache for repetitive TrendRail static inquiries (support hours, access &
 * pricing, supported data sources, sharing/export FAQs) to bypass redundant model calls.
 */
export class StaticInquiryCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options?: { ttlMs?: number; maxEntries?: number; now?: () => number }) {
    this.ttlMs = options?.ttlMs ?? DEFAULT_STATIC_CACHE_TTL_MS;
    this.maxEntries = options?.maxEntries ?? DEFAULT_STATIC_CACHE_MAX;
    this.now = options?.now ?? (() => Date.now());
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): T | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (this.now() > entry.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    const expiresAt = this.now() + this.ttlMs;
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, { value, expiresAt });
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}

/**
 * TrendRail static answers strictly follow Answer -> Detail -> Next Step:
 * direct first sentence, 1-2 short mobile bullets, max 1 emoji, binary closing choice.
 */
export const STATIC_FAQ_ENTRIES: Record<
  Exclude<StaticFaqCategory, "product_knowledge">,
  StaticFaqEntry
> = {
  pricing_access: {
    category: "pricing_access",
    th: "ผู้ช่วยแชต Raily และระบบค้นหาเว็บสาธารณะใช้งานได้ฟรี ไม่คิดโควตาข้อความ ส่วนตัวคอนโซล TrendRail เปิดให้เข้าใช้งานผ่านลิงก์เชิญจากเจ้าของพื้นที่ทำงานค่ะ ✨\n• การเชิญและสร้างบัญชีใหม่ทำผ่านคำเชิญที่ออกให้รายอีเมลโดยไม่มีแพ็กเกจคิดค่าบริการสาธารณะในขั้นเบต้า\n• ผู้เยี่ยมชมถามข้อมูลฟีเจอร์ ค้นหาเว็บ หรือร่างคอนเทนต์ได้ทันทีโดยไม่ต้องสมัครก่อน\nคุณต้องการดูวิธีเข้าสู่ระบบ หรือสำรวจฟีเจอร์หลักของ TrendRail ก่อนดีคะ?",
    en: "Raily chat and public web search are free with zero per-message quota, while TrendRail workspace access is invite-only during beta. ✨\n• Team workspaces are provisioned through owner-issued email invites with no public paid checkout.\n• Guests can still explore TrendRail features, draft copy, or run public web lookups immediately.\nWould you like sign-in guidance or a quick walkthrough of TrendRail's core tools first?",
    actions: [
      {
        kind: "follow_up",
        labelTh: "TrendRail ทำอะไรได้บ้าง",
        labelEn: "What does TrendRail do?",
        promptTh: "TrendRail ช่วยอะไรได้บ้าง",
        promptEn: "What does TrendRail do?",
      },
      {
        kind: "follow_up",
        labelTh: "วิธีเข้าสู่ระบบ",
        labelEn: "How do I sign in?",
        promptTh: "เข้าสู่ระบบอย่างไร",
        promptEn: "How do I sign in?",
      },
    ],
  },
  data_sources: {
    category: "data_sources",
    th: "TrendRail รองรับการเก็บข้อมูลจาก YouTube, Google News, TikTok, Facebook Ads และ TikTok Ads โดยผู้ใช้เป็นผู้กดเริ่มเก็บข้อมูลตามคีย์เวิร์ดที่ต้องการค่ะ 📡\n• ช่องทาง inline (เช่น YouTube, Google News) ทำงานบนเซิร์ฟเวอร์ ส่วนโซเชียลและโฆษณาที่ต้องใช้เบราว์เซอร์ทำงานผ่าน local worker\n• ทุกแหล่งที่เชื่อมต่อและสถานะความพร้อมตรวจสอบได้ในหน้า Integrations\nคุณต้องการดูวิธีเชื่อมต่อแหล่งข้อมูล หรืออยากดูตัวอย่างการร่างคอนเทนต์จากข่าวที่เก็บไว้ดีคะ?",
    en: "TrendRail collects manually triggered records from YouTube, Google News, TikTok, Facebook Ads, and TikTok Ads. 📡\n• Inline sources (YouTube, Google News) run on-demand via the server, while Playwright social/ad sources run through the worker.\n• Source readiness and connections are managed directly inside Integrations.\nWould you like to open Integrations setup steps or draft sample copy from collected signals?",
    actions: [
      {
        kind: "follow_up",
        labelTh: "วิธีตั้งค่าการเชื่อมต่อ",
        labelEn: "How to open Integrations",
        promptTh: "เปิดหน้าการเชื่อมต่อข้อมูลตรงไหน",
        promptEn: "Where do I open Integrations?",
      },
      {
        kind: "follow_up",
        labelTh: "ลองร่างแคปชันตัวอย่าง",
        labelEn: "Draft sample caption",
        promptTh: "ร่างแคปชันโปรกลางวันให้หน่อย",
        promptEn: "Draft a lunch promotion caption",
      },
    ],
  },
  hours_support: {
    category: "hours_support",
    th: "ผู้ช่วย Raily ตอบคำถามได้ตลอด 24 ชั่วโมง และทีมดูแลผู้ใช้งานพร้อมตรวจสอบเคสเฉพาะทางในวันจันทร์–เสาร์ เวลา 09:00–19:00 น. (เวลาประเทศไทย) ค่ะ ✨\n• คำถามทั่วไปและวิธีใช้งานคอนโซลตอบได้ทันทีผ่านแชตนี้\n• หากต้องการความช่วยเหลือจากเจ้าหน้าที่ Raily สามารถสร้างสรุป 3 บรรทัดให้คัดลอกส่งต่อได้ทันที\nคุณต้องการถามวิธีใช้งานฟีเจอร์ต่อ หรือให้ช่วยสรุปประเด็น 3 บรรทัดเพื่อติดต่อทีมงานคะ?",
    en: "Raily stays available 24/7, and our human specialist team covers escalations Monday–Saturday, 09:00–19:00 ICT. ✨\n• Product navigation, drafting, and public web lookups resolve instantly right here.\n• For account or workspace issues, Raily prepares a copyable 3-line summary you can share directly with support.\nWould you like help finding a TrendRail page or a 3-line summary prepared for support?",
    actions: [
      {
        kind: "follow_up",
        labelTh: "คุยกับเจ้าหน้าที่",
        labelEn: "Talk to specialist",
        promptTh: "ขอส่งต่อและพูดคุยกับเจ้าหน้าที่โดยตรง",
        promptEn: "Transfer me to a human specialist",
      },
      {
        kind: "follow_up",
        labelTh: "TrendRail ทำอะไรได้บ้าง",
        labelEn: "What does TrendRail do?",
        promptTh: "TrendRail ช่วยอะไรได้บ้าง",
        promptEn: "What does TrendRail do?",
      },
    ],
  },
  faq: {
    category: "faq",
    th: "คุณสามารถแชร์ผลสรุปให้ลูกค้าแบบอ่านอย่างเดียวและส่งออกรายการที่เก็บไว้เป็น CSV/Markdown ได้จากในพื้นที่ทำงานเลยค่ะ 💡\n• ลิงก์แชร์แบบอ่านอย่างเดียวกำหนดอายุได้ 3–30 วัน และเลือกเปิด/ปิดการดาวน์โหลดได้\n• รายการที่ลบจะเก็บในถังขยะ 7 วันก่อนลบถาวร จึงกู้คืนได้ทันท่วงที\nคุณต้องการดูวิธีสร้างลิงก์แชร์ให้ลูกค้า หรือวิธีส่งออกข้อมูลเป็น CSV ดีคะ?",
    en: "You can share read-only summaries with clients and export filtered items as CSV or Markdown straight from your workspace. 💡\n• Client share links support 3–30 day expiration windows and optional CSV download toggles.\n• Removed items stay recoverable in Trash for 7 days.\nWould you like to open Sharing settings or check Data export options?",
    actions: [
      {
        kind: "follow_up",
        labelTh: "เปิดหน้าการแชร์",
        labelEn: "Open Sharing settings",
        promptTh: "เปิดหน้าการแชร์ให้ลูกค้าตรงไหน",
        promptEn: "Where do I open Sharing settings?",
      },
      {
        kind: "follow_up",
        labelTh: "เปิดหน้าส่งออกข้อมูล",
        labelEn: "Open Data export",
        promptTh: "เปิดหน้าส่งออกข้อมูลตรงไหน",
        promptEn: "Where do I open Data export?",
      },
    ],
  },
};

function loadStaticFaqOverrides(): Partial<
  Record<Exclude<StaticFaqCategory, "product_knowledge">, { th?: string; en?: string }>
> {
  const raw =
    typeof process !== "undefined" ? process.env?.RAIL_STATIC_FAQ_JSON?.trim() : undefined;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Partial<
      Record<Exclude<StaticFaqCategory, "product_knowledge">, { th?: string; en?: string }>
    > = {};
    for (const key of Object.keys(STATIC_FAQ_ENTRIES) as Array<
      Exclude<StaticFaqCategory, "product_knowledge">
    >) {
      const val = parsed[key];
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const entry = val as { th?: unknown; en?: unknown };
      out[key] = {
        ...(typeof entry.th === "string" && entry.th.trim() ? { th: entry.th.trim() } : {}),
        ...(typeof entry.en === "string" && entry.en.trim() ? { en: entry.en.trim() } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

const ESCALATION_SIGNAL =
  /\b(locked out|cannot sign in|can't access|billing dispute|broken|scam|angry|furious|worst|terrible|speak to|human|agent|representative)\b|เข้าบัญชีไม่ได้|เข้าไม่ได้|ระบบพัง|แย่มาก|ห่วย|คุยกับคน|เจ้าหน้าที่/i;

const PRIVATE_WORKSPACE_SIGNAL =
  /\b(my|our|we)\b|\b(saved|goal|goals|workspace|competitors?|records?|items?)\b|ของเรา|ที่บันทึก|พื้นที่ทำงาน|คู่แข่ง|รายการที่เก็บ/i;

const HOURS_RE =
  /\b(support hours|business hours|opening hours|when are you open|working hours|available 24\/7)\b|เวลาทำการ|เปิดกี่โมง|ติดต่อได้กี่โมง|บริการกี่โมง/i;
const PRICING_ACCESS_RE =
  /\b(pricing|how much does trendrail cost|subscription|paid plan|invite[- ]only|is (rail|raily) free|free to use|sign ?up|create an account)\b|ราคา|ค่าบริการ|แพ็กเกจ|ใช้งานฟรี|สมัครสมาชิก|ลิงก์เชิญ|เชิญเข้าใช้/i;
const DATA_SOURCES_RE =
  /\b(supported sources|which (platforms|channels|sources)|what platforms|what sources|social platforms)\b|รองรับ(ช่องทาง|แพลตฟอร์ม|แหล่งข่าว)|ดึงข้อมูลจาก(ไหน|อะไร)|ช่องทางที่รองรับ/i;
const FAQ_RE =
  /\b(how do i share|client share|export csv|trash retention|recover deleted|faq)\b|แชร์ให้ลูกค้า|ส่งออก csv|กู้คืนจากถังขยะ|คำถามที่พบบ่อย/i;

/**
 * Classifies repetitive TrendRail static inquiries eligible for instant zero-LLM cache hits.
 * Explicitly yields to escalation complaints and private workspace queries.
 */
export function matchStaticInquiry(
  message: string,
): Exclude<StaticFaqCategory, "product_knowledge"> | null {
  const text = message.trim();
  if (!text) return null;
  if (ESCALATION_SIGNAL.test(text) || PRIVATE_WORKSPACE_SIGNAL.test(text)) {
    return null;
  }
  if (HOURS_RE.test(text)) return "hours_support";
  if (DATA_SOURCES_RE.test(text)) return "data_sources";
  if (PRICING_ACCESS_RE.test(text)) return "pricing_access";
  if (FAQ_RE.test(text)) return "faq";
  return null;
}

export function resolveStaticInquiry(
  message: string,
  lang: "th" | "en",
  cache?: StaticInquiryCache<Omit<StaticInquiryHit, "cached">>,
): StaticInquiryHit | null {
  const category = matchStaticInquiry(message);
  if (!category) return null;
  const cacheKey = `static:${category}:${lang}`;
  const cached = cache?.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }
  const overrides = loadStaticFaqOverrides()[category];
  const entry = STATIC_FAQ_ENTRIES[category];
  const text =
    (lang === "th" ? overrides?.th : overrides?.en) ?? (lang === "th" ? entry.th : entry.en);
  const value: Omit<StaticInquiryHit, "cached"> = {
    cacheKey,
    category,
    text,
    actions: entry.actions,
  };
  cache?.set(cacheKey, value);
  return { ...value, cached: false };
}
