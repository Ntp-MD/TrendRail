"use client";

import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import type { BusinessProfile } from "@/lib/ai/contracts";
import type { Lang } from "@/lib/i18n";
import {
  type BriefSnapshot,
  decodeHtmlText,
  isSafeQuickLinkUrl,
  MONITOR_SOURCES,
  type PersonaReadiness,
  type RailQuickLinkCard,
  type SourceCheck,
  type TodoPriority,
  type TodoStatus,
  type WorkspaceTodo,
} from "@/lib/lead/contracts";
import type { RailConversationHistory } from "@/lib/lead/store";
import { formatDate } from "@/lib/format-date";
import { buildClientPageContext, type RailPlatformToolRun } from "@/lib/rail/contracts";

type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  quickLinks?: RailQuickLinkCard[];
  toolRuns?: RailPlatformToolRun[];
  actionNote?: string;
  isError?: boolean;
  retryPrompt?: string;
};

type ChatQuota = { used: number; limit: number; remaining: number };

type LeadChatResponse = {
  ok?: boolean;
  reply?: string;
  detailTh?: string;
  detailEn?: string;
  quickLinks?: RailQuickLinkCard[];
  toolRuns?: RailPlatformToolRun[];
  dashboardEffects?: string[];
  brief?: BriefSnapshot | null;
  todos?: WorkspaceTodo[];
  personaReadiness?: PersonaReadiness;
  chatQuota?: ChatQuota | null;
};

async function readJsonResponse<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export type LeadStudioProps = {
  lang: Lang;
  supportAvailable: boolean;
  workspaceName: string | null;
  profile: BusinessProfile | null;
  personaReadiness: PersonaReadiness;
  initialBrief: BriefSnapshot | null;
  initialTodos: WorkspaceTodo[];
  initialHistory: RailConversationHistory;
  canWrite: boolean;
  chatQuotaLabel: string;
  cronQuotaLabel: string;
};

type Point = { x: number; y: number };

const RAILY_INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]\n]+\]\([^)\s]+\))/g;
const RAILY_TABLE_DELIMITER_CELL = /^:?-{3,}:?$/;

function isSafeRailyHref(raw: string): boolean {
  const href = raw.trim();
  if (!href) return false;
  if (/^(?:javascript|data):/i.test(href)) return false;
  if (href.includes("\\")) return false;
  if (href.startsWith("//")) return false;
  return href.startsWith("/") || /^https?:\/\//i.test(href);
}

