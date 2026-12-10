/**
 * Phase 3.1 — Zero-auth macro & open-data authority lane.
 *
 * Fetches Thailand macro indicators from the World Bank API v2
 * (`NY.GDP.MKTP.KD.ZG`, `IT.NET.USER.ZS`, `FP.CPI.TOTL.ZG`), the USD/THB
 * reference rate from Frankfurter, and optional ETDA/DBD-style open-data CSV
 * feeds, then upserts each observation as an Evergreen Fact Card into
 * `public.central_knowledge_chunks` (`lane: "authority"`,
 * `confidence_tier: "high_consensus"`, `is_evergreen: true`,
 * `has_tier1_authority: true`). Every card carries complete metadata
 * (`year`, `unit`, `source_name`, `source_url`, `indicator_code`) both as a
 * structured `metadata` field on the card object and in its human-readable
 * `summary` / `sources` text, because the table has no metadata column and
 * evergreen rows are exempt from expiry pruning.
 *
 * Production uses the Supabase-backed store; offline tests inject a fake
 * store and fake fetch responses, so no network or database is needed.
 */

import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase/server";

import type { CentralKnowledgeChunkInsert } from "./consensus";
import { embedTextLocal, toPgVectorLiteral } from "./embeddings";

export const WORLD_BANK_API_BASE = "https://api.worldbank.org/v2/country/TH/indicator";
export const FRANKFURTER_LATEST_URL = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=THB";
export const AUTHORITY_SOURCE_DOMAIN = "api.worldbank.org";
export const AUTHORITY_USER_AGENT = "TrendRail/1.0 (+https://trendrail.vercel.app)";

export type WorldBankIndicatorDef = {
  code: string;
  name: string;
  unit: string;
  sourceName: string;
  sourceDomain: string;
};

export const WORLD_BANK_TH_INDICATORS: readonly WorldBankIndicatorDef[] = [
  {
    code: "NY.GDP.MKTP.KD.ZG",
    name: "GDP growth (annual %)",
    unit: "%",
    sourceName: "World Bank",
    sourceDomain: "api.worldbank.org",
  },
  {
    code: "IT.NET.USER.ZS",
    name: "Individuals using the Internet (% of population)",
    unit: "%",
    sourceName: "World Bank",
    sourceDomain: "api.worldbank.org",
  },
  {
    code: "FP.CPI.TOTL.ZG",
    name: "Inflation, consumer prices (annual %)",
    unit: "%",
    sourceName: "World Bank",
    sourceDomain: "api.worldbank.org",
  },
];

export const WORLD_BANK_INDICATOR_CODES: readonly string[] = WORLD_BANK_TH_INDICATORS.map(
  (indicator) => indicator.code,
);

export type EvergreenFactMetadata = {
  year: number;
  unit: string;
  value: number | string;
  source_name: string;
  source_url: string;
  indicator_code: string;
};

/** A `central_knowledge_chunks` row plus its structured fact metadata. */
export type EvergreenFactCard = CentralKnowledgeChunkInsert & {
  metadata: EvergreenFactMetadata;
};

export type AuthorityIngestStore = {
  upsertFactCards: (cards: EvergreenFactCard[]) => Promise<number>;
};

export type AuthorityFetch = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{
  status: number;
  ok?: boolean;
  text: () => Promise<string>;
}>;

export type RunAuthorityIngestOptions = {
  fetchImpl?: AuthorityFetch;
  store?: AuthorityIngestStore;
  /** Supabase client override; ignored when `store` is provided. */
  client?: SupabaseClient;
  now?: Date | string;
  timeoutMs?: number;
  /** Optional ETDA/DBD-style CSV feeds fetched and parsed in the same pass. */
  csvSources?: OpenDataCsvSource[];
};

export type OpenDataCsvSource = {
  name: string;
  url: string;
  sourceName?: string;
  sourceUrl?: string;
  indicatorCode?: string;
  unit?: string;
};

export type AuthoritySourceResult = {
  source_key: string;
  name: string;
  cards: number;
  error: string | null;
};

export type AuthorityIngestResult = {
  ok: boolean;
  checkedAt: string;
  totalCards: number;
  upserted: number;
  sources: AuthoritySourceResult[];
};

