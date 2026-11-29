/**
 * Customer-visible TrendRail product knowledge for Rail. Only shipped, public features;
 * no internal tables, environment details, quotas, or unpublished capabilities.
 */

export type RailProductFact = {
  id: string;
  labelTh: string;
  labelEn: string;
  textTh: string;
  textEn: string;
  href: string;
  aliases: readonly string[];
};

export const RAIL_PRODUCT_FACTS: readonly RailProductFact[] = [
  {
    id: "overview",
    labelTh: "ภาพรวม",
    labelEn: "Overview",
    textTh: "หน้าภาพรวมสรุปข้อมูลที่เก็บไว้ ล่าสุด แหล่งข่าว และคำยอดนิยมไว้ในที่เดียว",
    textEn:
      "Overview summarizes the collected records, latest items, source mix, and top terms in one place.",
    href: "/live",
    aliases: ["overview", "dashboard", "ภาพรวม", "หน้าแรก", "แดชบอร์ด"],
  },
  {
    id: "sources",
    labelTh: "การเชื่อมต่อข้อมูล",
    labelEn: "Integrations",
    textTh:
      "TrendRail เก็บข้อมูลจาก YouTube, Google News, TikTok, Facebook Ads และ TikTok Ads โดยจัดการช่องทางที่เชื่อมต่อได้ในหน้า Integrations",
    textEn:
      "TrendRail collects from YouTube, Google News, TikTok, Facebook Ads, and TikTok Ads; manage connected channels in Integrations.",
    href: "/live/sources",
    aliases: ["sources", "integrations", "channels", "แหล่งข่าว", "การเชื่อมต่อข้อมูล", "ช่องทาง"],
  },
  {
    id: "items",
    labelTh: "รายการทั้งหมด",
    labelEn: "All items",
    textTh: "รายการทั้งหมดคือคลังข้อมูลที่เก็บไว้ ค้นหาและกรองตามคีย์เวิร์ด แหล่งข่าว วันที่ และช่วงเวลาได้",
    textEn:
      "All items is the collected-records library, searchable and filterable by keyword, source, date, and range.",
    href: "/live/items",
    aliases: ["all items", "items", "records", "รายการทั้งหมด", "รายการ", "ข้อมูลที่เก็บ"],
  },
  {
    id: "terms",
    labelTh: "คำยอดนิยม",
    labelEn: "Top terms",
    textTh: "คำยอดนิยมจัดอันดับคำที่ถูกพูดถึงบ่อยในข้อมูลที่เก็บไว้ พร้อมเทียบช่วงก่อนหน้า",
    textEn:
      "Top terms ranks the most-mentioned words in collected records and compares them with the previous window.",
    href: "/live/terms",
    aliases: ["top terms", "terms", "keywords", "คำยอดนิยม", "คำที่พบบ่อย"],
  },
  {
    id: "ideas",
    labelTh: "ไอเดียคอนเทนต์",
    labelEn: "Content ideas",
    textTh: "ไอเดียคอนเทนต์แปลงรายการที่เก็บไว้เป็นมุมโพสต์ พร้อมร่างจากหลักฐานต้นทาง",
    textEn:
      "Content ideas turns collected items into post angles and drafts grounded in the source records.",
    href: "/live/ideas",
    aliases: ["content ideas", "ideas", "ไอเดียคอนเทนต์", "ไอเดีย"],
  },
  {
    id: "analysis",
    labelTh: "พื้นที่ทำงานวิเคราะห์",
    labelEn: "Analysis workbench",
    textTh: "พื้นที่ทำงานวิเคราะห์ตอบคำถามธุรกิจจากหลักฐานที่เลือก บันทึกเวอร์ชัน และส่งออกผลพร้อมแหล่งอ้างอิง",
    textEn:
      "Analysis workbench answers a business question from selected evidence, saves revisions, and exports a result with citations.",
    href: "/live/analysis",
    aliases: ["analysis workbench", "analysis", "workbench", "พื้นที่ทำงานวิเคราะห์", "วิเคราะห์"],
  },
  {
    id: "plan",
    labelTh: "แผนคอนเทนต์",
    labelEn: "Content plan",
    textTh: "แผนคอนเทนต์สร้างกลยุทธ์ เสาหลักคอนเทนต์ และปฏิทินรายสัปดาห์แบบทีละขั้นตอน",
    textEn: "Content plan builds a strategy, content pillars, and a weekly calendar step by step.",
    href: "/live/plan",
    aliases: ["content plan", "weekly plan", "calendar", "แผนคอนเทนต์", "แผน", "ปฏิทิน"],
  },
  {
    id: "monitor",
    labelTh: "ติดตามราคา",
    labelEn: "Price monitor",
    textTh: "ติดตามราคาเป็นฟีเจอร์ตัวอย่าง ในพื้นที่ทำงานให้ค้นหาด้วยตนเองแล้วเปรียบเทียบข้อมูลในหน้ารายการ",
    textEn:
      "Price Monitor is a mockup preview. In your workspace, use manual search and compare the collected records in Items.",
    href: "/live/items",
    aliases: ["price monitor", "monitor", "price watch", "ติดตามราคา", "มอนิเตอร์ราคา"],
  },
  {
    id: "ads",
    labelTh: "โฆษณา",
    labelEn: "Ads",
    textTh: "โฆษณารวมแคมเปญ Facebook Ads และ TikTok Ads ที่เก็บไว้ พร้อมข้อมูล Reach และลิงก์ต้นทาง",
    textEn:
      "Ads lists saved Facebook Ads and TikTok Ads campaigns with reach figures and source links.",
    href: "/live/ads",
    aliases: ["ads", "advertising", "facebook ads", "tiktok ads", "โฆษณา", "แคมเปญ"],
  },
  {
    id: "business",
    labelTh: "ข้อมูลธุรกิจ",
    labelEn: "Business profile",
    textTh: "ข้อมูลธุรกิจเก็บชื่อธุรกิจ สินค้า กลุ่มเป้าหมาย และโทนเสียง เพื่อให้ AI ใช้เป็นบริบทของพื้นที่ทำงาน",
    textEn:
      "Business profile stores the business name, products, audience, and tone so AI features use it as workspace context.",
    href: "/live/settings?section=business#business-profile",
    aliases: ["business profile", "business information", "ข้อมูลธุรกิจ", "โปรไฟล์ธุรกิจ"],
  },
  {
    id: "competitors",
    labelTh: "คู่แข่งของพื้นที่ทำงาน",
    labelEn: "Workspace competitors",
    textTh: "คู่แข่งของพื้นที่ทำงานเก็บชื่อ ลิงก์ และสถานะยืนยันของคู่แข่ง เพื่อแนบไปกับบรีฟวิเคราะห์",
    textEn:
      "Workspace competitors stores names, links, and confirmation state for competitors, and attaches them to analysis briefs.",
    href: "/live/settings?section=brain#workspace-competitors",
    aliases: ["competitors", "workspace competitors", "คู่แข่ง", "รายชื่อคู่แข่ง"],
  },
  {
    id: "sharing",
    labelTh: "การแชร์",
    labelEn: "Sharing",
    textTh: "แชร์ลิงก์แบบอ่านอย่างเดียวให้ลูกค้าได้ พร้อมกำหนดวันหมดอายุและเปิด/ปิดการดาวน์โหลด",
    textEn: "Sharing creates read-only client links with an expiry window and optional downloads.",
    href: "/live/settings?section=share",
    aliases: ["sharing", "share link", "client share", "การแชร์", "ลิงก์แชร์", "แชร์ให้ลูกค้า"],
  },
  {
    id: "jobs",
    labelTh: "คิวงาน",
    labelEn: "Queue",
    textTh: "คิวงานแสดงงานเก็บข้อมูลและสถานะล่าสุดของแต่ละงาน",
    textEn: "Queue shows collection jobs and their latest status.",
    href: "/live/settings?section=jobs",
    aliases: ["queue", "jobs", "คิวงาน", "งานเก็บข้อมูล", "คิว"],
  },
  {
    id: "archive",
    labelTh: "คลังเก็บและถังขยะ",
    labelEn: "Archive and Trash",
    textTh: "คลังเก็บและถังขยะช่วยเก็บรายการที่เอาออกจากหน้าหลักและกู้คืนได้ภายใน 7 วัน",
    textEn:
      "Archive and Trash hold items removed from the main collection and allow restore within 7 days.",
    href: "/live/archive",
    aliases: ["archive", "trash", "คลังเก็บ", "ถังขยะ"],
  },
  {
    id: "settings",
    labelTh: "ตั้งค่า",
    labelEn: "Settings",
    textTh: "ตั้งค่ารวมบัญชี สมาชิกในพื้นที่ทำงาน โปรไฟล์คำค้น ข้อมูล อุปกรณ์ และสมอง AI ที่ลูกค้าเข้าถึงได้",
    textEn:
      "Settings covers the account, workspace members, search profiles, data tools, devices, and AI Brain.",
    href: "/live/settings",
    aliases: ["settings", "settings page", "ตั้งค่า"],
  },
];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[?!.,;:()[\]{}"'`~@#$%^&*_+=|\\/<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function railProductFact(id: string): RailProductFact | null {
  return RAIL_PRODUCT_FACTS.find((fact) => fact.id === id) ?? null;
}

