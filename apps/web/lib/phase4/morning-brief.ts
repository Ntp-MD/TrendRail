/**
 * Proactive Morning Brief (Phase 4.1).
 *
 * Builds one workspace's daily brief: the top 3 persona-matched signals
 * (scored with the Phase 2.3 `scoreSignalAgainstPersona` matcher, including
 * its domain-disambiguation gate) plus competitor price/status updates.
 * Every item carries a deep link into Raily chat
 * (`/live/knowledge?handoffPrompt=...`), and the brief renders both an
 * Email HTML/text payload and a LINE OA Flex Message payload from the same
 * content. The one-click unsubscribe link
 * (`/api/brief/unsubscribe?token=...`) carries an HMAC-SHA256 signed token
 * (`signUnsubscribeToken` / `verifyUnsubscribeToken`, compared with
 * `timingSafeEqual`) so only the addressed workspace can be unsubscribed.
 *
 * Production delivery uses the optional Supabase-backed store in
 * `runMorningBriefCron`; offline tests inject a fake store and a fake
 * deliver hook, so no network, mailer, or database is needed.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";
import {
  type PersonaLike,
  type PersonaSignal,
  scoreSignalAgainstPersona,
} from "@/lib/workspace-rag/persona-matcher";

export const MORNING_BRIEF_TOP_SIGNAL_COUNT = 3;
export const MORNING_BRIEF_UNSUBSCRIBE_PATH = "/api/brief/unsubscribe";

export type MorningBriefWorkspaceInput = {
  id?: string;
  workspaceId?: string;
  workspace_id?: string;
  name?: string;
  workspaceName?: string;
  workspace_name?: string;
  [key: string]: unknown;
};

export type MorningBriefSignalInput = PersonaSignal & {
  id?: string;
  [key: string]: unknown;
};

export type MorningBriefCompetitorUpdateInput = {
  competitorName?: string;
  name?: string;
  competitor?: string;
  offerLabel?: string;
  offer_label?: string;
  label?: string;
  price?: number | string | null;
  previousPrice?: number | string | null;
  previous_price?: number | string | null;
  currency?: string;
  status?: string;
  url?: string;
  checkedAt?: string | null;
  excerpt?: string;
  [key: string]: unknown;
};

export type MorningBriefSignal = {
  signal: MorningBriefSignalInput;
  title: string;
  summary: string;
  url: string;
  score: number;
  priority: string;
  tier: string;
  cosineSimilarity: number;
  vectorScore: number;
  lexicalScore: number;
  domainScore: number;
  matchedTerms: string[];
  matched: string[];
  reasons: string[];
  domainMismatch: boolean;
  handoffPrompt: string;
  deepLink: string;
  link: string;
};

export type MorningBriefCompetitorUpdate = {
  competitorName: string;
  name: string;
  offerLabel: string;
  label: string;
  price: number | string | null;
  previousPrice: number | string | null;
  currency: string;
  status: string;
  url: string;
  checkedAt: string | null;
  excerpt: string;
  summary: string;
  handoffPrompt: string;
  deepLink: string;
  link: string;
};

export type MorningBriefEmail = {
  subject: string;
  html: string;
  text: string;
};

export type LineFlexMessage = {
  type: "flex";
  altText: string;
  contents: Record<string, unknown>;
};

export type MorningBrief = {
  workspaceId: string;
  workspaceName: string;
  title: string;
  subject: string;
  date: string;
  generatedAt: string;
  signals: MorningBriefSignal[];
  topSignals: MorningBriefSignal[];
  competitorUpdates: MorningBriefCompetitorUpdate[];
  signalCount: number;
  competitorUpdateCount: number;
  email: MorningBriefEmail;
  emailHtml: string;
  emailText: string;
  html: string;
  text: string;
  line: LineFlexMessage;
  lineFlex: LineFlexMessage;
  lineMessage: LineFlexMessage;
  flexMessage: LineFlexMessage;
  unsubscribeToken: string;
  unsubscribeUrl: string;
  unsubscribeLink: string;
};

export type BuildMorningBriefInput = {
  workspace?: MorningBriefWorkspaceInput | null;
  workspaceId?: string;
  workspace_id?: string;
  persona?: PersonaLike | null;
  signals?: readonly MorningBriefSignalInput[] | null;
  competitorUpdates?: readonly MorningBriefCompetitorUpdateInput[] | null;
  unsubscribeToken?: string | null;
  unsubscribeSecret?: string | null;
  secret?: string | null;
  unsubscribeUrl?: string | null;
  baseUrl?: string | null;
  origin?: string | null;
  now?: Date | string;
};

export type MorningBriefTierSetting = {
  workspace_id?: string;
  workspaceId?: string;
  morning_brief_enabled?: boolean;
  morning_brief_channel?: string;
  [key: string]: unknown;
};

export type MorningBriefStore = {
  listEnabledTierSettings: (limit: number) => Promise<MorningBriefTierSetting[]>;
  getPersona: (workspaceId: string) => Promise<PersonaLike | null>;
  listRecentSignals: (workspaceId: string, limit: number) => Promise<MorningBriefSignalInput[]>;
  listCompetitorUpdates: (
    workspaceId: string,
    limit: number,
  ) => Promise<MorningBriefCompetitorUpdateInput[]>;
};

export type RunMorningBriefCronOptions = {
  store?: MorningBriefStore;
  client?: SupabaseClient;
  secret?: string | null;
  now?: Date | string;
  limit?: number;
  signalLimit?: number;
  deliver?: (brief: MorningBrief, setting: MorningBriefTierSetting) => Promise<void> | void;
};

export type RunMorningBriefCronResult = {
  ok: boolean;
  checkedAt: string;
  workspaces: number;
  briefsBuilt: number;
  prepared: number;
  delivered: number;
  skipped: number;
  failed: number;
};

const UNSUBSCRIBE_HMAC_CONTEXT = "trendrail:morning-brief:unsubscribe:v1:";

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toNowDate(now: Date | string | undefined): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === "string" && now && Number.isFinite(Date.parse(now))) return new Date(now);
  return new Date();
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function workspaceIdOf(input: BuildMorningBriefInput): string {
  return (
    cleanString(input.workspace?.workspaceId) ||
    cleanString(input.workspace?.workspace_id) ||
    cleanString(input.workspace?.id) ||
    cleanString(input.workspaceId) ||
    cleanString(input.workspace_id)
  );
}

function workspaceNameOf(workspace: MorningBriefWorkspaceInput | null | undefined): string {
  return (
    cleanString(workspace?.name) ||
    cleanString(workspace?.workspaceName) ||
    cleanString(workspace?.workspace_name)
  );
}

function baseUrlOf(input: BuildMorningBriefInput): string {
  const base = cleanString(input.baseUrl) || cleanString(input.origin);
  return base.replace(/\/+$/, "");
}

/** Deep link into the workspace knowledge chat with a pre-drafted handoff prompt. */
export function buildHandoffDeepLink(prompt: string, baseUrl = ""): string {
  const path = `/live/knowledge?handoffPrompt=${encodeURIComponent(prompt)}`;
  return baseUrl ? `${baseUrl.replace(/\/+$/, "")}${path}` : path;
}

