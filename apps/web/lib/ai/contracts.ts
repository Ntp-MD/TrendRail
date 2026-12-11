/**
 * Browser-safe AI & Brain contracts, validators, and JSON parsers.
 *
 * Pure module: NO `server-only`, Supabase, Node, or Next.js imports so both
 * Client Components and Server Actions validate against one contract.
 */

export const PROMPT_VERSION = "2026-11-brain-v1" as const;
export const PROFILE_BUDGET = 600;

export const BRAIN_MODES = ["owner", "client_api", "client_mcp"] as const;
export type BrainMode = (typeof BRAIN_MODES)[number];

export const BRAIN_PROVIDERS = [
  "sensenova",
  "gemini",
  "cloudflare",
  "openrouter",
  "external_mcp",
  "fallback",
  "fixture",
] as const;
export type BrainProvider = (typeof BRAIN_PROVIDERS)[number];

export type BrainProvenance = {
  mode: BrainMode;
  provider: BrainProvider;
  model?: string;
  promptVersion?: string;
  generatedAt?: string;
  actorId?: string;
};

export type BrowserAiErrorCode =
  | "missing_key"
  | "invalid_key"
  | "rate_limited"
  | "quota_exceeded"
  | "cors_or_network"
  | "unparseable"
  | "provider_error";

export type ResearchPlan = {
  question: string;
  goals: string[];
  competitors: string[];
  channels: string[];
  keywords: string[];
  gaps: string[];
};

export type CompetitorRecord = {
  id: string;
  workspaceId: string;
  name: string;
  aliases: string[];
  urls: string[];
  category: string;
  notes: string;
  confirmed: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CompetitorInput = {
  name: string;
  aliases?: string[];
  urls?: string[];
  category?: string;
  notes?: string;
  confirmed?: boolean;
};

export const PERSONA_AUTH_CHANNEL_KINDS = [
  "meta_ads",
  "tiktok_ads",
  "tiktok_account",
  "facebook_page",
  "instagram",
  "line_oa",
  "analytics",
  "marketplace",
  "other",
] as const;
export type PersonaAuthChannelKind = (typeof PERSONA_AUTH_CHANNEL_KINDS)[number];

export type PersonaAuthChannel = {
  kind: PersonaAuthChannelKind;
  label: string;
  url?: string | null;
  note?: string | null;
};

export const PERSONA_STATUSES = ["legacy_incomplete", "draft", "confirmed"] as const;
export type PersonaStatus = (typeof PERSONA_STATUSES)[number];

/** One business profile per workspace; empty fields mean "unknown". */
export type BusinessProfile = {
  business_name: string;
  products: string;
  audience: string;
  goals: string;
  market?: string | null;
  competitors?: string | null;
  tone?: string | null;
  website_url?: string | null;
  value_proposition?: string | null;
  watch_topics?: string[];
  /** Owner-managed negative filters (max 20 terms total); hard-reject matching signals. */
  excluded_topics?: string[];
  auth_channels?: PersonaAuthChannel[];
  /** Private workspace-only note; NEVER sent to public web search. */
  internal_notes?: string | null;
  persona_status?: PersonaStatus;
  onboarding_completed_at?: string | null;
};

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

export type ConclusionItem = SummarizeItem;

export type SummarizeInput = {
  items: SummarizeItem[];
  topTerms: [string, number][];
  /** Optional business context; prepended to the prompt when non-empty. */
  profile?: BusinessProfile | null;
};

/** Where a conclusion came from: fixture (test data), live LLM, or rule-based fallback. */
export type ConclusionSource = "fixture" | "llm" | "fallback";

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

export type ContentDraft = AiDraft;

/** Where a draft came from: fixture (test data), live LLM, or rule-based fallback. */
export type ContentSource = "fixture" | "llm" | "fallback";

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

/** Where a plan step came from: fixture (test data), live LLM, or rule-based fallback. */
export type PlanSource = "fixture" | "llm" | "fallback";

/** One step's generated payload (a step key is always present). */
export type PlanStepResult =
  | { strategy: PlanStrategy }
  | { pillars: PlanPillar[] }
  | { calendar: PlanDay[] };

/** SWOT analysis: 3 bullets per quadrant. */
export type AiSwot = {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
};

/** SWOT input: the same summary signal as summarize, plus optional profile. */
export type SwotInput = {
  items: SummarizeItem[];
  topTerms: [string, number][];
  /** Optional business context; prepended to the prompt when non-empty. */
  profile?: BusinessProfile | null;
};

/** Where a SWOT came from: fixture (test data), live LLM, or rule-based fallback. */
export type SwotSource = "fixture" | "llm" | "fallback";

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function nonEmptySwotList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((entry) => typeof entry === "string" && entry.trim().length > 0)
  );
}

