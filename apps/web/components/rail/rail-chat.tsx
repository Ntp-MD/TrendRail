"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useLang, useT } from "@/components/i18n/language-provider";
import {
  buildClientPageContext,
  conversationStorageKey,
  parseSseChunk,
  parseStoredConversation,
  type RailAction,
  type RailChatEvent,
  type RailClaimCitation,
  type RailEvidenceView,
  type RailHandoffPayload,
  type RailPlatformToolRun,
  type RailSearchMode,
  type RailToolEvent,
  type RailTurn,
  type RailWebDecision,
  type RailWebSource,
  type RailWorkspaceCard,
  type StaticFaqCategory,
  sanitizeSafeUrl,
  serializeConversation,
} from "@/lib/rail/contracts";
import {
  type DemoMode,
  type DemoScenario,
  type DemoStep,
  type DemoWorkspace,
  demoReply,
} from "@/lib/rail/demo";
import { MOCK_RAIL_CHAT } from "@/lib/rail/preview";
import { RAIL_WELCOME_INTENTS, railIsHiddenPath, railStarterChips } from "@/lib/rail/product-map";

type SessionInfo = {
  mode: "guest" | "member";
  signedIn: boolean;
  workspaceName: string | null;
  scope: string;
};

type RailError = {
  code: string;
  detailTh: string;
  detailEn: string;
  retryAfterSec?: number;
};

type RailMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  question?: string;
  cacheHit?: StaticFaqCategory;
  cards?: RailWorkspaceCard[];
  handoff?: RailHandoffPayload;
  sources?: RailWebSource[];
  sourcesFailed?: boolean;
  evidence?: RailEvidenceView[];
  citations?: RailClaimCitation[];
  tools?: Array<Omit<RailToolEvent, "type">>;
  platformTools?: RailPlatformToolRun[];
  verification?: "verified" | "abstained";
  permission?: {
    question: string;
    publicTerms: string;
    approvalTicket: string;
    scope?: string;
    scopeEpoch?: number;
    textTh: string;
    textEn: string;
    status?: "pending" | "submitting" | "approved" | "declined" | "expired";
    decision?: RailWebDecision;
  };
  memorySaved?: "summary" | "preference";
  draft?: { text: string; titleTh: string; titleEn: string };
  actions?: RailAction[];
  error?: RailError;
  stopped?: boolean;
  pending?: boolean;
};

type Banner = {
  kind: "offline" | "session" | "rate" | "error" | "info";
  textTh: string;
  textEn: string;
  retryAfterSec?: number;
};

const MAX_MESSAGE = 2000;
const HISTORY_TURNS = 12;

function pick(lang: "th" | "en", th: string, en: string): string {
  return lang === "th" ? th : en;
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function turnsFrom(messages: RailMessage[]): RailTurn[] {
  return messages
    .filter((message) => message.text.trim() || message.draft?.text.trim())
    .map((message) => ({
      role: message.role,
      content: [message.text.trim(), message.draft?.text.trim()].filter(Boolean).join("\n\n"),
    }))
    .filter((turn) => turn.content)
    .slice(-HISTORY_TURNS);
}

function formatSourceDate(value: string | undefined, lang: "th" | "en"): string {
  if (!value) return "";
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(lang === "th" ? "th-TH" : "en-GB", { dateStyle: "medium" });
}

function evidenceHref(item: RailEvidenceView): string | undefined {
  if (
    item.kind === "workspace" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.sourceId)
  ) {
    return `/live/items/${item.sourceId}`;
  }
  return sanitizeSafeUrl(item.url);
}

function iconForCard(kind: RailWorkspaceCard["kind"]) {
  if (kind === "competitors") {
    return (
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM22 21v-2a4 4 0 0 0-3-3.87" />
    );
  }
  if (kind === "usage") {
    return <path d="M4 7h16M4 7v13h16V7M4 7l2-4h12l2 4" />;
  }
  if (kind === "plan") {
    return (
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 13h6M9 17h4" />
    );
  }
  if (kind === "jobs") {
    return <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v4l3 2" />;
  }
  return <path d="M12 3a6 6 0 0 0-3 11v3h6v-3a6 6 0 0 0-3-11zM9 21h6" />;
}