export const AUTHORITY_TIMEOUT_MS = 12_000;
const CSV_ROW_CAP = 200;

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return slug || "fact";
}

function formatValue(value: number | string): string {
  if (typeof value === "number") return String(Number(value.toFixed(4)));
  return String(value);
}

function toNowDate(now: Date | string | undefined): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === "string" && now && Number.isFinite(Date.parse(now))) return new Date(now);
  return new Date();
}

export function buildWorldBankIndicatorUrl(indicatorCode: string): string {
  return `${WORLD_BANK_API_BASE}/${encodeURIComponent(indicatorCode)}?format=json&per_page=20`;
}

export function buildWorldBankSourceUrl(indicatorCode: string): string {
  return `https://data.worldbank.org/indicator/${encodeURIComponent(indicatorCode)}?locations=TH`;
}

type FactCardFields = {
  clusterKey: string;
  title: string;
  indicatorName: string;
  value: number | string;
  year: number;
  unit: string;
  sourceName: string;
  sourceUrl: string;
  sourceDomain: string;
  indicatorCode: string;
  publishedAt: string;
  now: Date;
};

function buildEvergreenFactCard(fields: FactCardFields): EvergreenFactCard {
  const metadata: EvergreenFactMetadata = {
    year: fields.year,
    unit: fields.unit,
    value: fields.value,
    source_name: fields.sourceName,
    source_url: fields.sourceUrl,
    indicator_code: fields.indicatorCode,
  };
  const summary =
    `${fields.sourceName} indicator ${fields.indicatorCode} — ${fields.indicatorName} ` +
    `for Thailand: ${formatValue(fields.value)} ${fields.unit} (year ${fields.year}). ` +
    `Indicator: ${fields.indicatorCode} · Unit: ${fields.unit} · Year: ${fields.year} · ` +
    `Source: ${fields.sourceName} (${fields.sourceUrl}).`;
  return {
    cluster_key: fields.clusterKey,
    title: fields.title,
    summary,
    lane: "authority",
    confidence_tier: "high_consensus",
    source_count: 1,
    raw_signal_count: 1,
    pr_collapsed_count: 0,
    has_tier1_authority: true,
    is_evergreen: true,
    sources: [
      {
        title: `${fields.sourceName}: ${fields.indicatorName} (${fields.indicatorCode})`,
        url: fields.sourceUrl,
        source_domain: fields.sourceDomain,
        source_tier: 1,
        published_at: fields.publishedAt,
      },
    ],
    evidence_ids: [],
    embedding: embedTextLocal(`${fields.title} ${summary}`),
    published_at: fields.publishedAt,
    expires_at: null,
    updated_at: fields.now.toISOString(),
    metadata,
  };
}

type WorldBankEntry = {
  code: string;
  value: number;
  year: number;
};

function worldBankEntries(payload: unknown): WorldBankEntry[] {
  const rows: unknown[] = Array.isArray(payload)
    ? Array.isArray(payload[1])
      ? (payload[1] as unknown[])
      : (payload as unknown[])
    : payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)
      ? ((payload as { data: unknown[] }).data as unknown[])
      : [];
  const entries: WorldBankEntry[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const indicator = record.indicator as Record<string, unknown> | undefined;
    const code =
      cleanString(indicator?.id) || cleanString(record.indicator_code) || cleanString(record.code);
    const year = Number.parseInt(cleanString(record.date) || String(record.year ?? ""), 10);
    if (record.value === null || record.value === undefined || record.value === "") continue;
    const value = typeof record.value === "number" ? record.value : Number(record.value);
    if (!code || !Number.isFinite(year) || !Number.isFinite(value)) continue;
    entries.push({ code, value, year });
  }
  return entries;
}

function latestEntry(entries: WorldBankEntry[], code: string): WorldBankEntry | null {
  let best: WorldBankEntry | null = null;
  for (const entry of entries) {
    if (entry.code !== code) continue;
    if (!best || entry.year > best.year) best = entry;
  }
  return best;
}