function signalTitle(signal: MorningBriefSignalInput): string {
  return (
    cleanString(signal.title) ||
    cleanString(signal.summary ?? signal.text).slice(0, 120) ||
    cleanString(signal.keyword) ||
    "Untitled signal"
  );
}

function signalSummary(signal: MorningBriefSignalInput, title: string): string {
  const summary = cleanString(signal.summary ?? signal.text);
  return summary && summary !== title ? summary : cleanString(signal.keyword);
}

/**
 * Rank signals with `scoreSignalAgainstPersona` and keep the top 3 matched
 * ones. Cross-domain (`domainMismatch`) and zero-score signals are only used
 * as a fallback when nothing matched at all, so a brief never leads with an
 * off-domain signal while persona-matched ones exist.
 */
export function selectTopPersonaSignals(
  signals: readonly MorningBriefSignalInput[] | null | undefined,
  persona: PersonaLike | null | undefined,
  limit = MORNING_BRIEF_TOP_SIGNAL_COUNT,
  baseUrl = "",
): MorningBriefSignal[] {
  const usable = (Array.isArray(signals) ? signals : []).filter(
    (signal) => signal && typeof signal === "object",
  );
  const priorityRank = (priority: string): number =>
    priority === "high" ? 0 : priority === "medium" ? 1 : 2;
  const scored = usable.map((signal, index) => {
    const match = scoreSignalAgainstPersona(signal, persona ?? null);
    const title = signalTitle(signal);
    const summary = signalSummary(signal, title);
    const promptParts = [`Summarize this market signal for my business: ${title}`];
    if (summary) promptParts.push(summary);
    const handoffPrompt = promptParts.join(" — ").slice(0, 500);
    const deepLink = buildHandoffDeepLink(handoffPrompt, baseUrl);
    return {
      index,
      brief: {
        signal,
        title,
        summary,
        url: cleanString(signal.url),
        score: match.score,
        priority: match.priority,
        tier: match.tier,
        cosineSimilarity: match.cosineSimilarity,
        vectorScore: match.vectorScore,
        lexicalScore: match.lexicalScore,
        domainScore: match.domainScore,
        matchedTerms: match.matchedTerms,
        matched: match.matched,
        reasons: match.reasons,
        domainMismatch: match.domainMismatch,
        handoffPrompt,
        deepLink,
        link: deepLink,
      } satisfies MorningBriefSignal,
    };
  });
  scored.sort(
    (a, b) =>
      b.brief.score - a.brief.score ||
      priorityRank(a.brief.priority) - priorityRank(b.brief.priority) ||
      a.index - b.index,
  );
  const matched = scored.filter((entry) => entry.brief.score > 0 && !entry.brief.domainMismatch);
  const chosen = (matched.length > 0 ? matched : scored).slice(0, Math.max(0, limit));
  return chosen.map((entry) => entry.brief);
}