export function isBrainMode(value: unknown): value is BrainMode {
  return typeof value === "string" && (BRAIN_MODES as readonly string[]).includes(value);
}

export function isBrainProvider(value: unknown): value is BrainProvider {
  return typeof value === "string" && (BRAIN_PROVIDERS as readonly string[]).includes(value);
}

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

export function isPlanStep(value: unknown): value is PlanStep {
  return typeof value === "string" && (PLAN_STEPS as readonly string[]).includes(value);
}

export function isPlanStrategy(value: unknown): value is PlanStrategy {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    nonEmptyString(record.summary) &&
    Array.isArray(record.angles) &&
    record.angles.length > 0 &&
    record.angles.every(nonEmptyString)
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
        nonEmptyString((entry as Record<string, unknown>).name) &&
        nonEmptyString((entry as Record<string, unknown>).idea) &&
        nonEmptyString((entry as Record<string, unknown>).imagePrompt),
    )
  );
}

export function isPlanCalendar(value: unknown): value is PlanDay[] {
  return (
    Array.isArray(value) &&
    value.length === 7 &&
    value.every(
      (entry) =>
        !!entry &&
        typeof entry === "object" &&
        nonEmptyString((entry as Record<string, unknown>).day) &&
        nonEmptyString((entry as Record<string, unknown>).pillar) &&
        nonEmptyString((entry as Record<string, unknown>).format) &&
        nonEmptyString((entry as Record<string, unknown>).topic),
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
  ) {
    return false;
  }
  if (
    record.competitors !== undefined &&
    record.competitors !== null &&
    typeof record.competitors !== "string"
  ) {
    return false;
  }
  if (record.market !== undefined && record.market !== null && typeof record.market !== "string") {
    return false;
  }
  if (record.tone !== undefined && record.tone !== null && typeof record.tone !== "string") {
    return false;
  }
  for (const field of [
    "website_url",
    "value_proposition",
    "internal_notes",
    "onboarding_completed_at",
  ] as const) {
    if (
      record[field] !== undefined &&
      record[field] !== null &&
      typeof record[field] !== "string"
    ) {
      return false;
    }
  }
  if (
    record.watch_topics !== undefined &&
    (!Array.isArray(record.watch_topics) ||
      !record.watch_topics.every((entry) => typeof entry === "string"))
  ) {
    return false;
  }
  if (
    record.excluded_topics !== undefined &&
    (!Array.isArray(record.excluded_topics) ||
      !record.excluded_topics.every((entry) => typeof entry === "string"))
  ) {
    return false;
  }
  if (record.auth_channels !== undefined) {
    if (!Array.isArray(record.auth_channels)) return false;
    for (const ch of record.auth_channels) {
      if (!ch || typeof ch !== "object") return false;
      const entry = ch as Record<string, unknown>;
      if (
        typeof entry.kind !== "string" ||
        !(PERSONA_AUTH_CHANNEL_KINDS as readonly string[]).includes(entry.kind)
      ) {
        return false;
      }
      if (!nonEmptyString(entry.label)) return false;
      if (entry.url !== undefined && entry.url !== null && typeof entry.url !== "string") {
        return false;
      }
      if (entry.note !== undefined && entry.note !== null && typeof entry.note !== "string") {
        return false;
      }
    }
  }
  if (
    record.persona_status !== undefined &&
    (typeof record.persona_status !== "string" ||
      !(PERSONA_STATUSES as readonly string[]).includes(record.persona_status))
  ) {
    return false;
  }
  return true;
}

/** Valid when all four quadrants hold exactly 3 non-empty bullets. */
export function isAiSwot(value: unknown): value is AiSwot {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    nonEmptySwotList(record.strengths) &&
    nonEmptySwotList(record.weaknesses) &&
    nonEmptySwotList(record.opportunities) &&
    nonEmptySwotList(record.threats)
  );
}