/** Compact customer-visible feature catalog for the system prompt. */
export function productKnowledgeBlock(lang: "th" | "en"): string {
  return RAIL_PRODUCT_FACTS.map((fact) => {
    const label = lang === "th" ? fact.labelTh : fact.labelEn;
    const text = lang === "th" ? fact.textTh : fact.textEn;
    return `- ${label} (${fact.href}): ${text}`;
  }).join("\n");
}

const OVERVIEW_QUESTION =
  /what (does|is) trendrail|how does trendrail work|what can trendrail|trendrail (help|do)|trendrail คืออะไร|trendrail ช่วยอะไร|trendrail ทำอะไรได้บ้าง|ช่วยอะไรได้บ้าง/i;

export type RailProductReply = {
  text: string;
  href: string;
};

/** Deterministic platform answers; avoids model drift for customer-visible feature questions. */
export function productKnowledgeReply(message: string, lang: "th" | "en"): RailProductReply | null {
  if (OVERVIEW_QUESTION.test(message)) {
    return {
      text:
        lang === "th"
          ? `TrendRail รวม YouTube, Google News, TikTok, Facebook Ads และ TikTok Ads ไว้ในคอนโซลเดียว สำหรับดูข้อมูลที่เก็บไว้ คำยอดนิยม ไอเดียคอนเทนต์ วิเคราะห์หลักฐาน วางแผนรายสัปดาห์ และเก็บข้อมูลคู่แข่ง\n\nเริ่มจากภาพรวมที่ /live เพื่อดูข้อมูลที่เก็บไว้ แล้วเปิดรายการทั้งหมดที่ /live/items เพื่ออ่านต้นฉบับ`
          : `TrendRail brings YouTube, Google News, TikTok, Facebook Ads, and TikTok Ads into one console for collected records, top terms, content ideas, evidence-based analysis, weekly planning, and competitor records.\n\nStart at /live for the overview, then open /live/items to read the collected sources.`,
      href: "/live",
    };
  }

  const text = normalize(message);
  const questionForm =
    /trendrail|feature|^(what is|what s|how does|how do|explain|tell me about)|คืออะไร|อธิบาย/.test(
      text,
    );
  if (!questionForm) return null;
  let best: RailProductFact | null = null;
  let bestScore = 0;
  for (const fact of RAIL_PRODUCT_FACTS) {
    for (const alias of fact.aliases) {
      const needle = normalize(alias);
      if (needle.length < 4 || !text.includes(needle)) continue;
      if (needle.length > bestScore) {
        best = fact;
        bestScore = needle.length;
      }
    }
  }
  if (!best) return null;
  const label = lang === "th" ? best.labelTh : best.labelEn;
  const description = lang === "th" ? best.textTh : best.textEn;
  const startsWithLabel = description.toLowerCase().startsWith(label.toLowerCase());
  const body = startsWithLabel ? description : `${label}: ${description}`;
  return {
    text: lang === "th" ? `${body}\n\nเปิดได้ที่ ${best.href}` : `${body}\n\nOpen it at ${best.href}`,
    href: best.href,
  };
}
