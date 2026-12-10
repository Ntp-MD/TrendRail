import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  THAI_MARKET_SCOPE,
  THAI_MARKET_SOURCES,
  type ThaiMarketFact,
  type ThaiMarketPilotResult,
  type ThaiMarketSourceResult,
} from "@/lib/analysis/thai-market-pilot";

/**
 * Local-disk cache for the development-only Thai market pilot.
 *
 * One bounded JSON file per workspace under the OS temp dir, in a folder
 * keyed by a digest of this project path. Workspace IDs and project paths
 * never appear in file names, and only the sanitized public-source result
 * is stored: fixed source names/URLs come from THAI_MARKET_SOURCES, never
 * from the caller, and extra fields are dropped. Writes go to a unique
 * same-directory temp file and are atomically renamed into place.
 * Missing, oversized, or malformed cache reads as null.
 */

const MAX_BYTES = 64 * 1024;
const STATUSES = new Set(["verified", "field_not_found", "read_failed"]);
const FIXED_SOURCES = new Map(THAI_MARKET_SOURCES.map((source) => [source.id, source]));

const digest = (value: string): string => createHash("sha256").update(value).digest("hex");
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function cacheFile(workspaceId: string, baseDir?: string): string | null {
  if (!workspaceId) return null;
  const appDir = `trendrail-thai-market-pilot-${digest(resolve(process.cwd())).slice(0, 32)}`;
  return join(baseDir ?? tmpdir(), appDir, `${digest(workspaceId)}.json`);
}

function sanitizeFacts(value: unknown): ThaiMarketFact[] | null {
  if (!Array.isArray(value) || value.length > 16) return null;
  const facts: ThaiMarketFact[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry)) return null;
    const { id, excerpt } = entry;
    if (typeof id !== "string" || !id || id.length > 128) return null;
    if (typeof excerpt !== "string" || !excerpt || excerpt.length > 1000) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    facts.push({ id, excerpt });
  }
  return facts;
}

function sanitizeSnapshot(value: unknown, canonicalize: boolean): ThaiMarketPilotResult | null {
  if (!isRecord(value) || value.scope !== THAI_MARKET_SCOPE) return null;
  const { checkedAt } = value;
  if (
    typeof checkedAt !== "string" ||
    !checkedAt ||
    checkedAt.length > 64 ||
    !Number.isFinite(Date.parse(checkedAt))
  )
    return null;
  if (!Array.isArray(value.sources) || !value.sources.length) return null;
  if (value.sources.length > THAI_MARKET_SOURCES.length) return null;
  const sources: ThaiMarketSourceResult[] = [];
  const seenSources = new Set<string>();
  for (const entry of value.sources) {
    if (!isRecord(entry) || typeof entry.id !== "string") return null;
    const fixed = FIXED_SOURCES.get(entry.id as ThaiMarketSourceResult["id"]);
    if (!fixed || seenSources.has(entry.id) || !STATUSES.has(entry.status as string)) return null;
    seenSources.add(entry.id);
    if (!canonicalize && (entry.name !== fixed.name || entry.url !== fixed.url)) return null;
    const facts = sanitizeFacts(entry.facts);
    if (!facts) return null;
    // A verified source always carries facts; failed sources never do.
    if (entry.status === "verified" && !facts.length) return null;
    if (entry.status !== "verified" && !canonicalize && facts.length) return null;
    sources.push({
      id: fixed.id,
      name: fixed.name,
      url: fixed.url,
      status: entry.status as ThaiMarketSourceResult["status"],
      facts: entry.status === "verified" ? facts : [],
    });
  }
  return { scope: THAI_MARKET_SCOPE, checkedAt, sources };
}

/** A snapshot is usable only when at least one source verified facts. */
export function isUsableThaiMarketPilotResult(value: unknown): boolean {
  const snapshot = sanitizeSnapshot(value, true);
  return Boolean(snapshot?.sources.some((source) => source.status === "verified"));
}

export async function saveThaiMarketPilotCache(
  workspaceId: string,
  result: unknown,
  baseDir?: string,
): Promise<boolean> {
  const file = cacheFile(workspaceId, baseDir);
  const snapshot = sanitizeSnapshot(result, true);
  // All-sources-failed runs (no verified source) never replace the last
  // usable snapshot.
  if (!file || !snapshot?.sources.some((s) => s.status === "verified")) return false;
  const data = `${JSON.stringify(snapshot)}\n`;
  if (Buffer.byteLength(data) > MAX_BYTES) return false;
  const dir = dirname(file);
  const tempFile = join(
    dir,
    `.${basename(file)}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`,
  );
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tempFile, data, { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(tempFile, file);
    return true;
  } catch {
    await rm(tempFile, { force: true }).catch(() => null);
    return false;
  }
}

export async function readThaiMarketPilotCache(
  workspaceId: string,
  baseDir?: string,
): Promise<ThaiMarketPilotResult | null> {
  const file = cacheFile(workspaceId, baseDir);
  if (!file) return null;
  try {
    const raw = await readFile(file);
    if (raw.length > MAX_BYTES) return null;
    return sanitizeSnapshot(JSON.parse(raw.toString("utf8")), false);
  } catch {
    return null;
  }
}
