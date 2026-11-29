/**
 * Single navigation source for Rail (support chat): destinations, breadcrumbs, and
 * page-aware starter questions. Derived from the visible console menus so the prompt,
 * links, and mockup cannot drift from the app's real routes.
 */

import { type SettingsSection, settingsSectionHref } from "@/lib/settings-section";

export type RailLang = "th" | "en";

export type RailDestination = {
  id: string;
  path: string;
  section?: SettingsSection;
  hash?: string;
  labelTh: string;
  labelEn: string;
  groupTh: string;
  groupEn: string;
  /** Extra owner phrasings used for deterministic navigation matching. */
  aliases: readonly string[];
};

export const RAIL_DESTINATIONS: readonly RailDestination[] = [
  {
    id: "overview",
    path: "/live",
    labelTh: "ภาพรวม",
    labelEn: "Overview",
    groupTh: "หลัก",
    groupEn: "Main",
    aliases: ["overview", "dashboard", "home", "ภาพรวม", "หน้าแรก", "แดชบอร์ด"],
  },
  {
    id: "analysis",
    path: "/live/analysis",
    labelTh: "พื้นที่ทำงานวิเคราะห์",
    labelEn: "Analysis workbench",
    groupTh: "ค้นคว้า",
    groupEn: "Research",
    aliases: [
      "analysis workbench",
      "analysis",
      "workbench",
      "swot",
      "พื้นที่ทำงานวิเคราะห์",
      "วิเคราะห์",
      "swot",
    ],
  },
  {
    id: "items",
    path: "/live/items",
    labelTh: "รายการทั้งหมด",
    labelEn: "All items",
    groupTh: "ค้นคว้า",
    groupEn: "Research",
    aliases: ["all items", "items", "collected items", "รายการทั้งหมด", "รายการ", "ข่าวที่เก็บ"],
  },
  {
    id: "terms",
    path: "/live/terms",
    labelTh: "คำยอดนิยม",
    labelEn: "Top terms",
    groupTh: "ค้นคว้า",
    groupEn: "Research",
    aliases: ["top terms", "terms", "keywords", "คำยอดนิยม", "คำที่พบบ่อย", "คีย์เวิร์ด"],
  },
  {
    id: "ideas",
    path: "/live/ideas",
    labelTh: "ไอเดียคอนเทนต์",
    labelEn: "Content ideas",
    groupTh: "ค้นคว้า",
    groupEn: "Research",
    aliases: ["content ideas", "ideas", "ไอเดียคอนเทนต์", "ไอเดีย"],
  },
  {
    id: "plan",
    path: "/live/plan",
    labelTh: "แผนคอนเทนต์",
    labelEn: "Content plan",
    groupTh: "ค้นคว้า",
    groupEn: "Research",
    aliases: ["content plan", "weekly plan", "calendar", "แผนคอนเทนต์", "แผน", "ปฏิทิน"],
  },
  {
    id: "monitor",
    path: "/live/monitor",
    labelTh: "ติดตามราคา",
    labelEn: "Price monitor",
    groupTh: "ค้นคว้า",
    groupEn: "Research",
    aliases: ["price monitor", "monitor", "price watch", "ติดตามราคา", "มอนิเตอร์ราคา"],
  },
  {
    id: "ads",
    path: "/live/ads",
    labelTh: "โฆษณา",
    labelEn: "Ads",
    groupTh: "หลัก",
    groupEn: "Main",
    aliases: ["ads", "advertising", "facebook ads", "tiktok ads", "โฆษณา", "แคมเปญ"],
  },
  {
    id: "profiles",
    path: "/live/settings",
    section: "profiles",
    labelTh: "โปรไฟล์คำค้น",
    labelEn: "Search profiles",
    groupTh: "คอลเลกชัน",
    groupEn: "Collection",
    aliases: ["search profiles", "keyword profiles", "profile", "โปรไฟล์คำค้น", "โปรไฟล์คีย์เวิร์ด"],
  },
  {
    id: "sources",
    path: "/live/sources",
    labelTh: "การเชื่อมต่อข้อมูล",
    labelEn: "Integrations",
    groupTh: "คอลเลกชัน",
    groupEn: "Collection",
    aliases: [
      "integrations",
      "data sources",
      "sources",
      "connections",
      "การเชื่อมต่อข้อมูล",
      "แหล่งข่าว",
      "เชื่อมต่อแหล่งข่าว",
    ],
  },
  {
    id: "jobs",
    path: "/live/settings",
    section: "jobs",
    labelTh: "คิวงาน",
    labelEn: "Queue",
    groupTh: "คอลเลกชัน",
    groupEn: "Collection",
    aliases: ["queue", "jobs", "collection jobs", "คิวงาน", "งานเก็บข้อมูล", "คิว"],
  },
  {
    id: "archive",
    path: "/live/archive",
    labelTh: "คลังเก็บ",
    labelEn: "Archive",
    groupTh: "คลัง",
    groupEn: "Library",
    aliases: ["archive", "คลังเก็บ", "คลัง"],
  },
  {
    id: "trash",
    path: "/live/trash",
    labelTh: "ถังขยะ",
    labelEn: "Trash",
    groupTh: "คลัง",
    groupEn: "Library",
    aliases: ["trash", "deleted items", "ถังขยะ", "รายการที่ลบ"],
  },
  {
    id: "settings",
    path: "/live/settings",
    labelTh: "ตั้งค่า",
    labelEn: "Settings",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["settings", "ตั้งค่า", "การตั้งค่า"],
  },
  {
    id: "account",
    path: "/live/settings",
    section: "account",
    hash: "account",
    labelTh: "บัญชี",
    labelEn: "Account",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["account settings", "password", "sign-in password", "บัญชี", "รหัสผ่าน"],
  },
  {
    id: "workspace",
    path: "/live/settings",
    section: "workspace",
    labelTh: "พื้นที่ทำงาน",
    labelEn: "Workspace",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["workspace members", "invite members", "workspace settings", "พื้นที่ทำงาน", "เชิญสมาชิก"],
  },
  {
    id: "share",
    path: "/live/settings",
    section: "share",
    labelTh: "การแชร์",
    labelEn: "Sharing",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["share links", "client share", "sharing", "การแชร์", "แชร์ให้ลูกค้า", "ลิงก์แชร์"],
  },
  {
    id: "data",
    path: "/live/settings",
    section: "data",
    labelTh: "ข้อมูล",
    labelEn: "Data",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["export", "import", "data tools", "ส่งออก", "นำเข้า", "ข้อมูล"],
  },
  {
    id: "business",
    path: "/live/settings",
    section: "business",
    hash: "business-profile",
    labelTh: "ข้อมูลธุรกิจ",
    labelEn: "Business profile",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: [
      "business profile",
      "business information",
      "business",
      "our business",
      "ข้อมูลธุรกิจ",
      "โปรไฟล์ธุรกิจ",
      "ข้อมูลร้าน",
      "แก้ข้อมูลธุรกิจ",
    ],
  },
  {
    id: "brain",
    path: "/live/settings",
    section: "brain",
    labelTh: "สมอง AI",
    labelEn: "AI Brain",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["ai brain", "brain settings", "quota", "สมอง ai", "สมองเอไอ", "โควตา ai"],
  },
  {
    id: "competitors",
    path: "/live/settings",
    section: "brain",
    hash: "workspace-competitors",
    labelTh: "คู่แข่งของพื้นที่ทำงาน",
    labelEn: "Workspace competitors",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: [
      "workspace competitors",
      "competitors",
      "competitor list",
      "คู่แข่ง",
      "คู่แข่งของพื้นที่ทำงาน",
      "รายชื่อคู่แข่ง",
    ],
  },
  {
    id: "devices",
    path: "/live/settings",
    section: "devices",
    labelTh: "อุปกรณ์",
    labelEn: "Devices",
    groupTh: "ตั้งค่า",
    groupEn: "Settings",
    aliases: ["devices", "paired devices", "อุปกรณ์", "เครื่องที่จับคู่"],
  },
];