const SECRET_KEY_RE =
  /^(api[_-]?key|authorization|bearer|access[_-]?token|refresh[_-]?token|secret|client[_-]?secret|private[_-]?key|token|password|x-goog-api-key)$/i;
const SECRET_VALUE_RE =
  /(AIza[0-9A-Za-z_-]{20,}|sk-or-(?:v1-)?[0-9A-Za-z_-]{10,}|sk-[0-9A-Za-z_-]{20,}|Bearer\s+[0-9A-Za-z._-]{16,})/;

/** Reject payloads carrying API keys, bearer tokens, or credential fields. */
export function assertNoSecretsInPayload(
  value: unknown,
  depth = 0,
): { ok: true } | { ok: false; key: string } {
  if (depth > 16) return { ok: true };
  if (typeof value === "string") {
    if (SECRET_VALUE_RE.test(value)) return { ok: false, key: "credential_value" };
    return { ok: true };
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const check = assertNoSecretsInPayload(entry, depth + 1);
      if (!check.ok) return check;
    }
    return { ok: true };
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_RE.test(key.trim())) return { ok: false, key };
      const check = assertNoSecretsInPayload(entry, depth + 1);
      if (!check.ok) return check;
    }
  }
  return { ok: true };
}

/** Validate and normalize Brain provenance metadata; returns null if invalid or unsafe. */
export function validateProvenance(raw: unknown): BrainProvenance | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!assertNoSecretsInPayload(raw).ok) return null;
  const rec = raw as Record<string, unknown>;
  if (!isBrainMode(rec.mode) || !isBrainProvider(rec.provider)) return null;
  const out: BrainProvenance = { mode: rec.mode, provider: rec.provider };
  if (rec.model !== undefined) {
    if (typeof rec.model !== "string" || rec.model.trim().length > 160) return null;
    if (rec.model.trim()) out.model = rec.model.trim();
  }
  if (rec.promptVersion !== undefined) {
    if (typeof rec.promptVersion !== "string" || rec.promptVersion.trim().length > 80) return null;
    if (rec.promptVersion.trim()) out.promptVersion = rec.promptVersion.trim();
  }
  if (rec.generatedAt !== undefined) {
    if (typeof rec.generatedAt !== "string" || rec.generatedAt.trim().length > 64) return null;
    if (rec.generatedAt.trim()) out.generatedAt = rec.generatedAt.trim();
  }
  if (rec.actorId !== undefined) {
    if (typeof rec.actorId !== "string" || rec.actorId.trim().length > 128) return null;
    if (rec.actorId.trim()) out.actorId = rec.actorId.trim();
  }
  return out;
}