function worldBankCard(
  def: WorldBankIndicatorDef,
  entry: WorldBankEntry,
  now: Date,
): EvergreenFactCard {
  const sourceUrl = buildWorldBankSourceUrl(def.code);
  return buildEvergreenFactCard({
    clusterKey: `evergreen-worldbank-${slugify(def.code)}-${entry.year}`,
    title: `Thailand ${def.name}: ${formatValue(entry.value)}${def.unit} in ${entry.year} (${def.sourceName})`,
    indicatorName: def.name,
    value: entry.value,
    year: entry.year,
    unit: def.unit,
    sourceName: def.sourceName,
    sourceUrl,
    sourceDomain: def.sourceDomain,
    indicatorCode: def.code,
    publishedAt: `${entry.year}-01-01T00:00:00.000Z`,
    now,
  });
}

/**
 * Parse one World Bank v2 indicator response (`[meta, rows]` or a bare rows
 * array) into the latest available observation for that indicator. Returns
 * an empty array when the payload has no usable observation.
 */
export function parseWorldBankIndicator(
  payload: unknown,
  def: WorldBankIndicatorDef,
  now?: Date | string,
): EvergreenFactCard[] {
  const entry = latestEntry(worldBankEntries(payload), def.code);
  if (!entry) return [];
  return [worldBankCard(def, entry, toNowDate(now))];
}

/** Parse a combined World Bank payload into one card per known TH indicator. */
export function parseWorldBankIndicators(
  payload: unknown,
  now?: Date | string,
): EvergreenFactCard[] {
  const entries = worldBankEntries(payload);
  const cards: EvergreenFactCard[] = [];
  for (const def of WORLD_BANK_TH_INDICATORS) {
    const entry = latestEntry(entries, def.code);
    if (entry) cards.push(worldBankCard(def, entry, toNowDate(now)));
  }
  return cards;
}

/**
 * Parse a Frankfurter `latest` payload
 * (`{ base: "USD", date: "2026-12-10", rates: { THB: 35.12 } }`) into one
 * evergreen USD/THB fact card.
 */
export function parseFrankfurterLatest(payload: unknown, now?: Date | string): EvergreenFactCard[] {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  const rates = record.rates as Record<string, unknown> | undefined;
  const rate = typeof rates?.THB === "number" ? rates.THB : Number(rates?.THB);
  if (!Number.isFinite(rate)) return [];
  const dateText = cleanString(record.date);
  const parsedDate = dateText && Number.isFinite(Date.parse(dateText)) ? new Date(dateText) : null;
  const effectiveNow = toNowDate(now);
  const year = parsedDate ? parsedDate.getUTCFullYear() : effectiveNow.getUTCFullYear();
  const day = (parsedDate ?? effectiveNow).toISOString().slice(0, 10);
  const sourceUrl = FRANKFURTER_LATEST_URL;
  return [
    buildEvergreenFactCard({
      clusterKey: `evergreen-frankfurter-usd-thb-${day}`,
      title: `USD/THB reference rate: ${formatValue(rate)} THB per USD on ${day} (Frankfurter)`,
      indicatorName: "USD/THB exchange rate (USD 1 = THB)",
      value: rate,
      year,
      unit: "THB per USD",
      sourceName: "Frankfurter (ECB reference rates)",
      sourceUrl,
      sourceDomain: "api.frankfurter.dev",
      indicatorCode: "USD-THB",
      publishedAt: `${day}T00:00:00.000Z`,
      now: effectiveNow,
    }),
  ];
}

// ---------------------------------------------------------------- CSV parser

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const text = String(csv ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] as string;
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

function headerIndex(headers: string[], aliases: string[]): number {
  const normalized = headers.map((header) =>
    header
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  );
  for (const alias of aliases) {
    const index = normalized.indexOf(alias);
    if (index >= 0) return index;
  }
  return -1;
}

function parseYearCell(value: string, fallbackYear: number): number {
  const match = value.match(/\b(19|20)\d{2}\b/);
  if (match) return Number.parseInt(match[0], 10);
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 1900 && parsed <= 2100 ? parsed : fallbackYear;
}

export type OpenDataCsvOptions = {
  now?: Date | string;
  sourceName?: string;
  source_name?: string;
  sourceUrl?: string;
  source_url?: string;
  sourceDomain?: string;
  indicatorCode?: string;
  unit?: string;
};

