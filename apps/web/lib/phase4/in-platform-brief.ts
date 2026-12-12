/**
 * In-platform Morning Brief (Step 2).
 *
 * Pure builders plus a Supabase server reader for the `/live` Morning Brief
 * card. Signals come only from verified Central chunks
 * (`central_knowledge_chunks` with `confidence_tier` `high_consensus` or
 * `corroborated`) whose `sources` carry a parseable HTTPS URL: the primary
 * verified source is the first such URL, chunks without one are dropped, and
 * chunks sharing a primary URL are deduplicated (a non-digest chunk wins over
 * a `Weekly Industry Digest` entry for the same URL, and nested digest
 * prefixes are stripped from the surviving text). Survivors are ranked with
 * `scoreSignalAgainstPersona` from `@/lib/workspace-rag/persona-matcher`.
 *
 * The calendar strip reuses `thaiMarketingWeek` from
 * `@/lib/forecast/thai-calendar` (the single source of truth for Bangkok
 * marketing moments) across the current and upcoming weeks, keeping moments
 * inside the requested window and collapsing consecutive `payday` days to
 * the first upcoming day so the strip stays scannable.
 *
 * `loadInPlatformMorningBrief` reads the freshest 24 verified chunks through
 * `supabaseAdmin()` — no live LLM call on page load. A DB read failure is
 * reported as `unavailable: true` with no signals, which stays distinct from
 * a confirmed zero-signal result (`unavailable: false`, `signals: []`).
 * Calendar moments are pure local data, so they are returned either way.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { type ThaiCalendarLabelKind, thaiMarketingWeek } from "@/lib/forecast/thai-calendar";
import { supabaseAdmin } from "@/lib/supabase/server";
import { type PersonaLike, scoreSignalAgainstPersona } from "@/lib/workspace-rag/persona-matcher";

export const IN_PLATFORM_BRIEF_SIGNAL_LIMIT = 3;
export const IN_PLATFORM_BRIEF_CHUNK_LIMIT = 24;
export const IN_PLATFORM_BRIEF_CALENDAR_DAYS = 14;
export const IN_PLATFORM_BRIEF_CALENDAR_CAP = 6;
export const IN_PLATFORM_BRIEF_CHAT_PATH = "/live/chat";

const VERIFIED_TIERS = new Set(["high_consensus", "corroborated"]);
const DAY_MS = 86_400_000;

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** A Central chunk as read from `central_knowledge_chunks` (snake_case) or a camelCase twin. */
export type InPlatformBriefChunk = {
  id?: unknown;
  cluster_key?: unknown;
  clusterKey?: unknown;
  title?: unknown;
  summary?: unknown;
  lane?: unknown;
  confidence_tier?: unknown;
  confidenceTier?: unknown;
  source_count?: unknown;
  sourceCount?: unknown;
  sources?: unknown;
  published_at?: unknown;
  publishedAt?: unknown;
  [key: string]: unknown;
};

export type InPlatformBriefSignal = {
  id: string;
  title: string;
  summary: string;
  confidenceTier: string;
  verifiedSourceCount: number;
  sourceUrl: string;
  sourceDomain: string;
  publishedAt: string | null;
  matchedTerms: string[];
  chatPrompt: string;
};

export type InPlatformCalendarMoment = {
  date: string;
  daysUntil: number;
  kind: ThaiCalendarLabelKind;
  labelTh: string;
  labelEn: string;
  chatPrompt: string;
};

export type InPlatformMorningBrief = {
  generatedDate: string;
  signals: InPlatformBriefSignal[];
  calendarMoments: InPlatformCalendarMoment[];
  unavailable: boolean;
};

export type LoadInPlatformMorningBriefOptions = {
  workspaceId?: string | null;
  persona?: PersonaLike | null;
  now?: Date;
  /** Supabase client override for tests; defaults to `supabaseAdmin()`. */
  client?: SupabaseClient;
  /** Alias for `client`. */
  db?: SupabaseClient;
};