const RICH_PATTERN =
  /(\*\*([^*\n]+)\*\*)|(\[([^\]\n]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\))|((?<![A-Za-z0-9])\/(?:live|login)[A-Za-z0-9?=&#_%/-]*)/g;

/** Minimal safe rendering for model answers: bold and same-origin/external links only. */
function renderRich(text: string): ReactNode[] {
  RICH_PATTERN.lastIndex = 0;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null = RICH_PATTERN.exec(text);
  let index = 0;
  while (match) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    if (match[1]) {
      nodes.push(<strong key={`rich-b-${index}`}>{match[2]}</strong>);
    } else if (match[3]) {
      const label = match[4];
      const href = match[5];
      const internal = href.startsWith("/") && !href.startsWith("//");
      nodes.push(
        internal ? (
          <Link key={`rich-l-${index}`} href={href}>
            {label}
          </Link>
        ) : (
          <a key={`rich-l-${index}`} href={href} target="_blank" rel="noreferrer noopener">
            {label}
          </a>
        ),
      );
    } else {
      nodes.push(
        <Link key={`rich-p-${index}`} href={match[6]}>
          {match[6]}
        </Link>,
      );
    }
    last = match.index + match[0].length;
    index += 1;
    match = RICH_PATTERN.exec(text);
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function RailCard({
  card,
  lang,
  t,
}: {
  card: RailWorkspaceCard;
  lang: "th" | "en";
  t: (thai: string) => string;
}) {
  return (
    <article className="rail-card rail-card-workspace">
      <div className="rail-card-head">
        <span className="rail-card-icon" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            {iconForCard(card.kind)}
          </svg>
        </span>
        <strong>{pick(lang, card.titleTh, card.titleEn)}</strong>
        <span className="rail-source rail-source-workspace">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M4 21V5a2 2 0 0 1 2-2h9l5 5v13zM9 9h4M9 13h6M9 17h6" />
          </svg>
          {t("จากพื้นที่ทำงาน")}
        </span>
      </div>
      <p className="rail-card-body">{pick(lang, card.bodyTh, card.bodyEn)}</p>
      <div className="rail-card-foot">
        <span>{pick(lang, card.sourceTh, card.sourceEn)}</span>
        {card.href ? (
          <Link href={card.href} className="rail-inline-link">
            {t("เปิดต้นทาง")}
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function RailHandoffCard({
  handoff,
  messageId,
  copiedId,
  lang,
  t,
  onCopy,
}: {
  handoff: RailHandoffPayload;
  messageId: string;
  copiedId: string | null;
  lang: "th" | "en";
  t: (thai: string) => string;
  onCopy: (text: string, id: string) => void;
}) {
  const copyId = `${messageId}-handoff`;
  const supportUrl = handoff.supportUrl;
  const internal = Boolean(supportUrl?.startsWith("/") && !supportUrl.startsWith("//"));
  return (
    <article className="rail-card rail-handoff">
      <div className="rail-draft-head">
        <strong>{t("สรุปส่งต่อ 3 บรรทัด")}</strong>
        <button
          type="button"
          className="rail-inline-btn"
          onClick={() => onCopy(handoff.summaryLines.join("\n"), copyId)}
        >
          {copiedId === copyId ? pick(lang, "คัดลอกแล้ว", "Copied") : t("คัดลอกสรุป")}
        </button>
      </div>
      <ol className="rail-summary-list">
        {handoff.summaryLines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      {supportUrl ? (
        <div className="rail-card-foot">
          {internal ? (
            <Link href={supportUrl} className="rail-inline-link">
              {pick(lang, handoff.supportLabelTh ?? "เปิดต้นทาง", handoff.supportLabelEn ?? "Open")}
            </Link>
          ) : (
            <a
              href={supportUrl}
              target={supportUrl.startsWith("mailto:") ? undefined : "_blank"}
              rel={supportUrl.startsWith("mailto:") ? undefined : "noreferrer noopener"}
              className="rail-inline-link"
            >
              {pick(lang, handoff.supportLabelTh ?? "เปิดต้นทาง", handoff.supportLabelEn ?? "Open")}
            </a>
          )}
        </div>
      ) : null}
    </article>
  );
}

export function RailChat({ variant }: { variant: "prod" | "mockup" | "live" }) {
  const t = useT();
  const lang = useLang();
  const pathname = usePathname();
  const router = useRouter();
  const hidden = railIsHiddenPath(pathname);
  const overview = pathname === "/live" || pathname === "/";

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<RailMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<{ textTh: string; textEn: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [unread, setUnread] = useState(false);
  const [newReply, setNewReply] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [online, setOnline] = useState(true);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [retryIn, setRetryIn] = useState(0);
  const [docked, setDocked] = useState(false);
  const [canDock, setCanDock] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [undo, setUndo] = useState<{
    messages: RailMessage[];
    draft: string;
    focusMode: boolean;
  } | null>(null);
  const [slow, setSlow] = useState(false);
  const [demoMode, setDemoMode] = useState<DemoMode>("member");
  const [demoScenario, setDemoScenario] = useState<DemoScenario>("normal");
  const [demoWorkspace, setDemoWorkspace] = useState<DemoWorkspace>("a");
  const [focusMode, setFocusMode] = useState(false);
  const [session, setSession] = useState<SessionInfo>(() => ({
    mode: "guest",
    signedIn: false,
    workspaceName: null,
    scope: "guest",
  }));

  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const sendingRef = useRef(false);
  const scopeRef = useRef<string>("guest");
  const scopeEpochRef = useRef(0);
  const announcedTurnRef = useRef<{ search: boolean; done: boolean }>({
    search: false,
    done: false,
  });
  const restoreDraftRef = useRef<string>("");
  const resolvedOnceRef = useRef(false);
  const openRef = useRef(false);
  const atBottomRef = useRef(true);
  const followTailRef = useRef(false);
  const activeAssistantIdRef = useRef<string | null>(null);
  const lastScrollTopRef = useRef(0);
  const undoRef = useRef<{ messages: RailMessage[]; draft: string; focusMode: boolean } | null>(
    null,
  );
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastQuestionRef = useRef("");
  const langRef = useRef(lang);
  langRef.current = lang;
  openRef.current = open;

  const demo = variant === "mockup";
  const starterMode = demo ? demoMode : session.mode;
  const starters = useMemo(() => {
    if (demo && pathname === "/live" && demoMode === "member") {
      return MOCK_RAIL_CHAT.starterChips.slice(0, 2);
    }
    return railStarterChips(pathname, starterMode);
  }, [demo, pathname, starterMode, demoMode]);

  const effectiveScope = demo ? `mockup|${demoMode}|${demoWorkspace}` : session.scope;

  const clearTimers = useCallback(() => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (retryIn <= 0) return;
    const timer = setTimeout(() => setRetryIn((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retryIn]);

  useEffect(() => {
    if (!status) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1120px)");
    const update = () => setCanDock(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (open && docked && canDock) {
      document.documentElement.dataset.railDocked = "true";
    } else {
      delete document.documentElement.dataset.railDocked;
    }
    return () => {
      delete document.documentElement.dataset.railDocked;
    };
  }, [canDock, docked, open]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      document.documentElement.style.setProperty("--rail-vh", `${viewport.height}px`);
      const offset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty("--rail-offset-bottom", `${offset}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--rail-vh");
      document.documentElement.style.removeProperty("--rail-offset-bottom");
    };
  }, []);

  const applyScope = useCallback((next: SessionInfo, options: { restore?: boolean } = {}) => {
    const firstResolution = !resolvedOnceRef.current;
    resolvedOnceRef.current = true;
    if (next.scope === scopeRef.current) {
      setSession(next);
      return;
    }
    abortRef.current?.abort();
    runIdRef.current += 1;
    sendingRef.current = false;
    setBusy(false);
    const previous = scopeRef.current;
    if (previous && typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(conversationStorageKey(previous));
      } catch {
        // storage unavailable
      }
    }
    scopeRef.current = next.scope;
    scopeEpochRef.current += 1;
    setSession(next);
    setFocusMode(false);
    setMessages([]);
    setDraft("");
    setUnread(false);
    setNewReply(false);
    setStatus(null);
    setUndo(null);
    undoRef.current = null;
    setRetryIn(0);
    setBanner(
      firstResolution
        ? null
        : {
            kind: "info",
            textTh: "บัญชีหรือพื้นที่ทำงานเปลี่ยน — เริ่มบทสนทนาใหม่แล้ว",
            textEn: "Your account or workspace changed — a new conversation has started.",
          },
    );
    if (typeof window === "undefined") return;
    try {
      const prefix = conversationStorageKey("");
      for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
        const key = window.sessionStorage.key(index);
        if (key?.startsWith(prefix) && key !== conversationStorageKey(next.scope)) {
          window.sessionStorage.removeItem(key);
        }
      }
      if (!firstResolution || options.restore === false) return;
      const stored = parseStoredConversation(
        window.sessionStorage.getItem(conversationStorageKey(next.scope)),
        Date.now(),
      );
      if (stored) {
        setMessages(
          stored.messages.map((turn, index) => ({
            id: `restored-${index}`,
            role: turn.role,
            text: turn.content,
          })),
        );
        setDraft(stored.draft);
      }
    } catch {
      // storage unavailable
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<SessionInfo | null> => {
    if (demo || variant !== "prod") return null;
    try {
      const response = await fetch("/api/rail/session", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) return null;
      const data = (await response.json()) as SessionInfo;
      if (typeof data?.scope !== "string") return null;
      applyScope(data);
      return data;
    } catch {
      return null;
    }
  }, [applyScope, demo, variant]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-resolve the session on navigation
  useEffect(() => {
    if (hidden) return;
    if (demo) {
      applyScope({
        mode: demoMode,
        signedIn: demoMode === "member",
        workspaceName:
          demoMode === "member"
            ? demoWorkspace === "b"
              ? MOCK_RAIL_CHAT.secondWorkspace.name
              : MOCK_RAIL_CHAT.workspace.name
            : null,
        scope: `mockup|${demoMode}|${demoWorkspace}`,
      });
      return;
    }
    void refreshSession();
  }, [applyScope, demo, demoMode, demoWorkspace, hidden, pathname, refreshSession]);

  useEffect(() => {
    const onDashboardRefresh = () => router.refresh();
    window.addEventListener("trendrail:dashboard-refresh", onDashboardRefresh);
    return () => window.removeEventListener("trendrail:dashboard-refresh", onDashboardRefresh);
  }, [router]);

  useEffect(() => {
    if (demo || variant !== "prod") return;
    const onScopeChange = () => void refreshSession();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshSession();
    };
    const onFocus = () => void refreshSession();
    window.addEventListener("trendrail-scope-change", onScopeChange);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("trendrail-scope-change", onScopeChange);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [demo, refreshSession, variant]);

  useEffect(() => {
    if (!open || demo || variant !== "prod") return;
    const timer = setInterval(() => void refreshSession(), 10_000);
    return () => clearInterval(timer);
  }, [demo, open, refreshSession, variant]);

  useEffect(() => {
    if (hidden || !scopeRef.current) return;
    if (demo && !open) return;
    const timer = setTimeout(() => {
      try {
        const turns = turnsFrom(messages);
        window.sessionStorage.setItem(
          conversationStorageKey(effectiveScope),
          serializeConversation({ savedAt: Date.now(), messages: turns, draft }),
        );
      } catch {
        // storage unavailable
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [draft, effectiveScope, hidden, messages, demo, open]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => textareaRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-scroll on new messages and status
  useEffect(() => {
    if (!open || !atBottomRef.current) return;
    const frame = requestAnimationFrame(() => {
      const node = scrollRef.current;
      if (!node || !atBottomRef.current) return;
      const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
      if (followTailRef.current) {
        node.scrollTop = maxScroll;
        return;
      }
      const activeId = activeAssistantIdRef.current;
      const msgNode = activeId
        ? node.querySelector<HTMLElement>(`[data-msg-id="${activeId}"]`)
        : null;
      if (msgNode) {
        const containerRect = node.getBoundingClientRect();
        const messageRect = msgNode.getBoundingClientRect();
        const messageTop = messageRect.top - containerRect.top + node.scrollTop;
        const cap = Math.max(0, messageTop - 14);
        const target = Math.min(maxScroll, cap);
        node.scrollTop = target;
        if (maxScroll - target > 24) setNewReply(true);
      } else {
        node.scrollTop = maxScroll;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, status, open]);

  const closePanel = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => launcherRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!overview || variant === "live") return;
    const openHelp = () => {
      setOpen(true);
      setUnread(false);
      void refreshSession();
    };
    const hideHelp = () => setOpen(false);
    window.addEventListener("raily:support", openHelp);
    window.addEventListener("raily:open", hideHelp);
    return () => {
      window.removeEventListener("raily:support", openHelp);
      window.removeEventListener("raily:open", hideHelp);
    };
  }, [overview, variant, refreshSession]);

  const scrollToBottom = useCallback(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
    followTailRef.current = true;
    atBottomRef.current = true;
    setNewReply(false);
    setUnread(false);
  }, []);

  const onScroll = useCallback(() => {
    const node = scrollRef.current;
    if (!node) return;
    const bottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 24;
    if (bottom) {
      atBottomRef.current = true;
      followTailRef.current = true;
      setNewReply(false);
    } else if (node.scrollTop < lastScrollTopRef.current - 2) {
      atBottomRef.current = false;
      followTailRef.current = false;
    }
    lastScrollTopRef.current = node.scrollTop;
  }, []);

  const expireSession = useCallback(() => {
    const guestScope = `${variant}|guest`;
    try {
      const prefix = conversationStorageKey("");
      for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
        const key = window.sessionStorage.key(index);
        if (key?.startsWith(prefix)) window.sessionStorage.removeItem(key);
      }
    } catch {
      // storage unavailable
    }
    scopeRef.current = guestScope;
    scopeEpochRef.current += 1;
    setFocusMode(false);
    setMessages([]);
    setDraft("");
    setStatus(null);
    setUnread(false);
    setNewReply(false);
    setRetryIn(0);
    setUndo(null);
    undoRef.current = null;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setSession({ mode: "guest", signedIn: false, workspaceName: null, scope: guestScope });
    setBanner({
      kind: "session",
      textTh: "เซสชันหมดอายุหรือสิทธิ์เปลี่ยน — เริ่มบทสนทนาใหม่แล้วลองอีกครั้ง",
      textEn: "Your session expired or access changed — start a new chat and try again.",
    });
  }, [variant]);

  const updateMessage = useCallback(
    (id: string, patch: Partial<RailMessage> | ((m: RailMessage) => Partial<RailMessage>)) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === id
            ? { ...message, ...(typeof patch === "function" ? patch(message) : patch) }
            : message,
        ),
      );
    },
    [],
  );

  const applyEvent = useCallback(
    (id: string, event: RailChatEvent) => {
      if (event.type === "status") {
        setStatus({ textTh: event.textTh, textEn: event.textEn });
        if (event.phase === "searching_web" && !announcedTurnRef.current.search) {
          announcedTurnRef.current.search = true;
          setAnnouncement(pick(langRef.current, event.textTh, event.textEn));
        }
        return;
      }
      if (event.type === "cache_hit") {
        updateMessage(id, { cacheHit: event.category });
        return;
      }
      if (event.type === "delta") {
        updateMessage(id, (message) => ({ text: `${message.text}${event.text}` }));
        if (!atBottomRef.current) setNewReply(true);
        return;
      }
      if (event.type === "workspace_card") {
        updateMessage(id, (message) => ({ cards: [...(message.cards ?? []), event.card] }));
        return;
      }
      if (event.type === "handoff") {
        updateMessage(id, { handoff: event.handoff });
        return;
      }
      if (event.type === "web_sources") {
        updateMessage(id, { sources: event.sources, sourcesFailed: event.failed === true });
        return;
      }
      if (event.type === "knowledge") {
        updateMessage(id, { evidence: event.evidence });
        return;
      }
      if (event.type === "tool_result") {
        updateMessage(id, (message) => ({
          tools: [
            ...(message.tools ?? []),
            {
              tool: event.tool,
              ok: event.ok,
              evidenceIds: event.evidenceIds,
              code: event.code,
            },
          ],
        }));
        return;
      }
      if (event.type === "platform_tool") {
        updateMessage(id, (message) => ({
          platformTools: [...(message.platformTools ?? []), event.run],
        }));
        return;
      }
      if (event.type === "dashboard_sync") {
        if (!demo && event.effects.length > 0 && typeof window !== "undefined") {
          window.dispatchEvent(new Event("trendrail:dashboard-refresh"));
        }
        return;
      }
      if (event.type === "citations") {
        updateMessage(id, { citations: event.citations });
        return;
      }
      if (event.type === "verification") {
        updateMessage(id, { verification: event.status });
        return;
      }
      if (event.type === "memory_saved") {
        updateMessage(id, { memorySaved: event.kind });
        return;
      }
      if (event.type === "permission_request") {
        updateMessage(id, {
          permission: {
            question: event.question,
            publicTerms: event.publicTerms,
            approvalTicket: event.approvalTicket,
            scope: scopeRef.current,
            scopeEpoch: scopeEpochRef.current,
            textTh: event.textTh,
            textEn: event.textEn,
            status: "pending",
          },
        });
        return;
      }
      if (event.type === "draft") {
        updateMessage(id, {
          draft: { text: event.text, titleTh: event.titleTh, titleEn: event.titleEn },
        });
        return;
      }
      if (event.type === "actions") {
        updateMessage(id, { actions: event.actions });
        return;
      }
      if (event.type === "error") {
        if (event.code === "invalid_request") {
          setFocusMode(false);
        } else if (restoreDraftRef.current) {
          const saved = restoreDraftRef.current;
          setDraft((current) => (current.trim() ? current : saved));
        }
        updateMessage(id, (message) => ({
          permission: message.permission
            ? {
                ...message.permission,
                status:
                  event.code === "invalid_request"
                    ? "expired"
                    : message.permission.status === "submitting"
                      ? message.permission.decision === "decline"
                        ? "declined"
                        : "approved"
                      : message.permission.status,
              }
            : undefined,
          error: {
            code: event.code,
            detailTh: event.detailTh,
            detailEn: event.detailEn,
            retryAfterSec: event.retryAfterSec,
          },
        }));
        if (event.retryAfterSec) setRetryIn(event.retryAfterSec);
        return;
      }
      if (event.type === "done") {
        updateMessage(id, (message) => ({
          pending: false,
          permission:
            message.permission?.status === "submitting"
              ? {
                  ...message.permission,
                  status: message.permission.decision === "decline" ? "declined" : "approved",
                }
              : message.permission,
        }));
        setStatus(null);
        if (!announcedTurnRef.current.done) {
          announcedTurnRef.current.done = true;
          setAnnouncement(pick(langRef.current, "ตอบกลับเสร็จแล้ว", "Reply complete"));
        }
        if (!openRef.current) setUnread(true);
        if (followTailRef.current && atBottomRef.current) requestAnimationFrame(scrollToBottom);
      }
    },
    [demo, scrollToBottom, updateMessage],
  );

  const runDemoTurn = useCallback(
    async (
      text: string,
      assistantId: string,
      modeOverride?: DemoMode,
      decision?: { searchMode?: RailSearchMode; webDecision?: RailWebDecision },
    ) => {
      const runId = ++runIdRef.current;
      lastQuestionRef.current = text;
      setBusy(true);
      setBanner(null);
      const steps: DemoStep[] = demoReply({
        message: text,
        mode: modeOverride ?? demoMode,
        scenario: demoScenario,
        workspace: demoWorkspace,
        pathname,
        uiLang: langRef.current,
        searchMode: decision?.searchMode,
        webDecision: decision?.webDecision,
      });
      for (const step of steps) {
        await new Promise((resolve) => setTimeout(resolve, step.delayMs));
        if (runId !== runIdRef.current) return;
        applyEvent(assistantId, step.event);
      }
      if (runId !== runIdRef.current) return;
      setBusy(false);
      setStatus(null);
    },
    [applyEvent, demoMode, demoScenario, demoWorkspace, pathname],
  );

  const runProdTurn = useCallback(
    async (
      text: string,
      assistantId: string,
      history: RailTurn[],
      mode: RailSearchMode,
      decision?: {
        webDecision?: RailWebDecision;
        approvalFor?: string;
        approvalTicket?: string;
      },
    ) => {
      const runId = ++runIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;
      lastQuestionRef.current = text;
      setBusy(true);
      setBanner(null);
      setRetryIn(0);
      try {
        const response = await fetch("/api/support-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "X-Rail-Scope": scopeRef.current,
          },
          body: JSON.stringify({
            message: text,
            history,
            lang: langRef.current,
            mode,
            openChat: true,
            pageContext:
              typeof window !== "undefined"
                ? buildClientPageContext(window.location.pathname, window.location.search)
                : { path: "/live" },
            webDecision: decision?.webDecision,
            approvalFor: decision?.approvalFor,
            approvalTicket: decision?.approvalTicket,
          }),
          signal: controller.signal,
        });

        if (response.status === 401 || response.status === 403) {
          expireSession();
          return;
        }
        if (response.status === 429) {
          const data = (await response.json().catch(() => null)) as {
            code?: string;
            detailTh?: string;
            detailEn?: string;
            retryAfterSec?: number;
          } | null;
          const seconds = data?.retryAfterSec ?? 30;
          setRetryIn(seconds);
          if (restoreDraftRef.current) {
            const saved = restoreDraftRef.current;
            setDraft((current) => (current.trim() ? current : saved));
          }
          setBanner({
            kind: "rate",
            textTh: data?.detailTh ?? `มีคำขอถี่เกินไป — ลองใหม่ในอีก ${seconds} วินาที`,
            textEn: data?.detailEn ?? `Too many requests — try again in ${seconds} seconds.`,
            retryAfterSec: seconds,
          });
          updateMessage(assistantId, { pending: false, stopped: true });
          return;
        }
        if (!response.ok || !response.body) {
          const data = (await response.json().catch(() => null)) as {
            detailTh?: string;
            detailEn?: string;
          } | null;
          if (restoreDraftRef.current) {
            const saved = restoreDraftRef.current;
            setDraft((current) => (current.trim() ? current : saved));
          }
          updateMessage(assistantId, (message) => ({
            pending: false,
            permission:
              message.permission?.status === "submitting"
                ? {
                    ...message.permission,
                    status: message.permission.decision === "decline" ? "declined" : "approved",
                  }
                : message.permission,
            error: {
              code: "provider_outage",
              detailTh: data?.detailTh ?? "ระบบแชตไม่พร้อมใช้งานชั่วคราว — ลองใหม่ได้เลย",
              detailEn: data?.detailEn ?? "Chat is temporarily unavailable — retry anytime.",
            },
          }));
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let sawDone = false;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (runId !== runIdRef.current) {
            await reader.cancel().catch(() => undefined);
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseChunk(buffer);
          buffer = parsed.rest;
          for (const event of parsed.events) {
            if (event.type === "done") sawDone = true;
            applyEvent(assistantId, event);
          }
        }
        if (!sawDone && !controller.signal.aborted && runId === runIdRef.current) {
          if (restoreDraftRef.current) {
            const saved = restoreDraftRef.current;
            setDraft((current) => (current.trim() ? current : saved));
          }
          updateMessage(assistantId, (message) => ({
            pending: false,
            permission:
              message.permission?.status === "submitting"
                ? {
                    ...message.permission,
                    status: message.permission.decision === "decline" ? "declined" : "approved",
                  }
                : message.permission,
            error: {
              code: "timeout",
              detailTh: "การเชื่อมต่อจบก่อนคำตอบจะเสร็จ — กดลองใหม่ได้",
              detailEn: "The connection ended before the reply finished — retry anytime.",
            },
          }));
        }
      } catch {
        if (controller.signal.aborted) {
          updateMessage(assistantId, { pending: false, stopped: true });
        } else {
          if (restoreDraftRef.current) {
            const saved = restoreDraftRef.current;
            setDraft((current) => (current.trim() ? current : saved));
          }
          updateMessage(assistantId, (message) => ({
            pending: false,
            permission:
              message.permission?.status === "submitting"
                ? {
                    ...message.permission,
                    status: message.permission.decision === "decline" ? "declined" : "approved",
                  }
                : message.permission,
            error: {
              code: "provider_outage",
              detailTh: "เชื่อมต่อไม่สำเร็จ — คำถามของคุณยังอยู่ กดลองใหม่ได้",
              detailEn: "Connection failed — your question is kept, retry anytime.",
            },
          }));
        }
      } finally {
        if (runId === runIdRef.current) {
          setBusy(false);
          setStatus(null);
          if (!atBottomRef.current) setNewReply(true);
          if (!openRef.current) setUnread(true);
        }
      }
    },
    [applyEvent, expireSession, updateMessage],
  );

  const submitPrompt = useCallback(
    async (
      text: string,
      options?: {
        assistantId?: string;
        preservePermission?: boolean;
        modeOverride?: DemoMode;
        question?: string;
        mode?: RailSearchMode;
        webDecision?: RailWebDecision;
        approvalFor?: string;
        approvalTicket?: string;
        permissionScope?: string;
        permissionScopeEpoch?: number;
      },
    ) => {
      const trimmed = text.trim();
      if (!trimmed || busy || sendingRef.current || retryIn > 0) return;
      if (!online) {
        setBanner({
          kind: "offline",
          textTh: "ออฟไลน์อยู่ — ข้อความร่างถูกเก็บไว้ และจะส่งได้เมื่อกลับมาออนไลน์",
          textEn: "You are offline — your draft is saved and can be sent when you reconnect.",
        });
        return;
      }

      if (
        options?.webDecision &&
        ((options.permissionScope && options.permissionScope !== scopeRef.current) ||
          (options.permissionScopeEpoch !== undefined &&
            options.permissionScopeEpoch !== scopeEpochRef.current))
      ) {
        if (options.assistantId) {
          updateMessage(options.assistantId, (message) => ({
            permission: message.permission
              ? { ...message.permission, status: "expired" }
              : undefined,
          }));
        }
        setFocusMode(false);
        setBanner({
          kind: "info",
          textTh: "บัญชีหรือพื้นที่ทำงานเปลี่ยน — คำขออนุมัติเดิมใช้ไม่ได้แล้ว",
          textEn: "Account or workspace changed — the previous search approval is no longer valid.",
        });
        return;
      }

      sendingRef.current = true;
      announcedTurnRef.current = { search: false, done: false };
      setAnnouncement("");

      let scopeChanged = false;
      if (!demo && variant === "prod") {
        const fresh = await refreshSession();
        if (fresh && fresh.scope !== effectiveScope) scopeChanged = true;
        if (options?.webDecision && scopeChanged) {
          if (options.assistantId) {
            updateMessage(options.assistantId, (message) => ({
              permission: message.permission
                ? { ...message.permission, status: "expired" }
                : undefined,
            }));
          }
          setFocusMode(false);
          setBanner({
            kind: "info",
            textTh: "บัญชีหรือพื้นที่ทำงานเปลี่ยน — คำขออนุมัติเดิมใช้ไม่ได้แล้ว",
            textEn:
              "Account or workspace changed — the previous search approval is no longer valid.",
          });
          sendingRef.current = false;
          return;
        }
        if (session.mode === "member" && fresh?.mode === "guest") {
          setDraft(trimmed);
          setBanner({
            kind: "session",
            textTh: "สิทธิ์ในพื้นที่ทำงานหมดไประหว่างสนทนา — คำถามของคุณยังอยู่ในช่องพิมพ์",
            textEn:
              "Your workspace access ended during the conversation — your question is kept in the composer.",
          });
          sendingRef.current = false;
          return;
        }
      }

      let history: RailTurn[];
      let assistantId: string;
      if (options?.assistantId && !scopeChanged) {
        const index = messages.findIndex((message) => message.id === options.assistantId);
        const existing = index >= 0 ? messages[index] : undefined;
        if (
          existing?.permission &&
          options.preservePermission &&
          existing.permission.status !== "pending"
        ) {
          sendingRef.current = false;
          return;
        }
        let userIndex = -1;
        for (let i = index - 1; i >= 0; i -= 1) {
          if (messages[i].role === "user") {
            userIndex = i;
            break;
          }
        }
        history = scopeChanged ? [] : turnsFrom(messages.slice(0, Math.max(0, userIndex)));
        assistantId = options.assistantId;
        activeAssistantIdRef.current = assistantId;
        restoreDraftRef.current =
          options.approvalFor || existing?.permission?.question || existing?.question || trimmed;
        if (options.preservePermission && existing?.permission) {
          const priorText = existing.text.trim();
          updateMessage(assistantId, {
            text: priorText ? `${priorText}\n\n` : "",
            permission: {
              ...existing.permission,
              status: "submitting",
              decision: options.webDecision,
            },
            error: undefined,
            stopped: false,
            pending: true,
          });
        } else {
          updateMessage(assistantId, {
            text: "",
            cacheHit: undefined,
            cards: [],
            handoff: undefined,
            sources: [],
            sourcesFailed: false,
            draft: undefined,
            permission: undefined,
            platformTools: [],
            actions: [],
            error: undefined,
            stopped: false,
            pending: true,
          });
        }
      } else {
        history = scopeChanged ? [] : turnsFrom(messages);
        assistantId = newId("assistant");
        activeAssistantIdRef.current = assistantId;
        followTailRef.current = false;
        restoreDraftRef.current = options?.approvalFor || trimmed;
        setMessages((current) => [
          ...current,
          { id: newId("user"), role: "user", text: trimmed },
          { id: assistantId, role: "assistant", text: "", pending: true, question: trimmed },
        ]);
        setDraft("");
        setUndo(null);
        undoRef.current = null;
        if (undoTimer.current) clearTimeout(undoTimer.current);
        atBottomRef.current = true;
        setNewReply(false);
      }
      setUnread(false);

      const searchMode = options?.mode ?? (focusMode ? "workspace" : "global");
      if (demo) {
        try {
          await runDemoTurn(trimmed, assistantId, options?.modeOverride ?? demoMode, {
            searchMode,
            webDecision: options?.webDecision,
          });
        } finally {
          sendingRef.current = false;
        }
        return;
      }
      try {
        await runProdTurn(trimmed, assistantId, history, searchMode, {
          webDecision: options?.webDecision,
          approvalFor: options?.approvalFor,
          approvalTicket: options?.approvalTicket,
        });
      } finally {
        sendingRef.current = false;
      }
    },
    [
      busy,
      demo,
      demoMode,
      effectiveScope,
      focusMode,
      messages,
      online,
      session.mode,
      refreshSession,
      retryIn,
      runDemoTurn,
      runProdTurn,
      updateMessage,
      variant,
    ],
  );

  const stop = useCallback(() => {
    runIdRef.current += 1;
    abortRef.current?.abort();
    setBusy(false);
    setStatus(null);
    setMessages((current) => {
      const next = [...current];
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (next[i].role === "assistant" && next[i].pending) {
          next[i] = { ...next[i], pending: false, stopped: true };
          break;
        }
      }
      return next;
    });
  }, []);

  const handleClear = useCallback(() => {
    if (busy) stop();
    if (undoTimer.current) clearTimeout(undoTimer.current);
    const previous = { messages, draft, focusMode };
    undoRef.current = previous;
    setUndo(previous);
    setFocusMode(false);
    setMessages([]);
    setDraft("");
    setStatus(null);
    setBanner(null);
    setRetryIn(0);
    try {
      window.sessionStorage.removeItem(conversationStorageKey(effectiveScope));
    } catch {
      // storage unavailable
    }
    undoTimer.current = setTimeout(() => {
      undoRef.current = null;
      setUndo(null);
    }, 6000);
  }, [busy, draft, effectiveScope, focusMode, messages, stop]);

  const handleUndo = useCallback(() => {
    if (!undoRef.current) return;
    setMessages(undoRef.current.messages);
    setDraft(undoRef.current.draft);
    setFocusMode(undoRef.current.focusMode);
    setUndo(null);
    undoRef.current = null;
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  const copyText = useCallback(async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.className = "rail-copy-fallback";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(area);
      }
    }
    setCopiedId(id);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopiedId(null), 1800);
  }, []);

  const shortenDraft = useCallback(
    (message: RailMessage) => {
      if (!message.draft) return;
      if (demo) {
        const text =
          message.draft.text === MOCK_RAIL_CHAT.caption.th ||
          message.draft.text === MOCK_RAIL_CHAT.caption.en
            ? pick(lang, MOCK_RAIL_CHAT.shortCaption.th, MOCK_RAIL_CHAT.shortCaption.en)
            : pick(lang, MOCK_RAIL_CHAT.shortCaption.th, MOCK_RAIL_CHAT.shortCaption.en);
        updateMessage(message.id, { draft: { ...message.draft, text } });
        return;
      }
      void submitPrompt(pick(lang, "ย่อข้อความนี้ให้สั้นลง", "Make this shorter"));
    },
    [demo, lang, submitPrompt, updateMessage],
  );

  const translateDraft = useCallback(
    (message: RailMessage) => {
      if (!message.draft) return;
      if (demo) {
        const text =
          message.draft.text === MOCK_RAIL_CHAT.caption.th
            ? MOCK_RAIL_CHAT.caption.en
            : MOCK_RAIL_CHAT.caption.th;
        updateMessage(message.id, { draft: { ...message.draft, text } });
        return;
      }
      void submitPrompt(pick(lang, "แปลข้อความนี้เป็นอีกภาษา", "Translate this copy"));
    },
    [demo, lang, submitPrompt, updateMessage],
  );

  const signInDemo = useCallback(
    (href: string) => {
      void href;
      const question = lastQuestionRef.current;
      const nextScope = `mockup|member|${demoWorkspace}`;
      try {
        window.sessionStorage.removeItem(conversationStorageKey(scopeRef.current));
      } catch {
        // storage unavailable
      }
      scopeRef.current = nextScope;
      setSession({
        mode: "member",
        signedIn: true,
        workspaceName:
          demoWorkspace === "b"
            ? MOCK_RAIL_CHAT.secondWorkspace.name
            : MOCK_RAIL_CHAT.workspace.name,
        scope: nextScope,
      });
      setDemoMode("member");
      if (!question) return;
      const assistantId = newId("assistant");
      setMessages([
        { id: newId("user"), role: "user", text: question },
        { id: assistantId, role: "assistant", text: "", pending: true, question },
      ]);
      setDraft("");
      void runDemoTurn(question, assistantId, "member");
    },
    [demoWorkspace, runDemoTurn],
  );

  const onPanelKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePanel();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      // Docked on desktop: let Tab/Shift+Tab traverse between Raily and the
      // report instead of trapping. The compact panel keeps its focus trap.
      if (docked && canDock) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),summary,textarea:not([disabled]),select:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [closePanel, docked, canDock],
  );

  const onSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void submitPrompt(draft);
    },
    [draft, submitPrompt],
  );

  if (hidden || (variant === "live" && !overview)) return null;
  const opensBusinessChat = overview && !open;

  const sessionLabel = demo
    ? demoMode === "member"
      ? demoWorkspace === "b"
        ? MOCK_RAIL_CHAT.secondWorkspace.name
        : MOCK_RAIL_CHAT.workspace.name
      : t("ผู้เยี่ยมชม")
    : session.mode === "member"
      ? (session.workspaceName ?? t("สมาชิก"))
      : t("ผู้เยี่ยมชม");
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  const followUps = lastAssistant?.actions?.filter((action) => action.kind === "follow_up") ?? [];
  const linkActions = lastAssistant?.actions?.filter((action) => action.kind !== "follow_up") ?? [];
  const showGreeting = messages.length === 0;

  const launcher = (
    <button
      ref={launcherRef}
      type="button"
      className="rail-launcher"
      popoverTarget={opensBusinessChat ? "raily" : undefined}
      aria-expanded={opensBusinessChat ? undefined : open}
      aria-controls={opensBusinessChat ? "raily" : "rail-panel"}
      aria-label={t("เปิดแชตกับ Raily ผู้ช่วย AI")}
      onClick={() => {
        if (opensBusinessChat) return;
        if (open) closePanel();
        else {
          setOpen(true);
          setUnread(false);
          if (!demo) void refreshSession();
        }
      }}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z" />
      </svg>
      <span className="rail-launcher-label">Raily</span>
      {unread ? (
        <>
          <span className="rail-launcher-dot" aria-hidden="true" />
          <span className="visually-hidden">{t("มีคำตอบใหม่")}</span>
        </>
      ) : null}
    </button>
  );
  if (variant === "live") return <div className="rail-widget">{launcher}</div>;

  return (
    <div className="rail-widget">
      {launcher}

      <section
        id="rail-panel"
        ref={panelRef}
        className="rail-panel"
        role="dialog"
        aria-modal="false"
        aria-labelledby="rail-title"
        data-open={open ? "true" : "false"}
        data-docked={docked && canDock ? "true" : "false"}
        hidden={!open}
        onKeyDown={onPanelKeyDown}
      >
        <header className="rail-head">
          <span className="rail-avatar" aria-hidden="true">
            R
          </span>
          <div className="rail-head-title">
            <h2 id="rail-title">Raily</h2>
            <span>
              {t("ผู้ช่วย AI")} · {sessionLabel}
            </span>
          </div>
          <div className="rail-head-actions">
            <button
              type="button"
              className="rail-icon-btn"
              onClick={handleClear}
              aria-label={t("เริ่มแชตใหม่")}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M3 6h18M8 6V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1M6 6l1 14h10l1-14" />
              </svg>
            </button>
            {canDock ? (
              <button
                type="button"
                className="rail-icon-btn rail-dock-btn"
                aria-pressed={docked}
                aria-label={
                  docked
                    ? pick(lang, "ย่อกลับเป็นหน้าต่างลอย", "Return to compact view")
                    : pick(lang, "ขยายชิดขวา", "Dock beside report")
                }
                title={
                  docked
                    ? pick(lang, "ย่อกลับเป็นหน้าต่างลอย", "Return to compact view")
                    : pick(lang, "ขยายชิดขวา", "Dock beside report")
                }
                onClick={() => setDocked((value) => !value)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  {docked ? (
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  ) : (
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  )}
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              className="rail-icon-btn"
              onClick={closePanel}
              aria-label={t("ย่อแชต")}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M5 12h14" />
              </svg>
            </button>
          </div>
        </header>

        <div className="visually-hidden" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>

        {!online ? (
          <p className="rail-banner rail-banner-offline" role="status">
            {t("ออฟไลน์อยู่ — ข้อความร่างถูกเก็บไว้")}
          </p>
        ) : null}
        {banner ? (
          <div
            className={`rail-banner rail-banner-${banner.kind}`}
            role={banner.kind === "error" ? "alert" : "status"}
          >
            <span>{pick(lang, banner.textTh, banner.textEn)}</span>
            {banner.kind === "rate" ? (
              <button
                type="button"
                className="rail-inline-btn"
                disabled={retryIn > 0}
                onClick={() => void submitPrompt(lastQuestionRef.current)}
              >
                {retryIn > 0
                  ? pick(lang, `รออีก ${retryIn} วินาที`, `Retry in ${retryIn}s`)
                  : t("ลองใหม่")}
              </button>
            ) : null}
          </div>
        ) : null}
        {demo ? <p className="rail-demo-note">{t("โหมดตัวอย่าง — ข้อมูลคงที่ ไม่มีการเรียก API")}</p> : null}

        <div className="rail-scroll" ref={scrollRef} onScroll={onScroll}>
          {showGreeting ? (
            <div className="rail-greeting">
              <div className="rail-intro">
                <span className="rail-avatar rail-avatar-lg" aria-hidden="true">
                  R
                </span>
                <p>
                  {pick(
                    lang,
                    "สวัสดีค่ะ ฉันคือ Raily ผู้ช่วย AI ของ TrendRail — จะถามเรื่องธุรกิจหรือให้ช่วยร่างข้อความก็ได้ค่ะ",
                    "Hi, I'm Raily, TrendRail's AI assistant. Ask about your business or ask me to draft something.",
                  )}
                </p>
              </div>
              <fieldset className="rail-chips" aria-label={t("คำถามเริ่มต้น")}>
                <legend>{t("คำถามเริ่มต้น")}</legend>
                {starters.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    className="rail-chip"
                    onClick={() => void submitPrompt(pick(lang, chip.promptTh, chip.promptEn))}
                  >
                    {pick(lang, chip.textTh, chip.textEn)}
                  </button>
                ))}
              </fieldset>
              <fieldset className="rail-chips" aria-label={t("เมนูเริ่มต้น")}>
                <legend>{t("เมนูเริ่มต้น")}</legend>
                {RAIL_WELCOME_INTENTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="rail-chip"
                    onClick={() => void submitPrompt(pick(lang, item.promptTh, item.promptEn))}
                  >
                    {pick(lang, item.labelTh, item.labelEn)}
                  </button>
                ))}
              </fieldset>
            </div>
          ) : null}

          {messages.map((message) => (
            <article
              key={message.id}
              data-msg-id={message.id}
              className="rail-msg"
              data-role={message.role}
            >
              {message.role === "user" ? (
                <p className="rail-bubble">{message.text}</p>
              ) : (
                <div className="rail-answer">
                  {message.cacheHit ? <span className="rail-badge">{t("ตอบทันที")}</span> : null}
                  {message.verification ? (
                    <span
                      className={`rail-badge ${message.verification === "verified" ? "rail-badge-verified" : "rail-badge-abstained"}`}
                    >
                      {message.verification === "verified"
                        ? t("ตรวจสอบจากหลักฐานแล้ว")
                        : t("ยังยืนยันไม่ครบ")}
                    </span>
                  ) : null}
                  {message.memorySaved ? (
                    <span className="rail-badge">{t("จดจำความต้องการแล้ว")}</span>
                  ) : null}
                  {message.text ? (
                    <p className="rail-answer-text">
                      {renderRich(message.text)}
                      {message.pending ? (
                        <span className="rail-streaming-dot" aria-hidden="true" />
                      ) : null}
                    </p>
                  ) : null}
                  {message.permission ? (
                    <fieldset
                      className="rail-permission"
                      aria-label={t("ขออนุญาตค้นหาข้อมูลจากภายนอก")}
                    >
                      <p>{pick(lang, message.permission.textTh, message.permission.textEn)}</p>
                      <p className="rail-permission-terms">
                        {pick(lang, "คำค้น", "Search terms")}:{" "}
                        <code>{message.permission.publicTerms}</code>
                      </p>
                      {message.permission.status === "approved" ? (
                        <p className="rail-permission-outcome" data-decision="approved">
                          {pick(lang, "อนุมัติค้นหาเพิ่มจากเว็บแล้ว", "Web search approved")}
                        </p>
                      ) : message.permission.status === "declined" ? (
                        <p className="rail-permission-outcome" data-decision="declined">
                          {pick(
                            lang,
                            "ปฏิเสธการค้นเว็บแล้ว — คงบทสนทนาเดิม",
                            "Search declined — keeping conversation",
                          )}
                        </p>
                      ) : message.permission.status === "expired" ? (
                        <p className="rail-permission-outcome" data-decision="expired">
                          {pick(
                            lang,
                            "คำขออนุมัตินี้หมดอายุหรือเปลี่ยนขอบเขตแล้ว — กรุณาถามใหม่",
                            "Approval expired or scope changed — ask again.",
                          )}
                        </p>
                      ) : (
                        <div className="rail-chips">
                          <button
                            type="button"
                            className="rail-chip rail-chip-primary"
                            disabled={
                              busy ||
                              sendingRef.current ||
                              message.permission.status === "submitting"
                            }
                            onClick={() =>
                              void submitPrompt(
                                pick(lang, "ใช่ ค้นหาเพิ่มจากเว็บ", "Yes, search external sources"),
                                {
                                  assistantId: message.id,
                                  preservePermission: true,
                                  mode: "workspace",
                                  webDecision: "approve",
                                  approvalFor: message.permission?.question ?? "",
                                  approvalTicket: message.permission?.approvalTicket,
                                  permissionScope: message.permission?.scope,
                                  permissionScopeEpoch: message.permission?.scopeEpoch,
                                },
                              )
                            }
                          >
                            {t("ค้นหาเพิ่มจากเว็บ")}
                          </button>
                          <button
                            type="button"
                            className="rail-chip"
                            disabled={
                              busy ||
                              sendingRef.current ||
                              message.permission.status === "submitting"
                            }
                            onClick={() =>
                              void submitPrompt(pick(lang, "ไม่ต้องค้นหาเพิ่ม", "No, thanks"), {
                                assistantId: message.id,
                                preservePermission: true,
                                mode: "workspace",
                                webDecision: "decline",
                                approvalFor: message.permission?.question ?? "",
                                approvalTicket: message.permission?.approvalTicket,
                                permissionScope: message.permission?.scope,
                                permissionScopeEpoch: message.permission?.scopeEpoch,
                              })
                            }
                          >
                            {t("ไม่ต้องค้นหาเพิ่ม")}
                          </button>
                        </div>
                      )}
                    </fieldset>
                  ) : null}
                  {message.evidence?.length ? (
                    <details className="rail-evidence">
                      <summary>
                        <span>{t("หลักฐานที่ใช้")}</span>
                        <span>{message.evidence.length}</span>
                      </summary>
                      <ul>
                        {message.evidence.map((item) => {
                          const href = evidenceHref(item);
                          return (
                            <li key={item.id}>
                              {href ? (
                                href.startsWith("/") ? (
                                  <Link href={href}>{item.title}</Link>
                                ) : (
                                  <a href={href} target="_blank" rel="noreferrer noopener">
                                    {item.title}
                                  </a>
                                )
                              ) : (
                                <strong>{item.title}</strong>
                              )}
                              <span className="rail-source-meta">
                                {item.id} · {t("ตรวจเมื่อ")} {formatSourceDate(item.checkedAt, lang)}
                              </span>
                              {item.excerpt ? <p>{item.excerpt}</p> : null}
                            </li>
                          );
                        })}
                      </ul>
                    </details>
                  ) : null}
                  {message.citations?.length ? (
                    <details className="rail-citations">
                      <summary>{t("อ้างอิงคำตอบ")}</summary>
                      <ol>
                        {message.citations.map((citation) => (
                          <li key={`${citation.claim}-${citation.evidenceIds.join(",")}`}>
                            <p>{citation.claim}</p>
                            <span className="rail-source-meta">
                              {citation.evidenceIds.join(", ")}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : null}
                  {message.tools?.length ? (
                    <ul className="rail-tools" aria-label={t("การอ่านข้อมูลแบบไม่แก้ไข")}>
                      {message.tools.map((tool) => (
                        <li key={`${tool.tool}-${tool.evidenceIds.join(",")}`} data-ok={tool.ok}>
                          <span>{tool.ok ? t("อ่านได้") : t("อ่านไม่ได้")}</span>
                          <code>{tool.tool.replaceAll("_", " ")}</code>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {message.platformTools?.length ? (
                    <ul className="rail-platform-tools" aria-label={t("งานที่ Raily ทำบนแดชบอร์ด")}>
                      {message.platformTools.map((run) => (
                        <li
                          className="rail-platform-tool"
                          data-ok={run.ok}
                          key={`${message.id}-platform-${run.tool}-${run.href ?? run.summaryEn}`}
                        >
                          <strong>{pick(lang, run.titleTh, run.titleEn)}</strong>
                          <p>{pick(lang, run.summaryTh, run.summaryEn)}</p>
                          <span className="rail-platform-tool-foot">
                            <span className="rail-platform-tool-state">
                              {run.ok
                                ? pick(lang, "สำเร็จ", "Done")
                                : pick(lang, "ไม่สำเร็จ", "Failed")}
                            </span>
                            {run.href ? (
                              <Link href={run.href}>
                                {pick(lang, "เปิดบนแดชบอร์ด", "Open on dashboard")}
                              </Link>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {message.cards?.map((card) => (
                    <RailCard
                      key={`${message.id}-${card.kind}-${card.titleEn}`}
                      card={card}
                      lang={lang}
                      t={t}
                    />
                  ))}
                  {message.handoff ? (
                    <RailHandoffCard
                      handoff={message.handoff}
                      messageId={message.id}
                      copiedId={copiedId}
                      lang={lang}
                      t={t}
                      onCopy={(value, id) => void copyText(value, id)}
                    />
                  ) : null}
                  {message.sources?.length ? (
                    <ul className="rail-sources" aria-label={t("แหล่งข้อมูลเว็บ")}>
                      {message.sources.map((source) => (
                        <li key={source.url}>
                          <span className="rail-source rail-source-web">
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9" />
                              <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
                            </svg>
                            {t("เว็บสาธารณะ")}
                          </span>
                          <a href={source.url} target="_blank" rel="noreferrer noopener">
                            {source.title}
                          </a>
                          <span className="rail-source-meta">
                            {source.domain}
                            {source.published
                              ? ` · ${t("เผยแพร่")} ${formatSourceDate(source.published, lang)}`
                              : ""}
                            {source.checkedAt
                              ? ` · ${t("ตรวจเมื่อ")} ${formatSourceDate(source.checkedAt, lang)}`
                              : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {message.sourcesFailed ? (
                    <p className="rail-unknown" role="status">
                      {t("หลักฐานจากเว็บยังไม่ครบ — สิ่งที่อ่านได้แล้วยังอยู่ด้านบน")}
                    </p>
                  ) : null}
                  {message.draft ? (
                    <article className="rail-draft">
                      <div className="rail-draft-head">
                        <strong>{pick(lang, message.draft.titleTh, message.draft.titleEn)}</strong>
                        <button
                          type="button"
                          className="rail-inline-btn"
                          onClick={() => void copyText(message.draft?.text ?? "", message.id)}
                        >
                          {copiedId === message.id ? pick(lang, "คัดลอกแล้ว", "Copied") : t("คัดลอก")}
                        </button>
                      </div>
                      <p>{message.draft.text}</p>
                      <div className="rail-chips">
                        <button
                          type="button"
                          className="rail-chip"
                          onClick={() => shortenDraft(message)}
                        >
                          {pick(lang, "ย่อให้สั้นลง", "Shorten")}
                        </button>
                        <button
                          type="button"
                          className="rail-chip"
                          onClick={() => translateDraft(message)}
                        >
                          {pick(lang, "แปลภาษา", "Translate")}
                        </button>
                      </div>
                    </article>
                  ) : null}
                  {message.error ? (
                    <div className="rail-error" role="alert">
                      <p>{pick(lang, message.error.detailTh, message.error.detailEn)}</p>
                      <div className="rail-chips">
                        {message.error.retryAfterSec ? (
                          <span className="rail-source-meta">
                            {pick(
                              lang,
                              `ลองใหม่ได้ในอีก ${message.error.retryAfterSec} วินาที`,
                              `Retry in ${message.error.retryAfterSec} seconds`,
                            )}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="rail-chip rail-chip-primary"
                            disabled={busy}
                            onClick={() =>
                              void submitPrompt(
                                message.permission?.question ??
                                  message.question ??
                                  lastQuestionRef.current,
                                {
                                  assistantId: message.id,
                                  preservePermission: false,
                                },
                              )
                            }
                          >
                            {pick(lang, "ลองใหม่", "Retry")}
                          </button>
                        )}
                        <button
                          type="button"
                          className="rail-chip"
                          onClick={() => {
                            setDraft(
                              message.permission?.question ??
                                message.question ??
                                lastQuestionRef.current,
                            );
                            textareaRef.current?.focus();
                          }}
                        >
                          {t("แก้ไขคำถาม")}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {message.stopped ? (
                    <div className="rail-error" role="status">
                      <p>{t("หยุดรอคำตอบแล้ว — คำถามยังอยู่ กดลองใหม่ได้")}</p>
                      <button
                        type="button"
                        className="rail-chip rail-chip-primary"
                        disabled={busy}
                        onClick={() =>
                          void submitPrompt(message.question ?? lastQuestionRef.current, {
                            assistantId: message.id,
                          })
                        }
                      >
                        {pick(lang, "ลองใหม่", "Retry")}
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </article>
          ))}

          {status ? (
            <div className="rail-status" aria-hidden="true">
              <span className="rail-typing" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>
                {pick(lang, status.textTh, status.textEn)}
                {slow
                  ? ` — ${pick(lang, "ยังทำงานอยู่ ใช้เวลาอีกสักครู่", "still working, almost there")}`
                  : ""}
              </span>
            </div>
          ) : null}

          {!showGreeting && followUps.length ? (
            <fieldset className="rail-chips rail-follow-ups" aria-label={t("คำถามต่อเนื่อง")}>
              {followUps.map((action) => (
                <button
                  key={`${action.labelTh}-${action.promptEn ?? ""}`}
                  type="button"
                  className="rail-chip"
                  onClick={() =>
                    void submitPrompt(pick(lang, action.promptTh ?? "", action.promptEn ?? ""))
                  }
                >
                  {pick(lang, action.labelTh, action.labelEn)}
                </button>
              ))}
            </fieldset>
          ) : null}

          {!showGreeting && linkActions.length ? (
            <div className="rail-chips">
              {linkActions.map((action) =>
                demo && action.kind === "sign_in" ? (
                  <button
                    key={action.labelTh}
                    type="button"
                    className="rail-chip rail-chip-primary"
                    onClick={() => signInDemo(action.href ?? "")}
                  >
                    {pick(lang, action.labelTh, action.labelEn)}
                  </button>
                ) : (
                  <Link
                    key={action.labelTh}
                    href={action.href ?? "/live"}
                    className="rail-chip rail-chip-primary"
                  >
                    {pick(lang, action.labelTh, action.labelEn)}
                  </Link>
                ),
              )}
            </div>
          ) : null}

          {demo ? (
            <details className="rail-demo">
              <summary>{t("ตัวควบคุมเดโม")}</summary>
              <div className="rail-demo-body">
                <fieldset className="rail-chips" aria-label={t("คำถามตัวอย่าง")}>
                  {MOCK_RAIL_CHAT.starterChips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      className="rail-chip"
                      onClick={() => void submitPrompt(pick(lang, chip.promptTh, chip.promptEn))}
                    >
                      {pick(lang, chip.textTh, chip.textEn)}
                    </button>
                  ))}
                </fieldset>
                <fieldset className="rail-chips" aria-label={t("สถานะผู้ใช้ตัวอย่าง")}>
                  <button
                    type="button"
                    className={demoMode === "guest" ? "rail-chip rail-chip-active" : "rail-chip"}
                    aria-pressed={demoMode === "guest"}
                    onClick={() => setDemoMode("guest")}
                  >
                    {t("ผู้เยี่ยมชม")}
                  </button>
                  <button
                    type="button"
                    className={demoMode === "member" ? "rail-chip rail-chip-active" : "rail-chip"}
                    aria-pressed={demoMode === "member"}
                    onClick={() => setDemoMode("member")}
                  >
                    {t("สมาชิก")}
                  </button>
                  <button
                    type="button"
                    className={demoWorkspace === "a" ? "rail-chip rail-chip-active" : "rail-chip"}
                    aria-pressed={demoWorkspace === "a"}
                    onClick={() => setDemoWorkspace("a")}
                  >
                    {t("พื้นที่ทำงาน A")}
                  </button>
                  <button
                    type="button"
                    className={demoWorkspace === "b" ? "rail-chip rail-chip-active" : "rail-chip"}
                    aria-pressed={demoWorkspace === "b"}
                    onClick={() => setDemoWorkspace("b")}
                  >
                    {t("พื้นที่ทำงาน B")}
                  </button>
                </fieldset>
                <fieldset className="rail-chips" aria-label={t("สถานการณ์ตัวอย่าง")}>
                  {(
                    [
                      ["normal", "ปกติ"],
                      ["slow", "ค้นเว็บช้า"],
                      ["search_error", "ค้นเว็บล้มเหลว"],
                      ["expired", "โปรหมดอายุ"],
                      ["escalation", "ส่งต่อเจ้าหน้าที่"],
                      ["outage", "ผู้ให้บริการล่ม"],
                      ["knowledge", lang === "th" ? "หลักฐาน/เครื่องมือ" : "Evidence/tools"],
                      ["partial", lang === "th" ? "หลักฐานบางส่วน" : "Partial evidence"],
                      ["lexical", lang === "th" ? "ค้นหาคำจากรายการ" : "Lexical lookup"],
                      ["memory", lang === "th" ? "จดจำความต้องการ" : "Memory"],
                      ["verifier_failure", lang === "th" ? "ยืนยันไม่ครบ" : "Verifier abstains"],
                      ["fallback", lang === "th" ? "ระบบค้นหาล้มเหลว" : "Retrieval fallback"],
                    ] as Array<[DemoScenario, string]>
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={
                        demoScenario === value ? "rail-chip rail-chip-active" : "rail-chip"
                      }
                      aria-pressed={demoScenario === value}
                      onClick={() => setDemoScenario(value)}
                    >
                      {t(label)}
                    </button>
                  ))}
                </fieldset>
                <p>{t("ปุ่มเหล่านี้สลับสถานะตัวอย่างเท่านั้น ไม่เรียก API และไม่บันทึกข้อมูล")}</p>
              </div>
            </details>
          ) : null}
        </div>

        {newReply ? (
          <button type="button" className="rail-new-reply" onClick={scrollToBottom}>
            {pick(lang, "ข้ามไปล่าสุด", "Jump to latest")} ↓
          </button>
        ) : null}

        {undo ? (
          <div className="rail-undo" role="status">
            <span>{t("ล้างบทสนทนาแล้ว")}</span>
            <button type="button" className="rail-inline-btn" onClick={handleUndo}>
              {t("เลิกทำ")}
            </button>
          </div>
        ) : null}

        <div className="rail-mode-row">
          <span className="rail-mode-label">
            {pick(lang, "โหมด:", "Mode:")}{" "}
            <strong>
              {focusMode && (demo ? demoMode === "member" : session.mode === "member")
                ? t("โฟกัสพื้นที่ทำงาน")
                : pick(lang, "ทั่วไป (Global)", "Global")}
            </strong>
          </span>
          {(demo ? demoMode === "member" : session.mode === "member") ? (
            <button
              type="button"
              className={focusMode ? "rail-chip rail-chip-active" : "rail-chip"}
              aria-pressed={focusMode}
              onClick={() => setFocusMode((value) => !value)}
            >
              {t("โฟกัสพื้นที่ทำงาน")}
            </button>
          ) : null}
        </div>

        <form className="rail-composer" onSubmit={onSubmit}>
          <label className="visually-hidden" htmlFor="rail-input">
            {t("พิมพ์คำถามถึง Raily")}
          </label>
          <textarea
            id="rail-input"
            ref={textareaRef}
            rows={1}
            value={draft}
            maxLength={MAX_MESSAGE}
            placeholder={t("ถามเกี่ยวกับธุรกิจของคุณ…")}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey) return;
              if (event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
          <div className="rail-composer-actions">
            <span className="rail-counter" aria-live="off">
              {draft.length > MAX_MESSAGE * 0.8 ? `${draft.length}/${MAX_MESSAGE}` : ""}
            </span>
            {busy ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={stop}>
                {t("หยุด")}
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!draft.trim() || retryIn > 0 || !online}
              >
                {t("ส่ง")}
              </button>
            )}
          </div>
        </form>

        <p className="rail-foot">{t("Raily เป็น AI — ตรวจสอบข้อมูลสำคัญก่อนตัดสินใจ")}</p>
      </section>
    </div>
  );
}