/**
 * Pure ETDA/DBD-style CSV → Evergreen Fact Cards parser. Columns are detected
 * case-insensitively (`title|indicator|name`, `year|date`, `value|amount`,
 * `unit`, `indicator_code|code`, `source_url|url`); missing columns fall back
 * to `options` so every card still carries complete metadata (year, unit,
 * source_name, source_url, indicator_code).
 */
export function parseOpenDataCsvToFactCards(
  csv: string,
  options: OpenDataCsvOptions = {},
): EvergreenFactCard[] {
  const rows = parseCsvRows(csv);
  if (rows.length < 2) return [];
  const headers = rows[0] as string[];
  const titleCol = headerIndex(headers, ["title", "indicator", "name", "metric", "topic"]);
  const yearCol = headerIndex(headers, ["year", "date", "published_at", "published"]);
  const valueCol = headerIndex(headers, ["value", "amount", "rate", "score"]);
  const unitCol = headerIndex(headers, ["unit", "units"]);
  const codeCol = headerIndex(headers, ["indicator_code", "code", "indicatorcode"]);
  const urlCol = headerIndex(headers, ["source_url", "url", "link", "sourceurl"]);
  if (titleCol < 0) return [];

  const now = toNowDate(options.now);
  const defaultSourceName =
    cleanString(options.sourceName ?? options.source_name) || "ETDA/DBD open data";
  const defaultSourceUrl =
    cleanString(options.sourceUrl ?? options.source_url) || "https://data.go.th/";
  const defaultDomain =
    cleanString(options.sourceDomain) ||
    (() => {
      try {
        return new URL(defaultSourceUrl).hostname.replace(/^www\./, "").toLowerCase();
      } catch {
        return "etda.or.th";
      }
    })();
  const defaultUnit = cleanString(options.unit) || "n/a";
  const defaultCode = cleanString(options.indicatorCode) || "ETDA-OPEN-DATA";

  const cards: EvergreenFactCard[] = [];
  for (const row of rows.slice(1)) {
    if (cards.length >= CSV_ROW_CAP) break;
    const title = cleanString(row[titleCol]);
    if (!title) continue;
    const year =
      yearCol >= 0
        ? parseYearCell(cleanString(row[yearCol]), now.getUTCFullYear())
        : now.getUTCFullYear();
    const rawValue = valueCol >= 0 ? cleanString(row[valueCol]) : "";
    const numericValue =
      rawValue !== "" && Number.isFinite(Number(rawValue)) ? Number(rawValue) : null;
    const value: number | string = numericValue !== null ? numericValue : rawValue || title;
    const unit = (unitCol >= 0 ? cleanString(row[unitCol]) : "") || defaultUnit;
    const code = (codeCol >= 0 ? cleanString(row[codeCol]) : "") || defaultCode;
    const sourceUrl = (urlCol >= 0 ? cleanString(row[urlCol]) : "") || defaultSourceUrl;
    const hash = createHash("sha256").update(`${code}|${title}|${year}`).digest("hex").slice(0, 8);
    cards.push(
      buildEvergreenFactCard({
        clusterKey: `evergreen-opendata-${slugify(code)}-${slugify(title)}-${year}-${hash}`,
        title: `${title}: ${formatValue(value)} ${unit} in ${year} (${defaultSourceName})`,
        indicatorName: title,
        value,
        year,
        unit,
        sourceName: defaultSourceName,
        sourceUrl,
        sourceDomain: defaultDomain,
        indicatorCode: code,
        publishedAt: `${year}-01-01T00:00:00.000Z`,
        now,
      }),
    );
  }
  return cards;
}

/** Supabase-backed store used in production (service role via `supabaseAdmin`). */
export function createSupabaseAuthorityIngestStore(
  db: SupabaseClient = supabaseAdmin(),
): AuthorityIngestStore {
  return {
    async upsertFactCards(cards) {
      if (cards.length === 0) return 0;
      // `metadata` lives on the card object for validation/summary rendering;
      // the table itself persists it inside `summary`/`sources`.
      const rows = cards.map(({ metadata: _metadata, embedding, ...chunk }) => ({
        ...chunk,
        embedding: toPgVectorLiteral(embedding),
      }));
      const { data, error } = await db
        .from("central_knowledge_chunks")
        .upsert(rows, { onConflict: "cluster_key" })
        .select("cluster_key");
      if (error) throw new Error(`upsert central_knowledge_chunks: ${error.message}`);
      return Array.isArray(data) ? data.length : rows.length;
    },
  };
}

