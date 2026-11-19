import type { Item } from "@/lib/types";

// Extracted from page.tsx unchanged.
export const VIEWS: { key: string; label: string; href: string; locked?: boolean }[] = [
  { key: "overview", label: "Overview", href: "/live" },
  { key: "items", label: "All Items", href: "/live/items" },
  { key: "terms", label: "Top Terms", href: "/live/terms" },
  { key: "ideas", label: "Content Ideas", href: "/live/ideas" },
  { key: "ads", label: "Ads Manager", href: "/live/ads" },
  { key: "calendar", label: "Content Calendar", href: "/live", locked: true },
  { key: "reports", label: "Reports", href: "/live", locked: true },
  { key: "archive", label: "Archive", href: "/live/archive" },
  { key: "sources", label: "Integrations", href: "/live/sources" },
  { key: "settings", label: "Settings", href: "/live/settings" },
];

export const ICONS: Record<string, string> = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  sources: "M4 7h16M4 7v13h16V7M4 7l2-4h12l2 4",
  terms: "M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z",
  ideas: "M12 3a6 6 0 0 0-3 11v3h6v-3a6 6 0 0 0-3-11zM9 21h6",
  items: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  archive: "M3 4h18v5H3zM5 9v10h14V9M10 13h4",
  ads: "M3 11l18-5-5 18-2.5-7.5L3 11z",
  crm: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  competitors: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  calendar: "M3 4h18v18H3zM16 2v4M8 2v4M3 10h18",
  tasks: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  reports:
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8",
  goals:
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  settings:
    "M19.4 15a1.7 1.7 0 0 0 .34 1.87 2 2 0 1 1-2.83 2.83 1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56 2 2 0 1 1-4 0 1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.87.34 2 2 0 1 1-2.83-2.83 1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.87 2 2 0 1 1 2.83-2.83 1.7 1.7 0 0 0 1.87.34 1.7 1.7 0 0 0 1.03-1.56 2 2 0 1 1 4 0 1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34 2 2 0 1 1 2.83 2.83 1.7 1.7 0 0 0-.34 1.87 1.7 1.7 0 0 0 1.56 1.03 2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.56 1.03z",
};

export const MOCK_CRM = [
  {
    stage: "New",
    tone: "blue",
    leads: [
      { name: "คุณมายด์", need: "LINE OA + CRM", src: "Facebook" },
      { name: "Baan Cha", need: "Local SEO", src: "TikTok" },
      { name: "K. Ton", need: "Ads audit", src: "LINE" },
    ],
  },
  {
    stage: "Talking",
    tone: "yellow",
    leads: [
      { name: "Glow Clinic", need: "Content retainer", src: "Facebook" },
      { name: "Nok Cafe", need: "TikTok shoot", src: "TikTok" },
    ],
  },
  {
    stage: "Quoted",
    tone: "blue",
    leads: [{ name: "Siam Fitness", need: "6-month package", src: "Referral" }],
  },
  {
    stage: "Won",
    tone: "green",
    leads: [{ name: "ITOPPLUS Case", need: "Full funnel", src: "Facebook" }],
  },
];

export const MOCK_COMPETITORS = [
  {
    name: "ITOPPLUS",
    platform: "FB + TikTok",
    followers: "12,450",
    er: "4.82%",
    posts: "15",
    reach: "18,240",
    status: "นำตลาด",
    tone: "green",
  },
  {
    name: "Agency A",
    platform: "Facebook",
    followers: "38,200",
    er: "3.61%",
    posts: "12",
    reach: "24,600",
    status: "ตามใกล้",
    tone: "yellow",
  },
  {
    name: "Agency B",
    platform: "TikTok + IG",
    followers: "91,000",
    er: "6.40%",
    posts: "21",
    reach: "48,000",
    status: "แรง",
    tone: "red",
  },
  {
    name: "Agency C",
    platform: "YouTube + Blog",
    followers: "33,000",
    er: "2.91%",
    posts: "8",
    reach: "9,600",
    status: "Niche",
    tone: "blue",
  },
];

export const MOCK_ALERTS = [
  { title: "Agency B เปิดแคมเปญ TikTok ใหม่", detail: "ยอด reach +32% ใน 7 วัน" },
  { title: "Agency A ลดราคา package 20%", detail: "จับตาดีลลูกค้า local" },
  { title: "Local SEO ยังเป็นช่องว่าง", detail: "คู่แข่งยังไม่ทำคอนเทนต์สายนี้" },
];