/** Split free-form competitor strings cleanly and deduplicate case-insensitively. */
export function parseCompetitorListText(raw: string): string[] {
  if (typeof raw !== "string") return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,;\n|]+/)) {
    const clean = part.trim().slice(0, 120);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function splitCleanList(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof raw === "string") {
    return raw
      .split(/[,;\n]+/)
      .map((entry) => entry.trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

/** Validate a workspace competitor record before writing to Postgres. */
export function validateCompetitorInput(raw: unknown):
  | {
      ok: true;
      value: {
        name: string;
        aliases: string[];
        urls: string[];
        category: string;
        notes: string;
        confirmed: boolean;
      };
    }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "ข้อมูลคู่แข่งไม่ถูกต้อง" };
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  if (!name) return { ok: false, error: "กรุณากรอกชื่อคู่แข่ง" };
  if (name.length > 120) {
    return { ok: false, error: "ชื่อคู่แข่งยาวเกินไป (ไม่เกิน 120 ตัวอักษร)" };
  }

  const rawUrls = splitCleanList(rec.urls, 20, 500);
  if (rawUrls.length > 10) {
    return { ok: false, error: "จำนวนลิงก์คู่แข่งต้องไม่เกิน 10 ลิงก์" };
  }
  const urls: string[] = [];
  for (const entry of rawUrls) {
    try {
      const parsed = new URL(entry);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { ok: false, error: "ลิงก์คู่แข่งต้องขึ้นต้นด้วย http:// หรือ https://" };
      }
      urls.push(parsed.toString());
    } catch {
      return { ok: false, error: "ลิงก์คู่แข่งต้องขึ้นต้นด้วย http:// หรือ https://" };
    }
  }

  const aliases = splitCleanList(rec.aliases, 10, 120);
  const category = typeof rec.category === "string" ? rec.category.trim() : "";
  if (category.length > 80) {
    return { ok: false, error: "หมวดหมู่ยาวเกินไป (ไม่เกิน 80 ตัวอักษร)" };
  }
  const notes = typeof rec.notes === "string" ? rec.notes.trim() : "";
  if (notes.length > 500) {
    return { ok: false, error: "หมายเหตุยาวเกินไป (ไม่เกิน 500 ตัวอักษร)" };
  }
  const confirmed = Boolean(rec.confirmed);

  return {
    ok: true,
    value: { name, aliases, urls, category, notes, confirmed },
  };
}

/** Concise non-secret provenance badge text for AI outputs and reports. */
export function formatProvenanceLabel(
  provenance: (Partial<BrainProvenance> & { origin?: string }) | null | undefined,
  lang: "th" | "en",
): string | null {
  if (!provenance) return null;
  if (provenance.origin === "fixture" || provenance.provider === "fixture") {
    return lang === "en" ? "Preview · Fixture" : "ตัวอย่าง · Fixture";
  }
  if (provenance.origin === "fallback" || provenance.provider === "fallback") {
    return lang === "en" ? "Fallback · Rule-based" : "สรุปอัตโนมัติ · ไม่ใช้ AI";
  }
  const modeText =
    provenance.mode === "client_api"
      ? "Client API"
      : provenance.mode === "client_mcp"
        ? "Client MCP"
        : provenance.mode === "owner" || provenance.origin === "llm"
          ? "Owner"
          : "";
  const providerText =
    provenance.provider === "sensenova"
      ? "SenseNova"
      : provenance.provider === "openrouter"
        ? "OpenRouter"
        : provenance.provider === "external_mcp"
          ? lang === "en"
            ? "JSON Bridge"
            : "สะพาน JSON"
          : provenance.provider === "cloudflare"
            ? "Cloudflare"
            : provenance.provider === "gemini" || provenance.origin === "llm"
              ? "Gemini"
              : "";
  if (!modeText && !providerText) return null;
  const base = [modeText, providerText].filter(Boolean).join(" · ");
  return provenance.model ? `${base} (${provenance.model})` : base;
}

export function stripJsonFences(text: string): string {
  return text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export function parseConclusion(text: string): AiConclusion | null {
  try {
    const parsed: unknown = JSON.parse(stripJsonFences(text));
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

export function parseContent(text: string): AiDraft | null {
  try {
    const parsed: unknown = JSON.parse(stripJsonFences(text));
    if (isAiDraft(parsed)) return { draft: parsed.draft.trim() };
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

export function parsePlanStrategy(text: string): { strategy: PlanStrategy } | null {
  const parsed = parsePlanStep(text, "strategy");
  return parsed && "strategy" in parsed ? parsed : null;
}

export function parsePlanPillars(text: string): { pillars: PlanPillar[] } | null {
  const parsed = parsePlanStep(text, "pillars");
  return parsed && "pillars" in parsed ? parsed : null;
}

export function parsePlanCalendar(text: string): { calendar: PlanDay[] } | null {
  const parsed = parsePlanStep(text, "calendar");
  return parsed && "calendar" in parsed ? parsed : null;
}

export function parsePlanStep(text: string, step: PlanStep): PlanStepResult | null {
  try {
    const parsed: unknown = JSON.parse(stripJsonFences(text));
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

export function parseSwot(text: string): AiSwot | null {
  try {
    const parsed: unknown = JSON.parse(stripJsonFences(text));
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