async function fetchText(
  url: string,
  fetchImpl: AuthorityFetch,
  timeoutMs: number,
): Promise<string> {
  const response = await fetchImpl(url, {
    headers: {
      "User-Agent": AUTHORITY_USER_AGENT,
      Accept: "application/json, text/csv, text/plain",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const status =
    typeof response.status === "number" ? response.status : response.ok === false ? 500 : 200;
  if (status >= 400) throw new Error(`HTTP ${status} for ${url}`);
  return response.text();
}

type AuthorityTask = {
  source_key: string;
  name: string;
  run: () => Promise<EvergreenFactCard[]>;
};

/**
 * Run one authority pass: fetch every World Bank indicator, the Frankfurter
 * rate, and any configured CSV feeds with `Promise.allSettled` isolation,
 * then upsert the collected evergreen fact cards on `cluster_key`.
 */
export async function runAuthorityIngest(
  options: RunAuthorityIngestOptions = {},
): Promise<AuthorityIngestResult> {
  const now = toNowDate(options.now);
  const fetchImpl: AuthorityFetch = options.fetchImpl ?? (fetch as AuthorityFetch);
  const timeoutMs = options.timeoutMs ?? AUTHORITY_TIMEOUT_MS;
  const store =
    options.store ?? createSupabaseAuthorityIngestStore(options.client ?? supabaseAdmin());

  const tasks: AuthorityTask[] = [
    ...WORLD_BANK_TH_INDICATORS.map((def) => ({
      source_key: `worldbank-${def.code}`,
      name: `${def.sourceName} ${def.code}`,
      run: async (): Promise<EvergreenFactCard[]> => {
        const body = await fetchText(buildWorldBankIndicatorUrl(def.code), fetchImpl, timeoutMs);
        return parseWorldBankIndicator(JSON.parse(body) as unknown, def, now);
      },
    })),
    {
      source_key: "frankfurter-usd-thb",
      name: "Frankfurter USD/THB",
      run: async (): Promise<EvergreenFactCard[]> => {
        const body = await fetchText(FRANKFURTER_LATEST_URL, fetchImpl, timeoutMs);
        return parseFrankfurterLatest(JSON.parse(body) as unknown, now);
      },
    },
    ...(options.csvSources ?? []).map((source) => ({
      source_key: `opendata-${slugify(source.name)}`,
      name: source.name,
      run: async (): Promise<EvergreenFactCard[]> => {
        const body = await fetchText(source.url, fetchImpl, timeoutMs);
        return parseOpenDataCsvToFactCards(body, {
          now,
          sourceName: source.sourceName ?? source.name,
          sourceUrl: source.sourceUrl ?? source.url,
          indicatorCode: source.indicatorCode,
          unit: source.unit,
        });
      },
    })),
  ];

  const settled = await Promise.allSettled(tasks.map((task) => task.run()));
  const sources: AuthoritySourceResult[] = [];
  const cardsByKey = new Map<string, EvergreenFactCard>();
  settled.forEach((outcome, index) => {
    const task = tasks[index] as AuthorityTask;
    if (outcome.status === "fulfilled") {
      for (const card of outcome.value) cardsByKey.set(card.cluster_key, card);
      sources.push({
        source_key: task.source_key,
        name: task.name,
        cards: outcome.value.length,
        error: null,
      });
    } else {
      sources.push({
        source_key: task.source_key,
        name: task.name,
        cards: 0,
        error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
      });
    }
  });

  const cards = [...cardsByKey.values()];
  const upserted = cards.length > 0 ? await store.upsertFactCards(cards) : 0;

  return {
    ok: sources.every((source) => source.error === null),
    checkedAt: now.toISOString(),
    totalCards: cards.length,
    upserted,
    sources,
  };
}