function formatPrice(value: number | string | null | undefined, currency: string): string {
  if (value === null || value === undefined || value === "") return "";
  return `${currency} ${value}`.trim();
}

export function normalizeCompetitorUpdates(
  updates: readonly MorningBriefCompetitorUpdateInput[] | null | undefined,
  baseUrl = "",
): MorningBriefCompetitorUpdate[] {
  return (Array.isArray(updates) ? updates : [])
    .filter((update) => update && typeof update === "object")
    .map((update) => {
      const competitorName =
        cleanString(update.competitorName) ||
        cleanString(update.name) ||
        cleanString(update.competitor) ||
        "Competitor";
      const offerLabel =
        cleanString(update.offerLabel) ||
        cleanString(update.offer_label) ||
        cleanString(update.label);
      const currency = cleanString(update.currency).toUpperCase() || "THB";
      const price =
        typeof update.price === "number" || typeof update.price === "string" ? update.price : null;
      const previousPrice =
        typeof update.previousPrice === "number" || typeof update.previousPrice === "string"
          ? update.previousPrice
          : typeof update.previous_price === "number" || typeof update.previous_price === "string"
            ? update.previous_price
            : null;
      const status = cleanString(update.status) || (price !== null ? "checked" : "updated");
      const parts: string[] = [competitorName];
      if (offerLabel) parts.push(offerLabel);
      const nowPrice = formatPrice(price, currency);
      const wasPrice = formatPrice(previousPrice, currency);
      if (nowPrice && wasPrice && String(previousPrice) !== String(price)) {
        parts.push(`was ${wasPrice}, now ${nowPrice}`);
      } else if (nowPrice) {
        parts.push(nowPrice);
      }
      parts.push(`status: ${status}`);
      const excerpt = cleanString(update.excerpt);
      if (excerpt) parts.push(excerpt);
      const summary = parts.join(" — ");
      const handoffPrompt =
        `What changed for this competitor and what should I do: ${summary}`.slice(0, 500);
      const deepLink = buildHandoffDeepLink(handoffPrompt, baseUrl);
      return {
        competitorName,
        name: competitorName,
        offerLabel,
        label: offerLabel,
        price,
        previousPrice,
        currency,
        status,
        url: cleanString(update.url),
        checkedAt: cleanString(update.checkedAt) || null,
        excerpt,
        summary,
        handoffPrompt,
        deepLink,
        link: deepLink,
      };
    });
}

