/**
 * Per-source setup descriptors for the Integrations page.
 *
 * Thai is the source copy for every step; `tr` supplies English where a mapping
 * exists. `browser` sources need a login session, `api` sources have a real
 * provider endpoint to test a key against, and `format` sources have no known
 * collector/API yet — they validate key shape and report "awaiting collector"
 * instead of a fake success. Sources with `setup: "none"` (and the retired S04)
 * have no descriptor; the page renders a plain enable toggle for them.
 */

export type SetupMode = "browser" | "api" | "format" | "none";

export type SetupHelp = {
  steps: string[];
  providerUrl: string;
  mode: SetupMode;
};

/** One descriptor for every source in SOURCE_ROADMAP with `setup !== "none"`. */
export const SETUP_HELP: Record<string, SetupHelp> = {
  tiktok: {
    mode: "browser",
    providerUrl: "https://www.tiktok.com/",
    steps: [
      "เปิดเว็บ provider",
      "เข้าสู่ระบบด้วยบัญชี TikTok แล้วอนุญาตการเข้าถึง",
      "กลับมาที่หน้านี้แล้วกด ทดสอบ session",
    ],
  },
  fbads: {
    mode: "browser",
    providerUrl: "https://www.facebook.com/ads/library/",
    steps: [
      "เปิดเว็บ provider",
      "เข้าสู่ระบบด้วยบัญชี Facebook ที่เข้าถึง Ads Library ได้",
      "กลับมาที่หน้านี้แล้วกด ทดสอบ session",
    ],
  },
  S01: {
    mode: "api",
    providerUrl: "https://bsky.app/",
    steps: [
      "เปิดเว็บ provider",
      "สร้าง token สำหรับเข้าถึง AppView จากหน้า account ของ Bluesky",
      "วาง token ในช่อง API key แล้วกด ทดสอบการเชื่อมต่อ",
    ],
  },
  S01b: {
    mode: "format",
    providerUrl: "https://docs.bsky.app/",
    steps: ["เปิดเว็บ provider", "เตรียม token สำหรับเชื่อมต่อ Bluesky Jetstream", "รอ collector"],
  },
  S03: {
    mode: "format",
    providerUrl: "https://trends.google.com/trends/",
    steps: ["เปิดเว็บ provider", "เลือกหัวข้อที่สนใจแล้วเตรียมลิงก์ RSS/CSV", "รอ collector"],
  },
  S05: {
    // Mastodon is per-instance; no single endpoint can validate a user's token.
    mode: "format",
    providerUrl: "https://joinmastodon.org/",
    steps: [
      "เปิดเว็บ provider",
      "สร้าง access token ในหน้า Preferences → Development ของ instance ที่คุณใช้",
      "รอ collector",
    ],
  },
  S07: {
    mode: "format",
    providerUrl: "https://wikimedia.org/api/rest_v1/",
    steps: [
      "เปิดเว็บ provider",
      "เตรียม key สำหรับเรียกข้อมูล Analytics ที่จำกัดอัตราการเรียก",
      "รอ collector",
    ],
  },
  S08: {
    mode: "format",
    providerUrl: "https://commoncrawl.org/",
    steps: ["เปิดเว็บ provider", "เลือกชุดข้อมูล Common Crawl ที่ต้องการใช้เสริม", "รอ collector"],
  },
  S09: {
    // data.go.th's package_list is public: any key would report a false success.
    mode: "format",
    providerUrl: "https://data.go.th/",
    steps: ["เปิดเว็บ provider", "ลงทะเบียนเพื่อรับ API key ของชุดข้อมูลที่ต้องการ", "รอ collector"],
  },
  S10: {
    // Public RSSHub does not authenticate keys; a self-hosted route is needed first.
    mode: "format",
    providerUrl: "https://docs.rsshub.app/",
    steps: [
      "เปิดเว็บ provider",
      "เตรียม RSSHub instance แบบ self-hosted และ route ที่ต้องการทดสอบ",
      "รอ collector",
    ],
  },
  S11: {
    mode: "format",
    providerUrl: "https://www.facebook.com/ads/library/",
    steps: [
      "เปิดเว็บ provider",
      "ใช้ Meta Ad Library แบบ manual ก่อน — การเข้าถึง API ต้องได้รับการอนุมัติ",
      "รอ collector",
    ],
  },
  S12: {
    mode: "format",
    providerUrl: "https://ads.tiktok.com/business/creativecenter/",
    steps: [
      "เปิดเว็บ provider",
      "ใช้ TikTok Creative Center เพื่อค้นคว้าก่อน — ยังไม่มี API ที่รับรอง",
      "รอ collector",
    ],
  },
};

/** Mode for a source id; unknown and informational sources report "none". */
export function setupModeFor(sourceId: string): SetupMode {
  return SETUP_HELP[sourceId]?.mode ?? "none";
}