type VerifiedSource = {
  url: string;
  sourceDomain: string;
  publishedAt: string | null;
};

function chunkField(chunk: InPlatformBriefChunk, snake: string, camel: string): unknown {
  return chunk[snake] ?? chunk[camel];
}

function chunkTier(chunk: InPlatformBriefChunk): string {
  return cleanString(chunkField(chunk, "confidence_tier", "confidenceTier"));
}

function chunkClusterKey(chunk: InPlatformBriefChunk): string {
  return cleanString(chunkField(chunk, "cluster_key", "clusterKey"));
}

/** True for Weekly Industry Digest chunks (digest title, `digest-` cluster key, or digest lane). */
function isWeeklyDigestChunk(chunk: InPlatformBriefChunk): boolean {
  return (
    cleanString(chunk.title).startsWith("Weekly Industry Digest") ||
    chunkClusterKey(chunk).startsWith("digest-") ||
    cleanString(chunk.lane) === "digest"
  );
}

/**
 * Strip nested `- Weekly Industry Digest — <lane> (<week>): - ` prefixes (the
 * digest title followed by its first bullet line) wherever they appear,
 * leaving the underlying item text. Mirrors the free-chat fallback cleanup.
 */
function cleanWeeklyDigestPrefixes(text: string): string {
  let output = text;
  let previous = "";
  while (output !== previous) {
    previous = output;
    output = output.replace(
      /Weekly Industry Digest\s*[—–-]\s*[^()]+?\([^)]*\)\s*:\s*(?:-\s*)?/g,
      "",
    );
  }
  return output
    .replace(/\s+/g, " ")
    .trim()
    .replace(/:\s+-\s+/g, ": ")
    .replace(/^(?:-\s+)+/, "")
    .trim();
}

/**
 * Verified sources of a chunk: parseable HTTPS URLs only, deduplicated by
 * URL in first-seen order. Anything else never becomes a clickable source.
 */