function renderEmailHtml(args: {
  title: string;
  signals: MorningBriefSignal[];
  competitorUpdates: MorningBriefCompetitorUpdate[];
  unsubscribeUrl: string;
}): string {
  const signalItems = args.signals
    .map((signal) => {
      const summary = signal.summary ? `<p>${escapeHtml(signal.summary)}</p>` : "";
      return `<li><a href="${escapeHtml(signal.deepLink)}">${escapeHtml(signal.title)}</a>${summary}</li>`;
    })
    .join("\n");
  const competitorItems = args.competitorUpdates
    .map(
      (update) =>
        `<li><a href="${escapeHtml(update.deepLink)}">${escapeHtml(update.summary)}</a></li>`,
    )
    .join("\n");
  const signalsBlock = signalItems
    ? `<h2>Top signals for your business</h2><ol>\n${signalItems}\n</ol>`
    : "<h2>Top signals for your business</h2><p>No new persona-matched signals today.</p>";
  const competitorsBlock = competitorItems
    ? `<h2>Competitor updates</h2><ul>\n${competitorItems}\n</ul>`
    : "";
  const unsubscribeBlock = args.unsubscribeUrl
    ? `<p><a href="${escapeHtml(args.unsubscribeUrl)}">Unsubscribe from the morning brief</a></p>`
    : "";
  return [
    "<!doctype html>",
    '<html lang="en"><body>',
    `<h1>${escapeHtml(args.title)}</h1>`,
    signalsBlock,
    competitorsBlock,
    unsubscribeBlock,
    "</body></html>",
  ]
    .filter(Boolean)
    .join("\n");
}

function renderEmailText(args: {
  title: string;
  signals: MorningBriefSignal[];
  competitorUpdates: MorningBriefCompetitorUpdate[];
  unsubscribeUrl: string;
}): string {
  const lines = [args.title, "", "Top signals for your business"];
  if (args.signals.length === 0) lines.push("No new persona-matched signals today.");
  for (const signal of args.signals) {
    lines.push(`- ${signal.title} ${signal.deepLink}`);
    if (signal.summary) lines.push(`  ${signal.summary}`);
  }
  if (args.competitorUpdates.length > 0) {
    lines.push("", "Competitor updates");
    for (const update of args.competitorUpdates)
      lines.push(`- ${update.summary} ${update.deepLink}`);
  }
  if (args.unsubscribeUrl) lines.push("", `Unsubscribe: ${args.unsubscribeUrl}`);
  return lines.join("\n");
}

function flexText(text: string, size = "md", weight?: string): Record<string, unknown> {
  return {
    type: "text",
    text: text.slice(0, 2000),
    wrap: true,
    size,
    ...(weight ? { weight } : {}),
  };
}

function flexButton(label: string, uri: string): Record<string, unknown> {
  return {
    type: "button",
    action: { type: "uri", label: label.slice(0, 40), uri },
    style: "primary",
  };
}

/** LINE OA Flex Message payload rendering the same brief content as the email. */
export function buildLineFlexMessage(brief: {
  title: string;
  signals: MorningBriefSignal[];
  competitorUpdates: MorningBriefCompetitorUpdate[];
  unsubscribeUrl: string;
}): LineFlexMessage {
  const contents: Record<string, unknown>[] = [flexText(brief.title, "lg", "bold")];
  if (brief.signals.length === 0) {
    contents.push(flexText("No new persona-matched signals today."));
  }
  for (const signal of brief.signals) {
    contents.push(flexText(signal.title, "md", "bold"));
    if (signal.summary) contents.push(flexText(signal.summary, "sm"));
    contents.push(flexButton("Open in TrendRail", signal.deepLink));
  }
  if (brief.competitorUpdates.length > 0) {
    contents.push(flexText("Competitor updates", "md", "bold"));
    for (const update of brief.competitorUpdates) {
      contents.push(flexText(update.summary, "sm"));
      contents.push(flexButton("Open in TrendRail", update.deepLink));
    }
  }
  if (brief.unsubscribeUrl) contents.push(flexButton("Unsubscribe", brief.unsubscribeUrl));
  return {
    type: "flex",
    altText: brief.title.slice(0, 400),
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", spacing: "md", contents },
    },
  };
}