export const MOCK_ADS = [
  {
    name: "Local SEO lead gen",
    channel: "Facebook",
    budget: "15,000",
    reach: "48,200",
    clicks: "1,240",
    cpl: "185",
    roas: "3.8",
    status: "Active",
    tone: "green",
  },
  {
    name: "LINE OA เปิดร้าน",
    channel: "LINE",
    budget: "8,000",
    reach: "21,600",
    clicks: "860",
    cpl: "210",
    roas: "2.9",
    status: "Active",
    tone: "green",
  },
  {
    name: "TikTok Shop awareness",
    channel: "TikTok",
    budget: "12,000",
    reach: "96,400",
    clicks: "1,980",
    cpl: "245",
    roas: "3.2",
    status: "Paused",
    tone: "yellow",
  },
  {
    name: "Retargeting ลูกค้าเก่า",
    channel: "Instagram",
    budget: "5,000",
    reach: "18,900",
    clicks: "540",
    cpl: "160",
    roas: "4.6",
    status: "Active",
    tone: "green",
  },
];

export const MOCK_CALENDAR = [
  {
    day: "จ.",
    posts: [
      { platform: "FB", title: "Local SEO checklist", status: "ok" },
      { platform: "TikTok", title: "Behind the scenes", status: "draft" },
    ],
  },
  { day: "อ.", posts: [{ platform: "IG", title: "Client result", status: "ok" }] },
  {
    day: "พ.",
    posts: [
      { platform: "FB", title: "Ads vs organic", status: "ok" },
      { platform: "LINE", title: "Broadcast promo", status: "ok" },
    ],
  },
  { day: "พฤ.", posts: [{ platform: "YouTube", title: "SEO for Thai SMEs", status: "draft" }] },
  { day: "ศ.", posts: [{ platform: "TikTok", title: "3 quick tips", status: "ok" }] },
  { day: "ส.", posts: [{ platform: "IG", title: "Weekend reel", status: "draft" }] },
  { day: "อา.", posts: [{ platform: "FB", title: "Weekly recap", status: "ok" }] },
];

export const MOCK_TASKS = [
  {
    stage: "To do",
    tone: "blue",
    tasks: [
      { name: "เขียนสคริปต์ TikTok", owner: "Content", due: "วันนี้" },
      { name: "ตรวจแคมเปญ FB Ads", owner: "Ads", due: "พรุ่งนี้" },
    ],
  },
  {
    stage: "Doing",
    tone: "yellow",
    tasks: [
      { name: "ตัดต่อคลิป Local SEO", owner: "Video", due: "วันนี้" },
      { name: "ทำรายงานลูกค้า", owner: "Account", due: "ศุกร์" },
    ],
  },
  {
    stage: "Done",
    tone: "green",
    tasks: [{ name: "ส่งคอนเทนต์สัปดาห์นี้", owner: "Content", due: "เมื่อวาน" }],
  },
  {
    stage: "Review",
    tone: "blue",
    tasks: [{ name: "รีวิวสคริปต์ TikTok", owner: "Founder", due: "พรุ่งนี้" }],
  },
];

export const MOCK_REPORT = [
  { label: "Reach", value: "182,600", note: "5 ช่องทาง", pct: 86 },
  { label: "Engagement", value: "8.9%", note: "เฉลี่ยต่อโพสต์", pct: 72 },
  { label: "Leads", value: "34", note: "ลูกค้าจริง", pct: 68 },
  { label: "Followers", value: "12,450", note: "+11.5%", pct: 81 },
];

export const MOCK_SOURCE_HEALTH = [
  { name: "youtube", status: "OK", count: 24, checked: "2 นาทีที่แล้ว", note: "YouTube Data API" },
  { name: "gnews", status: "OK", count: 18, checked: "2 นาทีที่แล้ว", note: "Google News RSS" },
  { name: "tiktok", status: "OK", count: 12, checked: "5 นาทีที่แล้ว", note: "Playwright session" },
  { name: "fbads", status: "OK", count: 8, checked: "5 นาทีที่แล้ว", note: "Meta Ad Library" },
  { name: "ttads", status: "ช้า", count: 5, checked: "28 นาทีที่แล้ว", note: "รอ rate limit" },
];

export const MOCK_JOBS = [
  { id: "#128", status: "done", tone: "green", progress: "24/24", error: "—" },
  { id: "#127", status: "done", tone: "green", progress: "18/18", error: "—" },
  { id: "#126", status: "failed", tone: "red", progress: "6/20", error: "TikTok rate limit" },
  { id: "#125", status: "done", tone: "green", progress: "30/30", error: "—" },
  { id: "#124", status: "cancelled", tone: "yellow", progress: "4/12", error: "—" },
];