function splitRailyTableRow(line: string): string[] | null {
  if (line.length < 2 || !line.startsWith("|") || !line.endsWith("|")) return null;
  return line
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

function isRailyTableDelimiter(line: string, cellCount: number): boolean {
  const cells = splitRailyTableRow(line);
  return (
    cells !== null &&
    cells.length === cellCount &&
    cells.every((cell) => RAILY_TABLE_DELIMITER_CELL.test(cell))
  );
}

function renderRailyInline(text: string, keyPrefix: string): ReactNode[] {
  return text
    .split(RAILY_INLINE)
    .filter((part) => part.length > 0)
    .map((part, index) => {
      if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
        // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
        return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>;
      }
      if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
        // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
        return <code key={`${keyPrefix}-${index}`}>{part.slice(1, -1)}</code>;
      }
      const link = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(part);
      const href = link?.[2]?.trim();
      if (link && href && isSafeRailyHref(href)) {
        if (/^https?:\/\//i.test(href)) {
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
            <a
              key={`${keyPrefix}-${index}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="lead-md-link"
            >
              {link[1]}
            </a>
          );
        }
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
          <a key={`${keyPrefix}-${index}`} href={href} className="lead-md-link">
            {link[1]}
          </a>
        );
      }
      return part;
    });
}

function RailyMarkdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let listOrdered: boolean | null = null;
  let listItems: string[] = [];

  function flushParagraph() {
    const value = paragraph.join(" ").trim();
    paragraph = [];
    if (!value) return;
    blocks.push(
      <p key={`p-${blocks.length}`}>{renderRailyInline(value, `p-${blocks.length}`)}</p>,
    );
  }

  function flushList() {
    if (listOrdered === null || listItems.length === 0) {
      listOrdered = null;
      listItems = [];
      return;
    }
    const ordered = listOrdered;
    const items = listItems;
    const List = ordered ? "ol" : "ul";
    listOrdered = null;
    listItems = [];
    blocks.push(
      <List key={`list-${blocks.length}`}>
        {items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
          <li key={`item-${index}`}>{renderRailyInline(item, `item-${index}`)}</li>
        ))}
      </List>,
    );
  }

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push(
        <p key={`heading-${blocks.length}`} className="lead-md-heading">
          {renderRailyInline(heading[2]!, `heading-${blocks.length}`)}
        </p>,
      );
      continue;
    }
    if (/^(?:-{3,}|\*{3,})$/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push(<hr key={`hr-${blocks.length}`} className="lead-md-hr" />);
      continue;
    }
    const header = splitRailyTableRow(line);
    if (header) {
      const delimiterLine = (lines[index + 1] ?? "").trim();
      if (isRailyTableDelimiter(delimiterLine, header.length)) {
        flushParagraph();
        flushList();
        const rows: string[][] = [];
        let next = index + 2;
        for (; next < lines.length; next += 1) {
          const cells = splitRailyTableRow(lines[next]!.trim());
          if (!cells) break;
          rows.push(cells);
        }
        blocks.push(
          <div key={`table-${blocks.length}`} className="lead-md-table">
            <table>
              <thead>
                <tr>
                  {header.map((cell, cellIndex) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
                    <th key={`th-${cellIndex}`} scope="col">
                      {renderRailyInline(cell, `th-${cellIndex}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
                  <tr key={`tr-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: static Markdown rendering, content never reorders
                      <td key={`td-${cellIndex}`}>
                        {renderRailyInline(cell, `td-${rowIndex}-${cellIndex}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        index = next - 1;
        continue;
      }
    }
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    if (bullet) {
      flushParagraph();
      if (listOrdered !== false) {
        flushList();
        listOrdered = false;
      }
      listItems.push(bullet[1]!);
      continue;
    }
    const ordered = /^\d+\.\s+(.+)$/.exec(line);
    if (ordered) {
      flushParagraph();
      if (listOrdered !== true) {
        flushList();
        listOrdered = true;
      }
      listItems.push(ordered[1]!);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();

  return <>{blocks}</>;
}

function EvidenceLinks({ urls, lang }: { urls?: string[]; lang: Lang }) {
  const sources = [...new Set(urls?.filter(isSafeQuickLinkUrl))];
  if (!sources.length) return null;
  return (
    <div className="action-row">
      {sources.map((url, index) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm"
        >
          {lang === "th" ? "หลักฐาน" : "Source"} {index + 1} · {new URL(url).hostname}
        </a>
      ))}
    </div>
  );
}

const SVG_W = 720;
const SVG_H = 124;
const sourceStatusLabels: Record<SourceCheck, Record<Lang, string>> = {
  ok_with_items: { th: "พบรายการ", en: "found items" },
  ok_empty: { th: "ตรวจแล้ว ไม่พบรายการ", en: "checked, no matches" },
  degraded_partial: { th: "ตรวจได้บางส่วน", en: "partially checked" },
  blocked_or_error: { th: "ยืนยันผลไม่ได้", en: "could not verify" },
  skipped_unconfigured: { th: "ยังไม่มีคำค้น", en: "no search terms" },
};
const QUICK_PROMPTS = {
  th: ["สรุปความเคลื่อนไหวคู่แข่งสัปดาห์นี้", "ช่วงนี้ควรทำอะไรก่อนดี", "ขอ Quick Link เช็กแอดคู่แข่ง"],
  en: [
    "Summarize competitor moves this week",
    "What should we focus on next?",
    "Show Quick Links for ad channels",
  ],
} as const;

const CHAT_EXAMPLES = {
  th: [
    {
      prompt: "วิเคราะห์หลักฐานใน Live Brief",
      reply:
        "ป้ายตัวอย่างวันที่ 3 ธ.ค. เพิ่มเวลารับกาแฟสั่งล่วงหน้า 07.00–09.00 น. เรายังไม่รู้ว่ามีคนใช้บริการกี่คน ลองนับจำนวนคนที่ออกจากคิวเช้าของร้านเราก่อนตัดสินใจทำตาม",
    },
    {
      prompt: "เสนอไอเดียคอนเทนต์จาก Live Brief",
      reply:
        "ลองโพสต์ถามลูกค้าว่าก่อนไปทำงานอยากรับกาแฟกี่โมง ใช้คำตอบเลือกช่วงทดลองรับออร์เดอร์ โดยดูแยกว่าคนที่ตอบสนใจกลับมาสั่งจริงกี่คน",
    },
    {
      prompt: "ร่างแผนคอนเทนต์สัปดาห์หน้า",
      reply:
        "แผนตัวอย่าง: วันจันทร์โพสต์แนะนำข้อเสนอ วันพุธตอบคำถามที่พบบ่อย วันศุกร์ทบทวนคำถามที่ลูกค้าส่งมา แล้วใช้เลือกหัวข้อสัปดาห์ถัดไป",
    },
  ],
  en: [
    {
      prompt: "Analyze the evidence in my Live Brief",
      reply:
        "The sample café added a 7–9 a.m. pickup window on December 3. Order volume is still unknown. Count how often someone leaves your morning queue before deciding whether to try advance orders.",
    },
    {
      prompt: "Suggest content ideas from my Live Brief",
      reply:
        "Ask regulars what time they would collect coffee on their way to work. Use their replies to choose a pilot window and count how many actually order.",
    },
    {
      prompt: "Draft next week’s content plan",
      reply:
        "Sample plan: introduce the offer on Monday, answer a common question on Wednesday, and review customer questions on Friday to pick next week’s topic.",
    },
  ],
} as const;

const HORIZON_COPY: Record<
  "now" | "this_week" | "watch",
  { th: string; en: string; pill: string }
> = {
  now: { th: "ทำตอนนี้", en: "Now", pill: "pill pill-green lead-sug-badge" },
  this_week: { th: "สัปดาห์นี้", en: "This week", pill: "pill pill-yellow lead-sug-badge" },
  watch: { th: "จับตาต่อ", en: "Watch", pill: "pill pill-gray lead-sug-badge" },
};

const PRIORITY_COPY: Record<TodoPriority, { th: string; en: string; pill: string }> = {
  high: { th: "สูง", en: "High", pill: "pill pill-red" },
  medium: { th: "กลาง", en: "Medium", pill: "pill pill-yellow" },
  low: { th: "ต่ำ", en: "Low", pill: "pill pill-gray" },
};

function computeSeriesPoints(
  values: number[],
  width: number,
  height: number,
  sharedMax: number,
  padLeft = 36,
): Point[] {
  if (values.length === 0) return [];
  const max = Math.max(1, sharedMax);
  const padRight = 18;
  const padY = 16;
  const usableW = width - padLeft - padRight;
  const usableH = height - padY * 2;
  return values.map((val, idx) => ({
    x: Number(
      (values.length === 1
        ? padLeft + usableW / 2
        : padLeft + (idx / (values.length - 1)) * usableW
      ).toFixed(1),
    ),
    y: Number((padY + usableH - (Math.max(0, val) / max) * usableH).toFixed(1)),
  }));
}

function formatPolyline(points: Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(" ");
}

function formatAreaPolygon(points: Point[], baselineY: number): string {
  if (points.length === 0) return "";
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${first.x},${baselineY} ${formatPolyline(points)} ${last.x},${baselineY}`;
}

export function LeadStudio({
  lang,
  supportAvailable,
  workspaceName,
  profile,
  personaReadiness,
  initialBrief,
  initialTodos,
  initialHistory,
  canWrite,
  chatQuotaLabel,
  cronQuotaLabel,
}: LeadStudioProps) {
  const th = lang === "th";
  const chatRef = useRef<HTMLDivElement>(null);
  const [readiness, setReadiness] = useState<PersonaReadiness>(personaReadiness);
  const [chatQuota, setChatQuota] = useState<ChatQuota | null>(null);
  const [activeMode, setActiveMode] = useState<"onboarding" | "lead">(
    personaReadiness === "ready" ? "lead" : "onboarding",
  );
  const [brief, setBrief] = useState<BriefSnapshot | null>(initialBrief);
  const [todos, setTodos] = useState<WorkspaceTodo[]>(initialTodos);
  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    if (initialHistory.messages.length > 0) {
      return initialHistory.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        quickLinks: Array.isArray(m.payload?.quickLinks) ? m.payload.quickLinks : undefined,
        toolRuns: Array.isArray(m.payload?.toolRuns)
          ? (m.payload.toolRuns as RailPlatformToolRun[])
          : undefined,
      }));
    }
    return [
      {
        id: "raily-welcome",
        role: "assistant",
        content: th
          ? personaReadiness === "ready"
            ? `สวัสดีครับ ทีมมาร์เก็ตติ้งของ ${profile?.business_name || workspaceName || "คุณ"} พร้อมช่วยคิดกลยุทธ์ ค้นสัญญาณตลาด และอัปเดตแดชบอร์ดแล้ว ถามหรือสั่งงานในแชตนี้ได้เลย`
            : "สวัสดีครับ ผม Raily ผู้ช่วยธุรกิจของคุณ คุยปรึกษา ค้นตลาด หรือสั่งอัปเดตแดชบอร์ดได้ทันที หรือจะกรอก Business Persona ด้านบนเพื่อให้เข้าใจธุรกิจคุณลึกขึ้นก็ได้ครับ"
          : personaReadiness === "ready"
            ? `Hi! Your marketing brief for ${profile?.business_name || workspaceName || "your business"} is ready. Ask anything, discuss strategy, or let me collect fresh signals and update your dashboard.`
            : "Hi! I am Raily, your AI business partner. Ask anything, brainstorm ideas, or run market lookups right away. You can also save your Business Persona above anytime.",
        quickLinks: initialHistory.quickLinks.length ? initialHistory.quickLinks : undefined,
      },
    ];
  });

  // Onboarding Persona form state inside Raily chat
  const [bizName, setBizName] = useState(profile?.business_name || workspaceName || "");
  const [products, setProducts] = useState(profile?.products || "");
  const [audience, setAudience] = useState(profile?.audience || "");
  const [competitors, setCompetitors] = useState(profile?.competitors || "");
  const [goals, setGoals] = useState(profile?.goals || "");
  const [websiteUrl, setWebsiteUrl] = useState(profile?.website_url || "");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [todoError, setTodoError] = useState<string | null>(null);
  const [confirmedTodoId, setConfirmedTodoId] = useState<string | null>(null);
  const todoPulseTimer = useRef<number | null>(null);

  async function copyReply(msgId: string, text: string) {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 2000);
    } catch {
      setCopiedMsgId(null);
    }
  }

  function quoteFollowUp(text: string) {
    const snippet = text.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!snippet) return;
    setInput((prev) => (prev.trim() ? prev : `${th ? "เรื่องนี้" : "About this"}: "${snippet}" `));
  }

  const msgListRef = useRef<HTMLDivElement | null>(null);
  const didMountMsgs = useRef(false);

  function openChatPopover() {
    const el = chatRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    if (!el.matches(":popover-open")) el.showPopover();
  }

  useEffect(() => {
    if (!didMountMsgs.current) {
      didMountMsgs.current = true;
      return;
    }
    const el = msgListRef.current;
    const latest = messages[messages.length - 1];
    if (!el || latest?.role !== "assistant") return;
    if (!chatRef.current?.matches(":popover-open")) return;
    const nodes = el.querySelectorAll<HTMLElement>('[data-msg-role="assistant"]');
    const node = nodes[nodes.length - 1];
    if (!node) return;
    el.scrollTop = Math.max(0, node.offsetTop - 12);
  }, [messages]);

  useEffect(() => {
    const openChat = () => openChatPopover();
    const showChat = () => {
      if (window.location.hash === "#raily") openChat();
    };
    showChat();
    window.addEventListener("hashchange", showChat);
    window.addEventListener("raily:open", openChat);
    // First visit of the day opens the assistant once, so the morning brief has a
    // place to be asked about without the owner hunting for the button.
    const today = new Date().toISOString().slice(0, 10);
    const key = "trendrail:raily-autoopen";
    let lastOpened = "";
    try {
      lastOpened = window.localStorage.getItem(key) ?? "";
    } catch {
      lastOpened = "";
    }
    if (lastOpened !== today) {
      if (window.matchMedia("(min-width: 1024px)").matches) openChat();
      try {
        window.localStorage.setItem(key, today);
      } catch {
        /* private mode: still opens, just repeats next load */
      }
    }
    return () => {
      window.removeEventListener("hashchange", showChat);
      window.removeEventListener("raily:open", openChat);
    };
  }, []);

  async function sendChat(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    openChatPopover();
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    try {
      const pageContext =
        typeof window !== "undefined"
          ? buildClientPageContext(window.location.pathname, window.location.search)
          : { path: "/live" };
      const res = await fetch("/api/lead/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          lang,
          history: messages.slice(-12).map((m) => ({ role: m.role, content: m.content })),
          pageContext,
        }),
      });
      const json = await readJsonResponse<LeadChatResponse>(res);
      if (json?.chatQuota) setChatQuota(json.chatQuota);
      if (!res.ok || !json || json.ok === false) {
        const detail = th ? json?.detailTh : json?.detailEn;
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              detail?.trim() ||
              (th
                ? "Raily ตอบกลับไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
                : "Raily could not complete that request. Please try again."),
            isError: true,
            retryPrompt: trimmed,
          },
        ]);
        return;
      }
      const replyText =
        json.reply ||
        (th ? json.detailTh : json.detailEn) ||
        (th
          ? "รับทราบครับ ลองดูรายละเอียดบนบอร์ดฝั่งขวาหรือกด Quick Link ได้เลย"
          : "Got it. Check the Live Brief or Quick Links below.");
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: replyText,
          quickLinks: json.quickLinks,
          toolRuns:
            Array.isArray(json.toolRuns) && json.toolRuns.length ? json.toolRuns : undefined,
        },
      ]);
      if (json.brief) setBrief(json.brief);
      if (Array.isArray(json.todos)) setTodos(json.todos);
      if (json.personaReadiness) {
        setReadiness(json.personaReadiness);
        if (json.personaReadiness === "ready") setActiveMode("lead");
      }
      if (
        Array.isArray(json.dashboardEffects) &&
        json.dashboardEffects.length > 0 &&
        typeof window !== "undefined"
      ) {
        window.dispatchEvent(new Event("trendrail:dashboard-refresh"));
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: th
            ? "เชื่อมต่อแชตไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
            : "Could not reach Raily right now. Check your connection and try again.",
          isError: true,
          retryPrompt: trimmed,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function submitPersonaSetup() {
    if (busy) return;
    const cleanProducts = products.trim();
    const cleanAudience = audience.trim();
    if (!cleanProducts || !cleanAudience) return;
    setSetupError(null);
    setBusy(true);
    try {
      const keyBase = `onb-${Date.now()}`;
      const upsertRes = await fetch("/api/lead/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang,
          writeAction: {
            version: "raily-write-v1",
            idempotencyKey: `${keyBase}-persona`,
            action: "upsert_business_persona",
            payload: {
              business_name: bizName.trim(),
              products: cleanProducts,
              audience: cleanAudience,
              competitors: competitors.trim(),
              goals:
                goals.trim() || (th ? "จับโอกาสตลาดและคู่แข่ง" : "Track market & competitor moves"),
              website_url: websiteUrl.trim() || null,
              persona_status: "confirmed",
            },
          },
        }),
      });
      if (!upsertRes.ok) {
        setSetupError(
          th
            ? "บันทึก Business Persona ไม่สำเร็จ ตรวจสอบข้อมูลแล้วลองกดยืนยันอีกครั้ง"
            : "Could not save your Business Persona. Review the fields and try again.",
        );
        return;
      }
      const monRes = await fetch("/api/lead/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang,
          writeAction: {
            version: "raily-write-v1",
            idempotencyKey: `${keyBase}-monitor`,
            action: "trigger_initial_monitor",
            payload: { topics: [cleanProducts, competitors.trim()].filter(Boolean) },
          },
        }),
      });
      const monJson = await readJsonResponse<{
        brief?: BriefSnapshot | null;
        todos?: WorkspaceTodo[];
      }>(monRes);
      if (!monRes.ok || !monJson) {
        setSetupError(
          th
            ? "บันทึก Business Persona แล้ว แต่เริ่ม Monitor รอบแรกไม่สำเร็จ ลองยืนยันอีกครั้ง"
            : "Business Persona saved, but the first monitor could not start. Try confirming again.",
        );
        return;
      }
      setReadiness("ready");
      setActiveMode("lead");
      if (monJson.brief) setBrief(monJson.brief);
      if (Array.isArray(monJson.todos)) setTodos(monJson.todos);
      setMessages((prev) => [
        ...prev,
        {
          id: `onb-done-${Date.now()}`,
          role: "assistant",
          content: th
            ? "ตั้งค่า Business Persona และดึงสัญญาณชุดแรกขึ้น Live Brief เรียบร้อยครับ!"
            : "Business Persona saved and your first Live Brief is ready!",
          actionNote: th ? "ยืนยัน Persona แล้ว" : "Persona confirmed",
        },
      ]);
    } catch {
      setSetupError(
        th
          ? "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง"
          : "Network error while saving Persona. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleTodo(todoId: string, nextStatus: TodoStatus) {
    const previousStatus = todos.find((item) => item.id === todoId)?.status;
    setTodoError(null);
    if (nextStatus === "done") {
      if (todoPulseTimer.current) window.clearTimeout(todoPulseTimer.current);
      setConfirmedTodoId(todoId);
      todoPulseTimer.current = window.setTimeout(() => {
        setConfirmedTodoId((prev) => (prev === todoId ? null : prev));
      }, 320);
    }
    setTodos((prev) =>
      prev.map((item) => (item.id === todoId ? { ...item, status: nextStatus } : item)),
    );
    if (!canWrite) return;
    try {
      const res = await fetch("/api/lead/todos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ todoId, status: nextStatus }),
      });
      if (!res.ok) throw new Error("Todo update failed");
    } catch {
      if (previousStatus) {
        setTodos((prev) =>
          prev.map((item) => (item.id === todoId ? { ...item, status: previousStatus } : item)),
        );
      }
      setTodoError(
        th
          ? "อัปเดตสถานะรายการงานไม่สำเร็จ และย้อนกลับแล้ว ลองใหม่อีกครั้ง"
          : "Could not update this To-do. Your change was rolled back. Try again.",
      );
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendChat(input);
  }

  function handlePersonaSubmit(e: FormEvent) {
    e.preventDefault();
    void submitPersonaSetup();
  }

  const receipt = brief?.scanReceipt;
  const trend = brief?.trendSeries ?? [];
  const chart = useMemo(() => {
    const sharedMax = Math.max(
      1,
      ...trend.map((p) => Math.max(p.marketSignals, p.competitorSignals)),
    );
    const mPts = computeSeriesPoints(
      trend.map((p) => p.marketSignals),
      SVG_W,
      SVG_H,
      sharedMax,
    );
    const cPts = computeSeriesPoints(
      trend.map((p) => p.competitorSignals),
      SVG_W,
      SVG_H,
      sharedMax,
    );
    return {
      sharedMax,
      midVal: sharedMax % 2 === 0 ? sharedMax / 2 : null,
      marketPoints: formatPolyline(mPts),
      marketArea: formatAreaPolygon(mPts, SVG_H - 16),
      compPoints: formatPolyline(cPts),
      lastMarket: mPts[mPts.length - 1] ?? null,
      lastComp: cPts[cPts.length - 1] ?? null,
    };
  }, [trend]);

  const prompts = [...QUICK_PROMPTS[lang], ...CHAT_EXAMPLES[lang].map((example) => example.prompt)];
  const canSubmitSetup = products.trim().length > 0 && audience.trim().length > 0;
  const chatQuotaText = chatQuota
    ? th
      ? `แชต ${chatQuota.used}/${chatQuota.limit} · เหลือ ${chatQuota.remaining}`
      : `Chat ${chatQuota.used}/${chatQuota.limit} · ${chatQuota.remaining} left`
    : chatQuotaLabel;

  return (
    <section className="lead-studio" aria-label="Live Brief">
      <div
        ref={chatRef}
        id="raily"
        popover="auto"
        onToggle={(event) => {
          if (event.newState === "open") event.currentTarget.focus({ preventScroll: true });
        }}
        role="dialog"
        aria-labelledby="lead-chat-title"
        className="rail-panel lead-chat-pane"
        tabIndex={-1}
      >
        <header className="rail-head">
          <h2 id="lead-chat-title" className="rail-head-title">
            Raily
          </h2>
          {supportAvailable && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                chatRef.current?.hidePopover();
                window.dispatchEvent(new Event("raily:support"));
              }}
            >
              {th ? "วิธีใช้ TrendRail" : "Product help"}
            </button>
          )}
          <button
            type="button"
            className="rail-icon-btn"
            popoverTarget="raily"
            popoverTargetAction="hide"
            aria-label={th ? "ย่อแชต" : "Minimize chat"}
          >
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="M3 8h10" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div ref={msgListRef} className="lead-chat-scroll">
          <div className="card-head">
            <div className="cluster cluster-sm">
              <h3>{th ? "ผู้ช่วยธุรกิจ" : "Business Lead"}</h3>
              <span
                className={activeMode === "onboarding" ? "pill pill-yellow" : "pill pill-green"}
              >
                {activeMode === "onboarding"
                  ? th
                    ? "ตั้งค่า Persona"
                    : "Persona Setup"
                  : th
                    ? "พร้อมทำงาน"
                    : "Active Lead"}
              </span>
            </div>
          </div>

          {activeMode === "onboarding" ? (
            <form className="lead-onboard-box" onSubmit={handlePersonaSubmit}>
              <h4>
                {th
                  ? "ปั้น Business Persona ให้ Raily รู้จักธุรกิจคุณ"
                  : "Set up your Business Persona with Raily"}
              </h4>
              <div className="field-stack lead-step-list">
                <section className="lead-step-group" aria-labelledby="lead-step-1">
                  <p id="lead-step-1" className="lead-step-legend">
                    {th ? "1. ชื่อร้าน / แบรนด์ และสินค้าหลัก" : "1. Brand & core products"}
                  </p>
                  <div className="lead-input-grid">
                    <div className="field-stack">
                      <label htmlFor="lead-biz-name" className="lead-input-label">
                        {th ? "ชื่อแบรนด์" : "Brand name"}
                      </label>
                      <input
                        id="lead-biz-name"
                        name="business_name"
                        type="text"
                        autoComplete="off"
                        value={bizName}
                        onChange={(e) => setBizName(e.target.value)}
                        placeholder={th ? "เช่น ITOPPLUS…" : "e.g. ITOPPLUS…"}
                      />
                    </div>
                    <div className="field-stack">
                      <label htmlFor="lead-website-url" className="lead-input-label">
                        {th ? "เว็บไซต์ (ถ้ามี)" : "Website URL (optional)"}
                      </label>
                      <input
                        id="lead-website-url"
                        name="website_url"
                        type="url"
                        autoComplete="off"
                        spellCheck={false}
                        value={websiteUrl}
                        onChange={(e) => setWebsiteUrl(e.target.value)}
                        placeholder="https://example.com…"
                      />
                    </div>
                  </div>
                  <div className="field-stack">
                    <label htmlFor="lead-products" className="lead-input-label">
                      {th ? "สินค้า / บริการหลัก *" : "Core products or services *"}
                    </label>
                    <input
                      id="lead-products"
                      name="products"
                      type="text"
                      required
                      autoComplete="off"
                      value={products}
                      onChange={(e) => setProducts(e.target.value)}
                      placeholder={th ? "ขายอะไรหรือให้บริการอะไร…" : "What do you sell…"}
                    />
                  </div>
                </section>

                <section className="lead-step-group" aria-labelledby="lead-step-2">
                  <p id="lead-step-2" className="lead-step-legend">
                    {th ? "2. กลุ่มลูกค้า และคู่แข่งที่อยากจับตา" : "2. Target audience & competitors"}
                  </p>
                  <div className="lead-input-grid">
                    <div className="field-stack">
                      <label htmlFor="lead-audience" className="lead-input-label">
                        {th ? "กลุ่มลูกค้าเป้าหมาย *" : "Target customers *"}
                      </label>
                      <input
                        id="lead-audience"
                        name="audience"
                        type="text"
                        required
                        autoComplete="off"
                        value={audience}
                        onChange={(e) => setAudience(e.target.value)}
                        placeholder={th ? "เช่น เจ้าของธุรกิจ SME…" : "e.g. Thai SME owners…"}
                      />
                    </div>
                    <div className="field-stack">
                      <label htmlFor="lead-competitors" className="lead-input-label">
                        {th ? "ชื่อคู่แข่ง (คั่นด้วย ,)" : "Competitors (comma separated)"}
                      </label>
                      <input
                        id="lead-competitors"
                        name="competitors"
                        type="text"
                        autoComplete="off"
                        value={competitors}
                        onChange={(e) => setCompetitors(e.target.value)}
                        placeholder={th ? "เช่น แบรนด์ A, แบรนด์ B…" : "e.g. Brand A, Brand B…"}
                      />
                    </div>
                  </div>
                </section>

                <section className="lead-step-group" aria-labelledby="lead-step-3">
                  <p id="lead-step-3" className="lead-step-legend">
                    {th ? "3. โจทย์ธุรกิจเร่งด่วนช่วงนี้" : "3. Top business question right now"}
                  </p>
                  <div className="field-stack">
                    <label htmlFor="lead-goals" className="lead-input-label">
                      {th ? "สิ่งที่อยากรู้หรือวัดผลก่อน" : "Primary goal or priority"}
                    </label>
                    <input
                      id="lead-goals"
                      name="goals"
                      type="text"
                      autoComplete="off"
                      value={goals}
                      onChange={(e) => setGoals(e.target.value)}
                      placeholder={
                        th ? "เช่น เทียบโปรคู่แข่ง / หาลูกค้าใหม่…" : "e.g. Compare competitor promos…"
                      }
                    />
                  </div>
                </section>
              </div>

              {setupError ? (
                <p className="notice notice-error" role="alert">
                  {setupError}
                </p>
              ) : null}

              <div className="action-row">
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  aria-busy={busy}
                  disabled={busy || !canSubmitSetup || !canWrite}
                >
                  {busy
                    ? th
                      ? "กำลังสร้าง Brief แรก…"
                      : "Building brief…"
                    : th
                      ? "ยืนยัน Business Persona & เริ่ม Monitor"
                      : "Confirm Persona & Start Monitor"}
                </button>
                {!canSubmitSetup ? (
                  <span className="chart-note chart-note-wrap">
                    {th
                      ? "กรอกสินค้า/บริการ และกลุ่มลูกค้าเพื่อเปิดใช้งาน"
                      : "Enter products and target customers to continue."}
                  </span>
                ) : null}
              </div>
            </form>
          ) : null}

          <div className="lead-msg-list" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={msg.role === "user" ? "lead-msg lead-msg-user" : "lead-msg lead-msg-ai"}
                data-msg-role={msg.role}
              >
                {msg.role === "assistant" ? (
                  <div className="lead-md">
                    <RailyMarkdown text={msg.content} />
                  </div>
                ) : (
                  <p>{msg.content}</p>
                )}
                {msg.role === "assistant" && msg.content && !busy && !msg.isError ? (
                  <div className="action-row">
                    <button
                      type="button"
                      className={
                        copiedMsgId === msg.id
                          ? "btn btn-ghost btn-sm is-confirmed"
                          : "btn btn-ghost btn-sm"
                      }
                      aria-label={
                        copiedMsgId === msg.id
                          ? th
                            ? "คัดลอกแล้ว"
                            : "Copied"
                          : th
                            ? "คัดลอกคำตอบ Raily"
                            : "Copy Raily reply"
                      }
                      onClick={() => void copyReply(msg.id, msg.content)}
                    >
                      <span className="icon-swap" data-state={copiedMsgId === msg.id ? "on" : "off"} aria-hidden="true">
                        <svg
                          className="icon-a"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          aria-hidden="true"
                        >
                          <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                        </svg>
                        <svg
                          className="icon-b"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          aria-hidden="true"
                        >
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      </span>
                      <span>
                        {copiedMsgId === msg.id
                          ? th
                            ? "คัดลอกแล้ว"
                            : "Copied"
                          : th
                            ? "คัดลอกคำตอบ"
                            : "Copy reply"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={th ? "ถามต่อเรื่องนี้กับ Raily" : "Ask Raily a follow-up on this"}
                      onClick={() => quoteFollowUp(msg.content)}
                    >
                      {th ? "ถามต่อ" : "Follow up"}
                    </button>
                  </div>
                ) : null}
                {msg.role === "assistant" && msg.isError ? (
                  <div className="action-row">
                    <button
                      type="button"
                      className="lead-retry-btn"
                      disabled={busy}
                      onClick={() => void sendChat(msg.retryPrompt ?? msg.content)}
                    >
                      {th ? "ลองใหม่" : "Retry"}
                    </button>
                  </div>
                ) : null}
                {msg.actionNote ? <span className="pill pill-green">{msg.actionNote}</span> : null}
                {msg.toolRuns?.length ? (
                  <div className="lead-qlink-list">
                    {msg.toolRuns.map((run, runIndex) =>
                      run.href ? (
                        <a
                          key={`${msg.id}-tool-${runIndex}-${run.tool}-${run.href}`}
                          href={run.href}
                          className="lead-qlink-card"
                        >
                          <span className="lead-qlink-copy">
                            <strong>{th ? run.titleTh : run.titleEn}</strong>
                            <span className="lead-qlink-reason">
                              {th ? run.summaryTh : run.summaryEn}
                            </span>
                          </span>
                          <span className="lead-qlink-cta">
                            <span className={run.ok ? "pill pill-green" : "pill pill-yellow"}>
                              {run.ok ? (th ? "สำเร็จ" : "Done") : th ? "ไม่สำเร็จ" : "Failed"}
                            </span>
                          </span>
                        </a>
                      ) : (
                        <div
                          key={`${msg.id}-tool-${runIndex}-${run.tool}-${run.summaryEn}`}
                          className="lead-qlink-card"
                        >
                          <span className="lead-qlink-copy">
                            <strong>{th ? run.titleTh : run.titleEn}</strong>
                            <span className="lead-qlink-reason">
                              {th ? run.summaryTh : run.summaryEn}
                            </span>
                          </span>
                          <span className="lead-qlink-cta">
                            <span className={run.ok ? "pill pill-green" : "pill pill-yellow"}>
                              {run.ok ? (th ? "สำเร็จ" : "Done") : th ? "ไม่สำเร็จ" : "Failed"}
                            </span>
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                ) : null}
                {msg.quickLinks?.length ? (
                  <div className="lead-qlink-list">
                    {msg.quickLinks.map((ql, qlIndex) => (
                      <a
                        key={`${msg.id}-ql-${qlIndex}-${ql.id}`}
                        href={ql.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="lead-qlink-card"
                      >
                        <span className="lead-qlink-copy">
                          <strong>{th ? ql.labelTh : ql.labelEn}</strong>
                          <span className="lead-qlink-reason">
                            {th ? ql.reasonTh : ql.reasonEn}
                          </span>
                        </span>
                        <span className="lead-qlink-cta">
                          <span className="pill pill-gray">
                            {ql.requiresAuth
                              ? th
                                ? "เปิดดู (ต้องล็อกอิน)"
                                : "Open (Auth)"
                              : th
                                ? "เปิดลิงก์"
                                : "Open link"}
                          </span>
                          <svg
                            viewBox="0 0 16 16"
                            width="14"
                            height="14"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            aria-hidden="true"
                          >
                            <path
                              d="M6 3h7v7M13 3L6 10"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {busy ? (
              <div className="lead-msg lead-msg-ai lead-msg-pending" aria-live="polite">
                <p>{th ? "Raily กำลังวิเคราะห์…" : "Raily is analyzing…"}</p>
              </div>
            ) : null}
          </div>

          <div className="lead-prompts">
            {prompts.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                disabled={busy}
                onClick={() => void sendChat(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <form className="lead-chat-form" onSubmit={handleFormSubmit}>
          <label htmlFor="lead-chat-input" className="visually-hidden">
            {th ? "พิมพ์ถาม Raily" : "Ask Raily"}
          </label>
          <textarea
            id="lead-chat-input"
            name="prompt"
            rows={1}
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing
              ) {
                return;
              }
              event.preventDefault();
              void sendChat(input);
            }}
            maxLength={2000}
            enterKeyHint="send"
            placeholder={th ? "ถาม Raily…" : "Ask Raily…"}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            aria-busy={busy}
            disabled={busy || !input.trim()}
          >
            {busy ? (th ? "กำลังคิด…" : "Thinking…") : th ? "ส่ง" : "Send"}
          </button>
        </form>
      </div>

      <div className="lead-brief-pane" id="lead-brief-pane">
        <div className="lead-persona-strip">
          <div className="lead-persona-main">
            <span className={readiness === "ready" ? "pill pill-green" : "pill pill-yellow"}>
              {readiness === "ready"
                ? th
                  ? "Business Persona พร้อม"
                  : "Persona active"
                : th
                  ? "รอตั้งค่า Persona"
                  : "Persona pending"}
            </span>
            <strong>{bizName || profile?.business_name || workspaceName || "TrendRail"}</strong>
            <span className="chart-note lead-persona-desc">
              {products ||
                profile?.products ||
                (th ? "ยังไม่ได้ระบุสินค้า/บริการ" : "Products not set yet")}
            </span>
          </div>
        </div>

        {activeMode === "onboarding" ? (
          <div className="lead-onboard-preview">
            <div className="card-head">
              <h3>
                {th ? "กำลังเตรียม Live Brief ชุดแรกสำหรับธุรกิจคุณ" : "Preparing your first Live Brief"}
              </h3>
              <span className="pill pill-yellow">{th ? "รอข้อมูล 3 ข้อ" : "Awaiting setup"}</span>
            </div>
            <p className="chart-note chart-note-wrap">
              {th
                ? "ตอบคำถาม 3 ข้อในแชต Raily แล้วระบบจะดึงข่าวคู่แข่ง กราฟตลาด และจัด Suggestion + To-do ชุดแรกมาแสดงตรงนี้ทันที"
                : "Finish the 3 Persona steps in Raily chat to populate your daily priority, trend chart, and To-do board here."}
            </p>
            <div className="action-row">
              <button type="button" className="btn btn-primary" popoverTarget="raily">
                {th ? "เปิดแชต Raily" : "Open Raily chat"}
              </button>
            </div>
            <ul className="lead-preview-steps">
              <li>
                <span>
                  {th
                    ? "สรุปประเด็นสำคัญประจำวัน (Today's Top Priority)"
                    : "Today's Top Priority brief tailored to your Persona"}
                </span>
              </li>
              <li>
                <span>
                  {th
                    ? "กราฟสัญญาณตลาด vs คู่แข่ง และข่าวคัดกรอง 7 วัน"
                    : "7-day Market vs Competitor pulse & curated public news"}
                </span>
              </li>
              <li>
                <span>
                  {th
                    ? "คำแนะนำเชิงกลยุทธ์ พร้อมรายการ To-do และ Quick Links"
                    : "Executive Suggestions, interactive To-dos & auth Quick Links"}
                </span>
              </li>
            </ul>
          </div>
        ) : null}

        {brief ? (
          <>
            <div className="lead-decision-desk">
              <article className="lead-hero">
                <div className="cluster cluster-between">
                  <span className="lead-edition">
                    {brief.scanReceipt?.runMode === "baseline"
                      ? th
                        ? "ภาพรวมครั้งแรก"
                        : "First baseline"
                      : brief.scanReceipt?.runMode === "delta"
                        ? th
                          ? "ผลตรวจประจำวัน"
                          : "Daily check"
                        : th
                          ? "ประเด็นสำคัญวันนี้"
                          : "Today's priority"}
                  </span>
                  <time
                    className="chart-note lead-num"
                    dateTime={brief.heroHighlight.observedAt || brief.briefDate}
                  >
                    {formatDate(brief.heroHighlight.observedAt || brief.briefDate, lang)}
                  </time>
                </div>
                <h3>{decodeHtmlText(brief.heroHighlight.headline)}</h3>
                <p>{decodeHtmlText(brief.heroHighlight.summary)}</p>
                {receipt || brief.evidenceGaps?.length ? (
                  <details className="compact-disclosure lead-scan-details">
                    <summary>{th ? "ผลการตรวจแหล่งข่าว" : "Scan receipt"}</summary>
                    {receipt ? (
                      <div className="lead-receipt">
                        <dl className="lead-receipt-sources">
                          {MONITOR_SOURCES.map((source) => (
                            <div key={source}>
                              <dt>{source}</dt>
                              <dd>{sourceStatusLabels[receipt.sources[source]][lang]}</dd>
                            </div>
                          ))}
                        </dl>
                        <ul className="lead-receipt-counts">
                          <li>{th ? `เก็บไว้ ${receipt.kept} รายการ` : `${receipt.kept} kept`}</li>
                          {!!receipt.previouslyCovered && (
                            <li>
                              {th
                                ? `เคยรายงานแล้ว ${receipt.previouslyCovered} รายการ`
                                : `${receipt.previouslyCovered} already covered`}
                            </li>
                          )}
                          {!!receipt.filteredOut && (
                            <li>
                              {th
                                ? `กรองออก ${receipt.filteredOut} รายการ`
                                : `${receipt.filteredOut} filtered out`}
                            </li>
                          )}
                        </ul>
                      </div>
                    ) : null}
                    {brief.evidenceGaps?.length ? (
                      <div className="lead-evidence-gaps">
                        <h4 className="lead-subhead">
                          {th
                            ? `ช่องว่างหลักฐาน ${brief.evidenceGaps.length} รายการ`
                            : `${brief.evidenceGaps.length} evidence gaps`}
                        </h4>
                        <ul>
                          {brief.evidenceGaps.map((gap, gapIndex) => (
                            <li key={`${gapIndex}-${gap.source}:${gap.reason}`}>
                              {gap.source}: {gap.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </details>
                ) : null}
                <div className="action-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => void sendChat(brief.heroHighlight.followUpPrompt)}
                  >
                    {th ? "ถาม Raily เจาะลึก" : "Ask Raily to dig deeper"}
                  </button>
                  {brief.heroHighlight.sourceUrl ? (
                    <a
                      href={brief.heroHighlight.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-ghost btn-sm"
                    >
                      {brief.heroHighlight.sourceLabel || (th ? "ดูแหล่งข่าว" : "Source")}
                    </a>
                  ) : null}
                </div>
              </article>

              <section className="lead-actions-card" aria-labelledby="lead-actions-title">
                <div className="card-head">
                  <h3 id="lead-actions-title">{th ? "สิ่งที่ควรทำต่อ" : "What to do next"}</h3>
                </div>
                <h4 className="lead-subhead">{th ? "รายการงาน" : "To-dos"}</h4>
                {todoError ? (
                  <p className="notice notice-error" role="alert">
                    {todoError}
                  </p>
                ) : null}
                <ul className="lead-todo-list">
                  {todos.length === 0 ? (
                    <li className="empty">
                      {th
                        ? "ยังไม่มีรายการงาน สั่ง Raily เพิ่มให้ได้ทันที"
                        : "No To-dos yet. Ask Raily to add some."}
                    </li>
                  ) : (
                    todos.map((todo) => {
                      const pBadge = PRIORITY_COPY[todo.priority];
                      return (
                        <li
                          key={todo.id}
                          className={`lead-todo-item${todo.status === "done" ? " is-done" : ""}${
                            confirmedTodoId === todo.id ? " is-confirmed" : ""
                          }`}
                        >
                          <div className="lead-todo-body">
                            <div className="cluster cluster-sm">
                              <span className={pBadge.pill}>{th ? pBadge.th : pBadge.en}</span>
                              <strong>{decodeHtmlText(todo.title)}</strong>
                            </div>
                            {todo.rationale ? (
                              <p className="chart-note chart-note-wrap">
                                {decodeHtmlText(todo.rationale)}
                              </p>
                            ) : null}
                            <EvidenceLinks urls={todo.evidenceUrls} lang={lang} />
                          </div>
                          {canWrite ? (
                            <div className="action-row">
                              {todo.status === "done" || todo.status === "dismissed" ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => void toggleTodo(todo.id, "pending")}
                                >
                                  {th ? "ทำต่อ" : "Reopen"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => void toggleTodo(todo.id, "done")}
                                >
                                  {th ? "เสร็จแล้ว" : "Done"}
                                </button>
                              )}
                              {todo.status !== "dismissed" ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => void toggleTodo(todo.id, "dismissed")}
                                >
                                  {th ? "ข้าม" : "Skip"}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })
                  )}
                </ul>
                <h4 className="lead-subhead">{th ? "คำแนะนำจาก Raily" : "Raily suggestions"}</h4>
                <ul className="lead-sug-list">
                  {brief.suggestions.slice(0, 3).map((sug) => {
                    const badge = HORIZON_COPY[sug.horizon];
                    return (
                      <li key={sug.id} className="lead-sug-item">
                        <span className={badge.pill}>{th ? badge.th : badge.en}</span>
                        <div className="lead-sug-copy">
                          <strong>{decodeHtmlText(sug.title)}</strong>
                          <p className="chart-note chart-note-wrap">
                            {decodeHtmlText(sug.rationale)}
                          </p>
                          <EvidenceLinks urls={sug.relatedUrls} lang={lang} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>

            <div className="lead-intel-band">
              <section className="lead-pulse-card" aria-labelledby="lead-pulse-title">
                <div className="card-head">
                  <h3 id="lead-pulse-title">
                    {th ? "สัญญาณตลาดและคู่แข่ง" : "Market and competitor signals"}
                  </h3>
                  <div className="cluster cluster-md">
                    <span className="lead-legend-item">
                      <span className="lead-swatch-market" aria-hidden="true" />
                      <span>{th ? "ตลาด" : "Market"}</span>
                    </span>
                    <span className="lead-legend-item">
                      <span className="lead-swatch-comp" aria-hidden="true" />
                      <span>{th ? "คู่แข่ง" : "Competitor"}</span>
                    </span>
                  </div>
                </div>
                {trend.length > 0 ? (
                  <div className="lead-pulse-wrap">
                    <svg
                      className="lead-pulse-svg"
                      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                      role="img"
                      aria-label={
                        th ? "กราฟความเคลื่อนไหวตลาดและคู่แข่ง" : "Market and competitor trend chart"
                      }
                    >
                      <line className="lead-grid-line" x1="36" y1="16" x2={SVG_W - 18} y2="16" />
                      <line className="lead-grid-line" x1="36" y1="62" x2={SVG_W - 18} y2="62" />
                      <line className="lead-grid-line" x1="36" y1="108" x2={SVG_W - 18} y2="108" />
                      <text className="lead-axis-y" x="4" y="20">
                        {chart.sharedMax}
                      </text>
                      <text className="lead-axis-y" x="4" y="66">
                        {chart.midVal}
                      </text>
                      <text className="lead-axis-y" x="4" y="112">
                        0
                      </text>
                      <polygon className="lead-area-market" points={chart.marketArea} />
                      <polyline className="lead-line-market" points={chart.marketPoints} />
                      <polyline className="lead-line-comp" points={chart.compPoints} />
                      {chart.lastMarket ? (
                        <circle
                          className="lead-dot-market"
                          cx={chart.lastMarket.x}
                          cy={chart.lastMarket.y}
                          r="3.5"
                        />
                      ) : null}
                      {chart.lastComp ? (
                        <circle
                          className="lead-dot-comp"
                          cx={chart.lastComp.x}
                          cy={chart.lastComp.y}
                          r="3.5"
                        />
                      ) : null}
                    </svg>
                    <div className="lead-pulse-axis">
                      {trend.map((pt) => (
                        <span key={pt.label}>{pt.label}</span>
                      ))}
                    </div>
                    <ul
                      className="visually-hidden"
                      aria-label={th ? "ข้อมูลกราฟรายวัน" : "Daily chart data"}
                    >
                      {trend.map((point) => (
                        <li key={point.label}>
                          {point.label}: {th ? "ตลาด" : "Market"} {point.marketSignals},{" "}
                          {th ? "คู่แข่ง" : "Competitor"} {point.competitorSignals}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="chart-note chart-note-wrap">
                    {th
                      ? "ยังไม่มีสัญญาณตลาดพอจะวาดกราฟในรอบนี้"
                      : "No market signals to chart in this scan yet."}
                  </p>
                )}
              </section>

              <section className="lead-news-card" aria-labelledby="lead-news-title">
                <div className="card-head">
                  <h3 id="lead-news-title">
                    {th ? "ข่าวที่เกี่ยวข้องกับธุรกิจ" : "Business and competitor news"}
                  </h3>
                </div>
                {brief.newsHighlights.length ? (
                  <ul className="lead-news-list">
                    {brief.newsHighlights.slice(0, 3).map((item) => (
                      <li key={item.id} className="lead-news-item">
                        <div className="lead-news-meta">
                          <span
                            className={
                              item.category === "competitor"
                                ? "pill lead-pill-accent"
                                : "pill pill-gray"
                            }
                          >
                            {item.category === "competitor"
                              ? th
                                ? "คู่แข่ง"
                                : "Competitor"
                              : th
                                ? "ตลาด"
                                : "Market"}
                          </span>
                          <span className="chart-note lead-num">{item.sourceLabel}</span>
                          {item.deltaTag === "UPDATED" ? (
                            <span className="chart-note lead-num">
                              {th ? "มีข้อมูลเปลี่ยนแปลง" : "Updated"}
                            </span>
                          ) : null}
                          {item.publishedAt ? (
                            <span className="chart-note lead-num">
                              {formatDate(item.publishedAt, lang)}
                            </span>
                          ) : null}
                        </div>
                        <strong>{decodeHtmlText(item.title)}</strong>
                        <p className="chart-note chart-note-wrap">
                          {decodeHtmlText(item.summary)}
                        </p>
                        <div className="action-row">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost btn-sm"
                          >
                            {th ? "เปิดข่าว" : "Open news"}
                          </a>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy}
                            onClick={() =>
                              void sendChat(
                                th
                                  ? `ช่วยสรุปผลกระทบจากข่าว "${decodeHtmlText(item.title)}" ต่อธุรกิจของเราหน่อย`
                                  : `How does "${decodeHtmlText(item.title)}" affect our business?`,
                              )
                            }
                          >
                            {th ? "ถาม Raily" : "Ask Raily"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="chart-note chart-note-wrap">
                    {th ? "ยังไม่มีข่าวที่ตรงกับธุรกิจในรอบนี้" : "No business news in this scan yet."}
                  </p>
                )}
              </section>
            </div>
          </>
        ) : null}

        <div className="lead-status-footer">
          <span className="chart-note lead-num">{chatQuotaText}</span>
          <span className="chart-note lead-num">{cronQuotaLabel}</span>
        </div>
      </div>
    </section>
  );
}