function unsubscribeSignature(workspaceId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${UNSUBSCRIBE_HMAC_CONTEXT}${workspaceId}`)
    .digest("base64url");
}

/**
 * Sign a one-click unsubscribe token for a workspace:
 * `"<workspaceId>.<base64url HMAC-SHA256(secret, workspaceId)>"`.
 * Returns "" when the workspace id or secret is missing.
 */
export function signUnsubscribeToken(workspaceId: string, secret: string): string {
  const id = cleanString(workspaceId);
  const key = typeof secret === "string" ? secret : "";
  if (!id || !key) return "";
  return `${id}.${unsubscribeSignature(id, key)}`;
}

/** Parse the workspace id out of a token of the shape `signUnsubscribeToken` emits. */
export function parseUnsubscribeToken(token: string): string | null {
  const value = cleanString(token);
  const dot = value.lastIndexOf(".");
  if (dot <= 0 || dot === value.length - 1) return null;
  return value.slice(0, dot);
}

/**
 * Verify an unsubscribe token against the secret with a timing-safe
 * comparison. Returns true only for an untampered token signed for the
 * workspace id embedded in it.
 */
export function verifyUnsubscribeToken(token: string, secret: string): boolean {
  const workspaceId = parseUnsubscribeToken(token);
  const key = typeof secret === "string" ? secret : "";
  if (!workspaceId || !key) return false;
  const suppliedEncoded = cleanString(token).slice(workspaceId.length + 1);
  const supplied = Buffer.from(suppliedEncoded, "base64url");
  if (!suppliedEncoded || supplied.toString("base64url") !== suppliedEncoded) return false;
  const expected = Buffer.from(unsubscribeSignature(workspaceId, key), "base64url");
  if (supplied.length !== expected.length) return false;
  return timingSafeEqual(supplied, expected);
}

/** Workspace id from a token, but only when the token verifies. */
export function workspaceIdFromUnsubscribeToken(token: string, secret: string): string | null {
  return verifyUnsubscribeToken(token, secret) ? parseUnsubscribeToken(token) : null;
}

export const resolveUnsubscribeWorkspaceId = workspaceIdFromUnsubscribeToken;

/** Secret used to sign/verify unsubscribe tokens (dedicated env, cron fallback). */
export function morningBriefUnsubscribeSecret(env: NodeJS.ProcessEnv = process.env): string {
  return (
    cleanString(env.MORNING_BRIEF_UNSUBSCRIBE_SECRET) ||
    cleanString(env.MORNING_BRIEF_SECRET) ||
    cleanString(env.CRON_SECRET)
  );
}

export function buildUnsubscribeUrl(token: string, baseUrl = ""): string {
  const path = `/api/brief/unsubscribe?token=${encodeURIComponent(token)}`;
  return baseUrl ? `${baseUrl.replace(/\/+$/, "")}${path}` : path;
}

/**
 * Build the full Morning Brief for one workspace: top 3 persona-matched
 * signals + competitor updates, `/live/knowledge?handoffPrompt=...` deep
 * links, Email HTML/text, a LINE OA Flex payload, and the signed
 * one-click unsubscribe link.
 */
export function buildMorningBrief(input: BuildMorningBriefInput = {}): MorningBrief {
  const now = toNowDate(input.now);
  const workspaceId = workspaceIdOf(input);
  const workspaceName = workspaceNameOf(input.workspace ?? null);
  const baseUrl = baseUrlOf(input);
  const date = now.toISOString().slice(0, 10);
  const title = workspaceName ? `Your morning brief — ${workspaceName}` : "Your morning brief";
  const signals = selectTopPersonaSignals(input.signals, input.persona, undefined, baseUrl);
  const competitorUpdates = normalizeCompetitorUpdates(input.competitorUpdates, baseUrl);

  const secret = cleanString(input.unsubscribeSecret) || cleanString(input.secret) || "";
  const unsubscribeToken =
    cleanString(input.unsubscribeToken) ||
    (workspaceId && secret ? signUnsubscribeToken(workspaceId, secret) : "");
  const unsubscribeUrl =
    cleanString(input.unsubscribeUrl) ||
    (unsubscribeToken ? buildUnsubscribeUrl(unsubscribeToken, baseUrl) : "");

  const subject = `${title} (${date})`;
  const emailHtml = renderEmailHtml({ title, signals, competitorUpdates, unsubscribeUrl });
  const emailText = renderEmailText({ title, signals, competitorUpdates, unsubscribeUrl });
  const line = buildLineFlexMessage({ title, signals, competitorUpdates, unsubscribeUrl });

  return {
    workspaceId,
    workspaceName,
    title,
    subject,
    date,
    generatedAt: now.toISOString(),
    signals,
    topSignals: signals,
    competitorUpdates,
    signalCount: signals.length,
    competitorUpdateCount: competitorUpdates.length,
    email: { subject, html: emailHtml, text: emailText },
    emailHtml,
    emailText,
    html: emailHtml,
    text: emailText,
    line,
    lineFlex: line,
    lineMessage: line,
    flexMessage: line,
    unsubscribeToken,
    unsubscribeUrl,
    unsubscribeLink: unsubscribeUrl,
  };
}

type PersonaRow = { payload?: unknown };
type BriefSettingsRow = MorningBriefTierSetting & { workspace_id?: string };
type ItemRow = {
  title?: string;
  body?: string;
  url?: string;
  keyword?: string;
};
type ObservationRow = {
  status?: string;
  comparable_value?: number | string | null;
  currency?: string;
  checked_at?: string | null;
  excerpt?: string;
  canonical_url?: string;
  target_id?: string;
};
type TargetRow = { id?: string; offer_label?: string; url?: string; competitor_id?: string };
type CompetitorRow = { id?: string; name?: string };

/** Supabase-backed store used by the production cron (service role). */
export function createSupabaseMorningBriefStore(
  db: SupabaseClient = supabaseAdmin(),
): MorningBriefStore {
  return {
    async listEnabledTierSettings(limit) {
      const { data, error } = await db
        .from("workspace_tier_settings")
        .select("*")
        .eq("morning_brief_enabled", true)
        .neq("morning_brief_channel", "off")
        .limit(limit);
      if (error) throw new Error(`list workspace_tier_settings: ${error.message}`);
      return (data ?? []) as BriefSettingsRow[];
    },
    async getPersona(workspaceId) {
      const { data, error } = await db
        .from("ai_outputs")
        .select("payload")
        .eq("workspace_id", workspaceId)
        .eq("kind", "profile")
        .eq("scope_key", "default")
        .maybeSingle();
      if (error) throw new Error(`load business profile: ${error.message}`);
      const payload = (data as PersonaRow | null)?.payload;
      return payload && typeof payload === "object" && !Array.isArray(payload)
        ? (payload as PersonaLike)
        : null;
    },
    async listRecentSignals(workspaceId, limit) {
      const { data, error } = await db
        .from("items")
        .select("title,body,url,keyword,created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`list recent signals: ${error.message}`);
      return ((data ?? []) as ItemRow[]).map((row) => ({
        title: row.title,
        summary: row.body,
        url: row.url,
        keyword: row.keyword,
      }));
    },
    async listCompetitorUpdates(workspaceId, limit) {
      const { data: observations, error: obsError } = await db
        .from("competitor_url_observations")
        .select("status,comparable_value,currency,checked_at,excerpt,canonical_url,target_id")
        .eq("workspace_id", workspaceId)
        .order("checked_at", { ascending: false })
        .limit(limit);
      if (obsError) throw new Error(`list competitor observations: ${obsError.message}`);
      const rows = (observations ?? []) as ObservationRow[];
      if (rows.length === 0) return [];
      const targetIds = [...new Set(rows.map((row) => row.target_id).filter(Boolean))] as string[];
      const { data: targets, error: targetError } = await db
        .from("competitor_url_targets")
        .select("id,offer_label,url,competitor_id")
        .eq("workspace_id", workspaceId)
        .in("id", targetIds);
      if (targetError) throw new Error(`list competitor targets: ${targetError.message}`);
      const targetById = new Map(
        ((targets ?? []) as TargetRow[]).map((target) => [target.id ?? "", target]),
      );
      const competitorIds = [
        ...new Set(
          ((targets ?? []) as TargetRow[]).map((target) => target.competitor_id).filter(Boolean),
        ),
      ] as string[];
      const competitorById = new Map<string, string>();
      if (competitorIds.length > 0) {
        const { data: competitors, error: competitorError } = await db
          .from("competitors")
          .select("id,name")
          .eq("workspace_id", workspaceId)
          .in("id", competitorIds);
        if (competitorError) throw new Error(`list competitors: ${competitorError.message}`);
        for (const competitor of (competitors ?? []) as CompetitorRow[]) {
          if (competitor.id) competitorById.set(competitor.id, competitor.name ?? "");
        }
      }
      return rows.map((row) => {
        const target = targetById.get(row.target_id ?? "");
        return {
          competitorName: target?.competitor_id
            ? competitorById.get(target.competitor_id)
            : undefined,
          offerLabel: target?.offer_label,
          price: row.comparable_value ?? null,
          currency: row.currency,
          status: row.status,
          url: row.canonical_url || target?.url,
          checkedAt: row.checked_at ?? null,
          excerpt: row.excerpt,
        };
      });
    },
  };
}

/**
 * One Morning Brief cron pass: for every enabled workspace setting, load the
 * persona/recent signals/competitor updates, build the brief, and hand it to
 * the optional `deliver` hook (Email/LINE transport). Without a hook the
 * briefs are only prepared and counted — never reported as delivered.
 */
export async function runMorningBriefCron(
  options: RunMorningBriefCronOptions = {},
): Promise<RunMorningBriefCronResult> {
  const now = toNowDate(options.now);
  const limit = options.limit ?? 50;
  const signalLimit = options.signalLimit ?? 20;
  const secret = typeof options.secret === "string" ? options.secret : "";
  const store = options.store ?? createSupabaseMorningBriefStore(options.client ?? supabaseAdmin());
  const settings = await store.listEnabledTierSettings(limit);

  let briefsBuilt = 0;
  let delivered = 0;
  let skipped = 0;
  let failed = 0;
  for (const setting of settings) {
    const workspaceId = cleanString(setting.workspace_id) || cleanString(setting.workspaceId);
    if (
      !workspaceId ||
      setting.morning_brief_enabled === false ||
      cleanString(setting.morning_brief_channel) === "off"
    ) {
      skipped += 1;
      continue;
    }
    try {
      const [persona, signals, competitorUpdates] = await Promise.all([
        store.getPersona(workspaceId),
        store.listRecentSignals(workspaceId, signalLimit),
        store.listCompetitorUpdates(workspaceId, signalLimit),
      ]);
      const brief = buildMorningBrief({
        workspace: { id: workspaceId },
        persona,
        signals,
        competitorUpdates,
        unsubscribeSecret: secret || null,
        now,
      });
      briefsBuilt += 1;
      if (options.deliver) {
        await options.deliver(brief, setting);
        delivered += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return {
    ok: failed === 0,
    checkedAt: now.toISOString(),
    workspaces: settings.length,
    briefsBuilt,
    prepared: briefsBuilt - delivered,
    delivered,
    skipped,
    failed,
  };
}