export const MOCK_IDEAS = [
  {
    title: "5 checklist Local SEO ที่ร้านไทยทำได้เอง",
    keyword: "Local SEO",
    format: "Carousel",
    owner: "Content",
    status: "Approved",
    due: "13 พ.ย.",
    tone: "green",
  },
  {
    title: "Line OA กับเว็บไซต์ เลือกอะไรก่อน",
    keyword: "LINE OA",
    format: "Reel",
    owner: "Video",
    status: "Draft",
    due: "14 พ.ย.",
    tone: "yellow",
  },
  {
    title: "ทำไมร้านค้าออนไลน์ควรมีเว็บของตัวเอง",
    keyword: "เว็บร้านค้า",
    format: "Blog",
    owner: "SEO",
    status: "Scheduled",
    due: "15 พ.ย.",
    tone: "blue",
  },
  {
    title: "3 สัญญาณว่าร้านควรยิงแอดแล้ว",
    keyword: "Facebook Ads",
    format: "Short",
    owner: "Ads",
    status: "Approved",
    due: "16 พ.ย.",
    tone: "green",
  },
  {
    title: "เคสลูกค้า: ลด no-show ด้วยระบบจอง",
    keyword: "ระบบจองคิว",
    format: "Case study",
    owner: "Account",
    status: "Draft",
    due: "17 พ.ย.",
    tone: "yellow",
  },
];

export const MOCK_LEADS = [
  {
    name: "คุณมายด์",
    source: "Facebook",
    owner: "Palm",
    value: "35,000",
    stage: "New",
    next: "โทรครั้งแรก",
  },
  {
    name: "Baan Cha",
    source: "TikTok",
    owner: "Palm",
    value: "18,000",
    stage: "New",
    next: "ส่งแพ็กเกจ",
  },
  { name: "K. Ton", source: "LINE", owner: "Fern", value: "12,000", stage: "New", next: "นัด demo" },
  {
    name: "Glow Clinic",
    source: "Facebook",
    owner: "Fern",
    value: "85,000",
    stage: "Talking",
    next: "รอใบเสนอราคา",
  },
  {
    name: "Nok Cafe",
    source: "TikTok",
    owner: "Palm",
    value: "24,000",
    stage: "Talking",
    next: "นัดถ่ายคลิป",
  },
  {
    name: "Siam Fitness",
    source: "Referral",
    owner: "Fern",
    value: "120,000",
    stage: "Quoted",
    next: "ติดตามผล 14 พ.ย.",
  },
  {
    name: "ITOPPLUS Case",
    source: "Facebook",
    owner: "Palm",
    value: "180,000",
    stage: "Won",
    next: "เริ่ม onboarding",
  },
  {
    name: "Cafe Amazon",
    source: "Facebook",
    owner: "Fern",
    value: "45,000",
    stage: "Won",
    next: "ส่งรายงานรอบแรก",
  },
];

export const MOCK_GOALS_DETAIL = [
  {
    name: "Reach",
    owner: "Content",
    target: "200,000",
    actual: "182,600",
    pct: 91,
    status: "On track",
    tone: "green",
  },
  {
    name: "Leads",
    owner: "Sales",
    target: "50",
    actual: "34",
    pct: 68,
    status: "At risk",
    tone: "yellow",
  },
  {
    name: "ROAS",
    owner: "Ads",
    target: "4.0x",
    actual: "4.2x",
    pct: 105,
    status: "Exceeded",
    tone: "green",
  },
  {
    name: "Followers",
    owner: "Content",
    target: "15,000",
    actual: "12,450",
    pct: 83,
    status: "On track",
    tone: "green",
  },
  {
    name: "Retention",
    owner: "Account",
    target: "95%",
    actual: "96%",
    pct: 100,
    status: "Exceeded",
    tone: "green",
  },
];

export const MOCK_REPORTS_HISTORY = [
  {
    name: "ITOPPLUS · พ.ย. 2026",
    period: "1–12 พ.ย.",
    owner: "Fern",
    status: "Ready",
    tone: "green",
  },
  {
    name: "ITOPPLUS · ต.ค. 2026",
    period: "1–31 ต.ค.",
    owner: "Fern",
    status: "Sent",
    tone: "blue",
  },
  {
    name: "Local Heroes · ต.ค. 2026",
    period: "1–31 ต.ค.",
    owner: "Palm",
    status: "Sent",
    tone: "blue",
  },
];

export const MOCK_COMP_SOV: [string, number][] = [
  ["ITOPPLUS", 38],
  ["Agency A", 22],
  ["Agency B", 17],
  ["Agency C", 16],
  ["DIY", 7],
];

export type MockViewData = {
  items: Item[];
  sources: string[];
  terms: [string, number][];
  totalScore: number;
  termTotal: number;
};