const BY_ID = new Map(RAIL_DESTINATIONS.map((dest) => [dest.id, dest]));

export function railDestination(id: string): RailDestination | null {
  return BY_ID.get(id) ?? null;
}

export function railHref(dest: Pick<RailDestination, "path" | "section" | "hash">): string {
  if (dest.section) {
    return settingsSectionHref(dest.section, dest.hash ? `#${dest.hash}` : undefined);
  }
  return `${dest.path}${dest.hash ? `#${dest.hash}` : ""}`;
}

export function railLabel(dest: RailDestination, lang: RailLang): string {
  return lang === "th" ? dest.labelTh : dest.labelEn;
}

/** Visible menu order: group label, optional AI Brain sub-group, destination label. */
export function railBreadcrumb(id: string, lang: RailLang): string[] {
  const dest = BY_ID.get(id);
  if (!dest) return [];
  const trail = [lang === "th" ? dest.groupTh : dest.groupEn];
  if (dest.section === "brain" && dest.id !== "brain") {
    trail.push(lang === "th" ? "สมอง AI" : "AI Brain");
  }
  if (dest.id !== "settings") trail.push(railLabel(dest, lang));
  return trail;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[?!.,;:()[\]{}"'`~@#$%^&*_+=|\\/<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Deterministic navigation match; the longest alias wins so specific pages beat Settings. */
export function railMatchDestination(input: string): RailDestination | null {
  const text = normalize(input);
  if (!text) return null;
  let best: { dest: RailDestination; score: number } | null = null;
  for (const dest of RAIL_DESTINATIONS) {
    for (const alias of dest.aliases) {
      const needle = normalize(alias);
      if (needle.length < 3) continue;
      if (!text.includes(needle)) continue;
      const score = needle.length + (dest.id === "settings" ? -10 : 0);
      if (!best || score > best.score) best = { dest, score };
    }
  }
  return best?.dest ?? null;
}

export type RailStarterChip = {
  id: string;
  textTh: string;
  textEn: string;
  promptTh: string;
  promptEn: string;
};

const MEMBER_STARTERS: Record<string, RailStarterChip[]> = {
  "/live": [
    {
      id: "collected-data",
      textTh: "ตอนนี้เก็บข้อมูลดิบอะไรไว้บ้าง",
      textEn: "What raw data have we collected?",
      promptTh: "ตอนนี้เก็บข้อมูลดิบอะไรไว้บ้าง",
      promptEn: "What raw data have we collected?",
    },
    {
      id: "changed-today",
      textTh: "มีรายการใหม่เข้ามาวันนี้ไหม",
      textEn: "Any new records today?",
      promptTh: "มีรายการใหม่เข้ามาวันนี้ไหม",
      promptEn: "Any new records today?",
    },
  ],
  "/live/analysis": [
    {
      id: "start-analysis",
      textTh: "เริ่มวิเคราะห์จากคำถามธุรกิจอย่างไร",
      textEn: "How do I start an analysis?",
      promptTh: "เริ่มวิเคราะห์จากคำถามธุรกิจอย่างไร",
      promptEn: "How do I start an analysis?",
    },
    {
      id: "analysis-evidence",
      textTh: "การวิเคราะห์อ้างอิงข้อมูลดิบอะไรได้บ้าง",
      textEn: "Which raw records can an analysis cite?",
      promptTh: "การวิเคราะห์อ้างอิงข้อมูลดิบอะไรได้บ้าง",
      promptEn: "Which raw records can an analysis cite?",
    },
  ],
  "/live/plan": [
    {
      id: "plan-steps",
      textTh: "สร้างแผนคอนเทนต์รายสัปดาห์อย่างไร",
      textEn: "How do I build a weekly plan?",
      promptTh: "สร้างแผนคอนเทนต์รายสัปดาห์อย่างไร",
      promptEn: "How do I build a weekly plan?",
    },
    {
      id: "plan-evidence",
      textTh: "แผนนี้อ้างอิงรายการที่เก็บไว้ได้อย่างไร",
      textEn: "Which collected records can the plan cite?",
      promptTh: "แผนนี้อ้างอิงรายการที่เก็บไว้ได้อย่างไร",
      promptEn: "Which collected records can the plan cite?",
    },
  ],
  "/live/settings": [
    {
      id: "edit-business",
      textTh: "แก้ข้อมูลธุรกิจตรงไหน",
      textEn: "Where do I edit the business profile?",
      promptTh: "แก้ข้อมูลธุรกิจตรงไหน",
      promptEn: "Where do I edit the business profile?",
    },
    {
      id: "invite-members",
      textTh: "เชิญสมาชิกเขพื้นที่ทำงานอย่างไร",
      textEn: "How do I invite members?",
      promptTh: "เชิญสมาชิกเข้าพื้นที่ทำงานอย่างไร",
      promptEn: "How do I invite members?",
    },
  ],
  "/login": [
    {
      id: "sign-in",
      textTh: "เข้าสู่ระบบอย่างไร",
      textEn: "How do I sign in?",
      promptTh: "เข้าสู่ระบบอย่างไร",
      promptEn: "How do I sign in?",
    },
    {
      id: "product-tour",
      textTh: "TrendRail ช่วยอะไรได้บ้าง",
      textEn: "What can TrendRail help me track?",
      promptTh: "TrendRail ช่วยอะไรได้บ้าง",
      promptEn: "What can TrendRail help me track?",
    },
  ],
};

const GUEST_STARTERS: Record<string, RailStarterChip[]> = {
  "/login": [
    {
      id: "guest-sign-in",
      textTh: "เข้าสู่ระบบอย่างไร",
      textEn: "How do I sign in?",
      promptTh: "เข้าสู่ระบบอย่างไร",
      promptEn: "How do I sign in?",
    },
    {
      id: "guest-product",
      textTh: "TrendRail ช่วยอะไรได้บ้าง",
      textEn: "What does TrendRail do?",
      promptTh: "TrendRail ช่วยอะไรได้บ้าง",
      promptEn: "What does TrendRail do?",
    },
  ],
  "/live": [
    {
      id: "guest-product",
      textTh: "TrendRail ช่วยอะไรได้บ้าง",
      textEn: "What does TrendRail do?",
      promptTh: "TrendRail ช่วยอะไรได้บ้าง",
      promptEn: "What does TrendRail do?",
    },
    {
      id: "guest-sign-in",
      textTh: "ฉันจะเริ่มใช้งานได้อย่างไร",
      textEn: "How do I get started?",
      promptTh: "ฉันจะเริ่มใช้งานได้อย่างไร",
      promptEn: "How do I get started?",
    },
  ],
};

/** Up to two page-aware questions; guests never receive workspace-record prompts. */
export function railStarterChips(pathname: string, mode: "guest" | "member"): RailStarterChip[] {
  const map = mode === "guest" ? GUEST_STARTERS : MEMBER_STARTERS;
  const exact = map[pathname];
  if (exact) return exact.slice(0, 2);
  const fallback = map["/live"];
  return (fallback ?? []).slice(0, 2);
}

/** Explicit product-navigation wording; keeps substring matches from hijacking writing tasks. */
export function isRailNavigationQuestion(message: string): boolean {
  return /^(where|how do i|how can i|how to|open|go to|find|show me)\b|เปิด|ไปที่|อยู่ไหน|ตรงไหน|วิธี(ใช้|เปิด)?/i.test(
    message.trim(),
  );
}

export type RailWelcomeIntent = {
  id: string;
  labelTh: string;
  labelEn: string;
  promptTh: string;
  promptEn: string;
};

/** Interactive welcome menu options mapped directly to TrendRail workflows. */
export const RAIL_WELCOME_INTENTS: readonly RailWelcomeIntent[] = [
  {
    id: "intent-sources",
    labelTh: "ช่องทางที่รองรับ",
    labelEn: "Supported channels",
    promptTh: "TrendRail รองรับช่องทางและแหล่งข่าวไหนบ้าง",
    promptEn: "Which platforms and sources does TrendRail support?",
  },
  {
    id: "intent-access",
    labelTh: "สิทธิ์ใช้งาน & ราคา",
    labelEn: "Access & pricing",
    promptTh: "สิทธิ์การใช้งานและราคาของ TrendRail เป็นอย่างไร",
    promptEn: "How do TrendRail invite access and pricing work?",
  },
  {
    id: "intent-caption",
    labelTh: "ร่างแคปชันตัวอย่าง",
    labelEn: "Draft sample copy",
    promptTh: "ร่างแคปชันโปรกลางวันให้หน่อย",
    promptEn: "Draft a lunch promotion caption",
  },
  {
    id: "intent-support",
    labelTh: "เตรียมสรุปส่งทีมงาน",
    labelEn: "Prepare support summary",
    promptTh: "ช่วยเตรียมสรุปเพื่อส่งต่อเจ้าหน้าที่",
    promptEn: "Prepare a summary for a human agent",
  },
];

export function railIsHiddenPath(pathname: string): boolean {
  return pathname === "/retired" || pathname === "/share" || pathname.startsWith("/share/");
}