function verifiedSourcesOf(chunk: InPlatformBriefChunk): VerifiedSource[] {
  const rawSources = Array.isArray(chunk.sources) ? chunk.sources : [];
  const seen = new Set<string>();
  const verified: VerifiedSource[] = [];
  for (const raw of rawSources) {
    let urlText = "";
    let domainText = "";
    let publishedText = "";
    if (typeof raw === "string") {
      urlText = raw.trim();
    } else {
      const record = recordOf(raw);
      if (!record) continue;
      urlText = cleanString(record.url || record.canonical_url || record.href);
      domainText = cleanString(record.source_domain || record.sourceDomain || record.domain);
      const published = record.published_at ?? record.publishedAt ?? null;
      if (typeof published === "string") publishedText = published.trim();
      else if (published instanceof Date && Number.isFinite(published.getTime())) {
        publishedText = published.toISOString();
      }
    }
    if (!urlText) continue;
    let parsed: URL;
    try {
      parsed = new URL(urlText);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:") continue;
    if (seen.has(urlText)) continue;
    seen.add(urlText);
    verified.push({
      url: urlText,
      sourceDomain: domainText.toLowerCase() || parsed.hostname.toLowerCase(),
      publishedAt: publishedText || null,
    });
  }
  return verified;
}

function chunkPublishedAt(chunk: InPlatformBriefChunk): string | null {
  const value = chunkField(chunk, "published_at", "publishedAt");
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  return null;
}

/**
 * Cleaned display title/summary for a chunk. Digest prefixes are stripped;
 * a digest-only chunk whose title is still the bare digest masthead takes
 * its title (and remainder summary) from the first bullet instead.
 */
function cleanedTitleSummary(chunk: InPlatformBriefChunk): { title: string; summary: string } {
  let title = cleanWeeklyDigestPrefixes(cleanString(chunk.title));
  let summary = cleanWeeklyDigestPrefixes(cleanString(chunk.summary));
  if (isWeeklyDigestChunk(chunk) && title.startsWith("Weekly Industry Digest")) {
    const bullet = summary.replace(/^(?:-\s+)+/, "").trim();
    const separator = bullet.indexOf(": ");
    const derivedTitle = separator > 0 ? bullet.slice(0, separator).trim() : "";
    if (derivedTitle) {
      title = derivedTitle;
      summary = bullet.slice(separator + 2).trim();
    } else {
      title = bullet.slice(0, 120);
      summary = "";
    }
  } else if (summary.startsWith(`${title}: `)) {
    summary = summary.slice(title.length + 2).trim();
  }
  return { title, summary };
}

/** Trim `text` to `maxLength` at the last whitespace boundary (no mid-word cut). */
function truncateAtWordBoundary(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const capped = text.slice(0, maxLength);
  let boundary = -1;
  for (let index = capped.length - 1; index >= 0; index -= 1) {
    if (/\s/.test(capped.charAt(index))) {
      boundary = index;
      break;
    }
  }
  return (boundary > 0 ? capped.slice(0, boundary) : capped).trimEnd();
}

function signalChatPrompt(title: string, summary: string, sourceUrl: string): string {
  const sourceLine = `แหล่งที่มา: ${sourceUrl}`;
  let intro = `ช่วยสรุปสัญญาณตลาดนี้และเสนอสิ่งที่ธุรกิจของฉันควรทำต่อ: ${title}`;
  let summaryText = summary && summary !== title ? summary : "";
  if (summaryText.length > 220) {
    summaryText = `${truncateAtWordBoundary(summaryText, 220)}…`;
  }
  const build = () => [intro, ...(summaryText ? [summaryText] : []), sourceLine].join("\n");
  let prompt = build();
  if (prompt.length <= 500) return prompt;

  // Still over budget (long title/URL): shrink the summary first, keeping "…".
  if (summaryText) {
    const budget = 500 - intro.length - sourceLine.length - 2 - 1;
    summaryText = budget > 0 ? `${truncateAtWordBoundary(summaryText, budget)}…` : "";
    prompt = build();
    if (prompt.length <= 500) return prompt;
  }

  // Last resort: cap the intro at a word boundary so the source line survives.
  const introBudget = 500 - sourceLine.length - 1 - (summaryText ? summaryText.length + 1 : 0);
  if (introBudget > 0 && intro.length > introBudget) {
    intro = truncateAtWordBoundary(intro, introBudget);
    prompt = build();
  }
  return prompt.length <= 500 ? prompt : prompt.slice(0, 500);
}

function tierRank(tier: string): number {
  return tier === "high_consensus" ? 0 : 1;
}

/**
 * Select up to `limit` (default 3) persona-ranked brief signals from Central
 * chunks. Only `high_consensus` / `corroborated` chunks with a verified
 * primary HTTPS source survive; duplicates by primary URL prefer the
 * non-digest chunk (with digest prefixes stripped either way).
 */
export function selectInPlatformBriefSignals(
  chunks: readonly InPlatformBriefChunk[] | null | undefined,
  persona: PersonaLike | null | undefined,
  limit = IN_PLATFORM_BRIEF_SIGNAL_LIMIT,
): InPlatformBriefSignal[] {
  const capped = Number.isFinite(limit)
    ? Math.max(0, Math.trunc(limit))
    : IN_PLATFORM_BRIEF_SIGNAL_LIMIT;
  if (capped === 0) return [];

  type Candidate = {
    chunk: InPlatformBriefChunk;
    index: number;
    verified: VerifiedSource[];
    primary: VerifiedSource;
    isDigest: boolean;
  };
  const byPrimaryUrl = new Map<string, Candidate>();
  const usable = Array.isArray(chunks) ? chunks : [];
  for (let index = 0; index < usable.length; index += 1) {
    const chunk = usable[index];
    if (!recordOf(chunk)) continue;
    if (!VERIFIED_TIERS.has(chunkTier(chunk))) continue;
    const verified = verifiedSourcesOf(chunk);
    if (verified.length === 0) continue;
    const primary = verified[0];
    const candidate: Candidate = {
      chunk,
      index,
      verified,
      primary,
      isDigest: isWeeklyDigestChunk(chunk),
    };
    const existing = byPrimaryUrl.get(primary.url);
    if (!existing || (existing.isDigest && !candidate.isDigest)) {
      byPrimaryUrl.set(primary.url, candidate);
    }
  }

  const scored = [...byPrimaryUrl.values()].map((candidate) => {
    const { title, summary } = cleanedTitleSummary(candidate.chunk);
    const match = scoreSignalAgainstPersona(
      { title, summary, url: candidate.primary.url },
      persona ?? null,
    );
    const tier = chunkTier(candidate.chunk);
    const signal: InPlatformBriefSignal = {
      id:
        cleanString(candidate.chunk.id) ||
        chunkClusterKey(candidate.chunk) ||
        candidate.primary.url,
      title,
      summary,
      confidenceTier: tier,
      verifiedSourceCount: candidate.verified.length,
      sourceUrl: candidate.primary.url,
      sourceDomain: candidate.primary.sourceDomain,
      publishedAt: candidate.primary.publishedAt ?? chunkPublishedAt(candidate.chunk),
      matchedTerms: match.matchedTerms,
      chatPrompt: signalChatPrompt(title, summary, candidate.primary.url),
    };
    return { signal, score: match.score, index: candidate.index };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const tierDiff = tierRank(a.signal.confidenceTier) - tierRank(b.signal.confidenceTier);
    if (tierDiff !== 0) return tierDiff;
    if (b.signal.verifiedSourceCount !== a.signal.verifiedSourceCount) {
      return b.signal.verifiedSourceCount - a.signal.verifiedSourceCount;
    }
    const aTime = a.signal.publishedAt ? Date.parse(a.signal.publishedAt) : Number.NaN;
    const bTime = b.signal.publishedAt ? Date.parse(b.signal.publishedAt) : Number.NaN;
    const aMs = Number.isFinite(aTime) ? aTime : -Infinity;
    const bMs = Number.isFinite(bTime) ? bTime : -Infinity;
    if (bMs !== aMs) return bMs - aMs;
    return a.index - b.index;
  });

  return scored.slice(0, capped).map((entry) => entry.signal);
}

const BANGKOK_DATE_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Bangkok civil date (YYYY-MM-DD) of an instant. */
export function bangkokCivilDateString(now: Date): string {
  const parts = Object.fromEntries(
    BANGKOK_DATE_PARTS.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function civilDayMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function calendarChatPrompt(moment: { date: string; labelTh: string; labelEn: string }): string {
  return [
    `ช่วยวางแผนแคมเปญการตลาดสำหรับ${moment.labelTh} (${moment.date})`,
    `ไอเดียคอนเทนต์ โปรโมชัน และช่องทางที่ควรใช้ในช่วงนี้คืออะไร (${moment.labelEn})`,
  ]
    .join("\n")
    .slice(0, 500);
}

/**
 * Upcoming Bangkok marketing moments within the next `days` days (the
 * `days`-day window starting today, Bangkok), built from `thaiMarketingWeek`
 * across the current and upcoming weeks. Consecutive `payday` days collapse
 * to the first upcoming day; the result is capped at 6 moments.
 */
export function buildUpcomingThaiCalendarWindow(
  now: Date = new Date(),
  days = IN_PLATFORM_BRIEF_CALENDAR_DAYS,
): InPlatformCalendarMoment[] {
  const windowDays =
    Number.isFinite(days) && days > 0 ? Math.trunc(days) : IN_PLATFORM_BRIEF_CALENDAR_DAYS;
  const today = bangkokCivilDateString(now);
  const todayMs = civilDayMs(today);
  const windowEndMs = todayMs + (windowDays - 1) * DAY_MS;
  const windowEnd = new Date(windowEndMs).toISOString().slice(0, 10);

  const moments: InPlatformCalendarMoment[] = [];
  const seenDays = new Set<string>();
  let previousPaydayMs: number | null = null;

  let weekInstant = now;
  for (let guard = 0; guard < 64; guard += 1) {
    const week = thaiMarketingWeek(weekInstant);
    if (week.weekStartDate > windowEnd) break;
    for (const day of week.days) {
      if (seenDays.has(day.date)) continue;
      seenDays.add(day.date);
      const dayMs = civilDayMs(day.date);
      if (dayMs < todayMs || dayMs > windowEndMs) {
        // Past payday days never collapse the first upcoming payday day.
        continue;
      }
      const daysUntil = Math.round((dayMs - todayMs) / DAY_MS);
      for (const label of day.labels) {
        if (label.kind === "payday") {
          const consecutive = previousPaydayMs !== null && dayMs - previousPaydayMs === DAY_MS;
          previousPaydayMs = dayMs;
          if (consecutive) continue;
        }
        moments.push({
          date: day.date,
          daysUntil,
          kind: label.kind,
          labelTh: label.labelTh,
          labelEn: label.labelEn,
          chatPrompt: calendarChatPrompt({
            date: day.date,
            labelTh: label.labelTh,
            labelEn: label.labelEn,
          }),
        });
      }
      if (!day.labels.some((label) => label.kind === "payday")) {
        previousPaydayMs = null;
      }
    }
    weekInstant = new Date(weekInstant.getTime() + 7 * DAY_MS);
  }

  moments.sort((a, b) => a.date.localeCompare(b.date));
  return moments.slice(0, IN_PLATFORM_BRIEF_CALENDAR_CAP);
}

const BRIEF_CHUNK_COLUMNS =
  "id,cluster_key,title,summary,lane,confidence_tier,source_count,sources,published_at,updated_at";

/**
 * Load the in-platform Morning Brief for a workspace: the freshest 24
 * verified Central chunks ranked for `persona`, plus the upcoming Thai
 * calendar window. `workspaceId` is accepted for signature compatibility —
 * Central chunks are the shared pool, so the read is not workspace-scoped.
 * DB failures return `unavailable: true` (signals empty, calendar still
 * built locally) instead of throwing, so `/live` never breaks on this card.
 */
export async function loadInPlatformMorningBrief(
  options: LoadInPlatformMorningBriefOptions = {},
): Promise<InPlatformMorningBrief> {
  const now =
    options.now instanceof Date && Number.isFinite(options.now.getTime())
      ? options.now
      : new Date();
  let generatedDate: string;
  try {
    generatedDate = bangkokCivilDateString(now);
  } catch {
    generatedDate = bangkokCivilDateString(new Date());
  }

  let calendarMoments: InPlatformCalendarMoment[] = [];
  try {
    calendarMoments = buildUpcomingThaiCalendarWindow(now);
  } catch {
    calendarMoments = [];
  }

  void options.workspaceId;

  try {
    const db = options.client ?? options.db ?? supabaseAdmin();
    const { data, error } = await db
      .from("central_knowledge_chunks")
      .select(BRIEF_CHUNK_COLUMNS)
      .in("confidence_tier", ["high_consensus", "corroborated"])
      .order("published_at", { ascending: false })
      .limit(IN_PLATFORM_BRIEF_CHUNK_LIMIT);
    if (error) {
      return { generatedDate, signals: [], calendarMoments, unavailable: true };
    }
    const chunks = (Array.isArray(data) ? data : []) as InPlatformBriefChunk[];
    const signals = selectInPlatformBriefSignals(chunks, options.persona ?? null);
    return { generatedDate, signals, calendarMoments, unavailable: false };
  } catch {
    return { generatedDate, signals: [], calendarMoments, unavailable: true };
  }
}
