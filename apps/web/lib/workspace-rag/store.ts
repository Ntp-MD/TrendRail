/**
 * Private Workspace RAG store (Phase 2.1).
 *
 * Workspace-owned documents (PDF / DOCX / CSV / URL / competitor URL / note)
 * are extracted to text, chunked, embedded with the deterministic 768-d
 * local embedder, and stored in `public.workspace_knowledge_chunks`. Every
 * read and write is scoped to exactly one `workspace_id`: the search RPC
 * filters `c.workspace_id = p_workspace_id` in SQL, and this module drops
 * any row whose `workspace_id` does not match the requested workspace as a
 * second line of defense — Workspace B can never receive Workspace A's rows.
 *
 * Extraction is dependency-free and best-effort: PDF content streams are
 * inflated and their text operators decoded, DOCX text is read from
 * `word/document.xml` inside the ZIP container, CSV is parsed with quoting
 * support, and URLs are fetched and reduced to readable text. Production
 * persistence uses the service-role Supabase client; offline tests inject a
 * fake client (and the pure `rankWorkspaceKnowledgeChunks` mirror).
 */

import "server-only";

import { randomUUID } from "node:crypto";
import { inflateRawSync, inflateSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";

import { cosineSimilarity, embedTexts, toPgVectorLiteral } from "@/lib/central-rag/embeddings";
import { supabaseAdmin } from "@/lib/supabase/server";

export const WORKSPACE_KNOWLEDGE_TABLE = "workspace_knowledge_chunks";
export const WORKSPACE_KNOWLEDGE_SOURCE_TYPES = [
  "pdf",
  "docx",
  "csv",
  "url",
  "competitor_url",
  "note",
] as const;
export type WorkspaceKnowledgeSourceType = (typeof WORKSPACE_KNOWLEDGE_SOURCE_TYPES)[number];

export const DEFAULT_CHUNK_CHARS = 1200;
export const DEFAULT_CHUNK_OVERLAP_CHARS = 150;
export const DEFAULT_WORKSPACE_SEARCH_LIMIT = 6;
export const MAX_WORKSPACE_DOCUMENT_CHARS = 200_000;
export const MAX_WORKSPACE_FILE_BYTES = 5 * 1024 * 1024;

export type WorkspaceKnowledgeChunk = {
  id: string;
  workspace_id: string;
  source_type: WorkspaceKnowledgeSourceType;
  source_name: string;
  source_url: string | null;
  chunk_index: number;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string | null;
};

export type WorkspaceKnowledgeSearchResult = WorkspaceKnowledgeChunk & {
  semantic_score: number;
  vector_score: number;
  lexical_score: number;
  score: number;
};

export type WorkspaceKnowledgeDocument = {
  documentId: string | null;
  source_type: WorkspaceKnowledgeSourceType;
  sourceType: WorkspaceKnowledgeSourceType;
  source_name: string;
  sourceName: string;
  source_url: string | null;
  sourceUrl: string | null;
  chunkCount: number;
  chunkIndexes: number[];
  createdAt: string | null;
  updatedAt: string | null;
  preview: string;
  chunks: WorkspaceKnowledgeChunk[];
};

export type WorkspaceKnowledgeFetch = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal; redirect?: string },
) => Promise<{
  ok?: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}>;

export type WorkspaceRagOptions = {
  client?: SupabaseClient;
  db?: SupabaseClient;
  limit?: number;
  preferRemote?: boolean;
  embedder?: (texts: string[]) => Promise<number[][]> | number[][];
  fetchImpl?: WorkspaceKnowledgeFetch;
  now?: Date;
};

export type IngestWorkspaceDocumentInput = {
  workspaceId?: string;
  workspace_id?: string;
  sourceType?: WorkspaceKnowledgeSourceType | string;
  source_type?: WorkspaceKnowledgeSourceType | string;
  sourceName?: string;
  source_name?: string;
  sourceUrl?: string | null;
  source_url?: string | null;
  url?: string | null;
  text?: string;
  content?: string;
  fileName?: string;
  file_name?: string;
  fileBytes?: Uint8Array | ArrayBuffer | null;
  bytes?: Uint8Array | ArrayBuffer | null;
  data?: Uint8Array | ArrayBuffer | null;
  fileBase64?: string;
  mimeType?: string;
  contentType?: string;
  metadata?: Record<string, unknown>;
  documentId?: string;
  fetchImpl?: WorkspaceKnowledgeFetch;
};

export type IngestWorkspaceDocumentResult = {
  ok: true;
  workspaceId: string;
  sourceType: WorkspaceKnowledgeSourceType;
  sourceName: string;
  sourceUrl: string | null;
  documentId: string;
  chunkCount: number;
  chunksInserted: number;
  inserted: number;
  chunks: WorkspaceKnowledgeChunk[];
};

export type ChunkDocumentOptions = {
  maxChars?: number;
  chunkSize?: number;
  maxChunkChars?: number;
  overlapChars?: number;
  overlap?: number;
};

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isSourceType(value: unknown): value is WorkspaceKnowledgeSourceType {
  return (
    typeof value === "string" &&
    (WORKSPACE_KNOWLEDGE_SOURCE_TYPES as readonly string[]).includes(value)
  );
}

function tokenizeWords(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function resolveFetch(options: WorkspaceRagOptions): WorkspaceKnowledgeFetch {
  return options.fetchImpl ?? (fetch as unknown as WorkspaceKnowledgeFetch);
}

function resolveClient(options: WorkspaceRagOptions): SupabaseClient {
  return options.client ?? options.db ?? supabaseAdmin();
}

async function embedMany(texts: string[], options: WorkspaceRagOptions): Promise<number[][]> {
  if (options.embedder) {
    const embedded = await options.embedder(texts);
    return texts.map((_, index) => {
      const vector: unknown = embedded?.[index];
      return Array.isArray(vector) ? vector : [];
    });
  }
  return embedTexts(texts, { preferRemote: options.preferRemote ?? false });
}

// --------------------------------------------------------------- chunking

function overlapTail(text: string, overlapChars: number): string {
  if (overlapChars <= 0 || text.length <= overlapChars) return overlapChars > 0 ? text : "";
  const tail = text.slice(-overlapChars);
  const firstSpace = tail.indexOf(" ");
  return firstSpace > 0 && firstSpace < tail.length / 2 ? tail.slice(firstSpace + 1) : tail;
}

/**
 * Split document text into overlapping chunks of at most `maxChars`
 * (default 1200) characters, preferring paragraph/sentence boundaries so
 * chunks stay readable. Thai text without sentence punctuation falls back
 * to word/character packing. Empty or whitespace-only text yields no chunks.
 */
export function chunkDocumentText(
  text: string,
  options: ChunkDocumentOptions | number = {},
): string[] {
  const opts: ChunkDocumentOptions = typeof options === "number" ? { maxChars: options } : options;
  const maxChars = Math.max(
    50,
    Math.trunc(opts.maxChars ?? opts.chunkSize ?? opts.maxChunkChars ?? DEFAULT_CHUNK_CHARS),
  );
  const overlapChars = Math.max(
    0,
    Math.min(
      Math.trunc(opts.overlapChars ?? opts.overlap ?? DEFAULT_CHUNK_OVERLAP_CHARS),
      Math.floor(maxChars / 2),
    ),
  );
  const normalized = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!normalized) return [];

  const units = normalized
    .split(/\n+/)
    .flatMap((line) => line.match(/[^.!?\u2026]+[.!?\u2026]?/g) ?? [line])
    .map((unit) => unit.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
  };
  const seedWithOverlap = () => {
    const previous = chunks[chunks.length - 1] ?? "";
    current = overlapChars > 0 && previous ? overlapTail(previous, overlapChars) : "";
  };

  for (const unit of units.length > 0 ? units : [normalized]) {
    if (unit.length > maxChars) {
      flush();
      let start = 0;
      while (start < unit.length) {
        const piece = unit.slice(start, start + maxChars).trim();
        if (piece) chunks.push(piece);
        if (start + maxChars >= unit.length) break;
        start += Math.max(1, maxChars - overlapChars);
      }
      seedWithOverlap();
      continue;
    }
    const candidate = current ? `${current} ${unit}` : unit;
    if (candidate.length > maxChars && current.trim()) {
      flush();
      seedWithOverlap();
      current = current ? `${current} ${unit}` : unit;
      if (current.length > maxChars) {
        flush();
        seedWithOverlap();
        current = unit;
      }
    } else {
      current = candidate;
    }
  }
  flush();
  return chunks.filter((chunk) => chunk.trim().length > 0);
}

// ------------------------------------------------------------- HTML / CSV

export function decodeHtmlEntities(text: string): string {
  return String(text ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d{1,7});/g, (_match, code: string) => {
      const value = Number.parseInt(code, 10);
      try {
        return Number.isSafeInteger(value) ? String.fromCodePoint(value) : "";
      } catch {
        return "";
      }
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_match, code: string) => {
      const value = Number.parseInt(code, 16);
      try {
        return Number.isSafeInteger(value) ? String.fromCodePoint(value) : "";
      } catch {
        return "";
      }
    });
}

/** Reduce an HTML page to readable text (scripts/styles/head stripped). */
export function stripHtmlToText(html: string): string {
  const withoutScripts = String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const withBreaks = withoutScripts
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<t[dh][^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withBreaks)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}
export const extractHtmlText = stripHtmlToText;

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const source = String(csv ?? "").replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index] ?? "";
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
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
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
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
  return rows.filter((entry) => entry.some((cell) => cell.trim().length > 0));
}

/** Render CSV as readable `header: value` lines so embeddings keep context. */
export function csvToText(csv: string): string {
  const rows = parseCsvRows(csv);
  if (rows.length === 0) return "";
  if (rows.length === 1) return (rows[0] ?? []).join(" | ").trim();
  const headers = (rows[0] ?? []).map((header) => header.trim());
  return rows
    .slice(1)
    .map((row) =>
      row
        .map((cell, index) => {
          const value = cell.trim();
          if (!value) return "";
          const header = headers[index] ?? "";
          return header && header !== value ? `${header}: ${value}` : value;
        })
        .filter(Boolean)
        .join(" | "),
    )
    .filter(Boolean)
    .join("\n");
}
export const extractCsvText = csvToText;
export const parseCsvText = csvToText;

// ------------------------------------------------------------------- PDF

function latin1String(bytes: Uint8Array): string {
  let out = "";
  const step = 8192;
  for (let offset = 0; offset < bytes.length; offset += step) {
    out += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return out;
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\(\d{1,3})/g, (_match, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8) & 0xff),
    )
    .replace(/\\./g, "");
}

function pdfLiteralTexts(content: string): string[] {
  const texts: string[] = [];
  const shown = /\((?:\\.|[^()\\])*\)\s*(?:Tj|')/g;
  for (const match of content.matchAll(shown)) {
    const literal = match[0].match(/^\(((?:\\.|[^()\\])*)\)/)?.[1] ?? "";
    texts.push(unescapePdfString(literal));
  }
  const arrays = /\[(.*?)\]\s*TJ/gs;
  for (const match of content.matchAll(arrays)) {
    const parts: string[] = [];
    const literals = /\(((?:\\.|[^()\\])*)\)/g;
    for (const inner of (match[1] ?? "").matchAll(literals)) {
      parts.push(unescapePdfString(inner[1] ?? ""));
    }
    if (parts.length > 0) texts.push(parts.join(""));
  }
  const hexShown = /<([0-9a-fA-F\s]+)>\s*Tj/g;
  for (const match of content.matchAll(hexShown)) {
    const hex = (match[1] ?? "").replace(/\s+/g, "");
    if (hex.length < 2 || hex.length % 2 !== 0) continue;
    const bytes = new Uint8Array(hex.length / 2);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      let text = "";
      for (let index = 2; index + 1 < bytes.length; index += 2) {
        text += String.fromCharCode(((bytes[index] ?? 0) << 8) | (bytes[index + 1] ?? 0));
      }
      texts.push(text);
    } else {
      texts.push(latin1String(bytes));
    }
  }
  return texts.filter((text) => text.trim().length > 0);
}

/**
 * Best-effort PDF text extraction without extra dependencies: every content
 * stream is inflated (FlateDecode) when possible and its `(text) Tj` /
 * `[(text)] TJ` operators are decoded. Scanned/image-only PDFs yield "".
 */
export function extractPdfText(bytes: Uint8Array): string {
  const raw = latin1String(bytes);
  const pieces: string[] = [];
  let cursor = 0;
  while (cursor < raw.length) {
    const streamAt = raw.indexOf("stream", cursor);
    if (streamAt < 0) break;
    let dataStart = streamAt + "stream".length;
    if (raw[dataStart] === "\r") dataStart += 1;
    if (raw[dataStart] === "\n") dataStart += 1;
    const endAt = raw.indexOf("endstream", dataStart);
    if (endAt < 0) break;
    let dataEnd = endAt;
    while (dataEnd > dataStart && (raw[dataEnd - 1] === "\n" || raw[dataEnd - 1] === "\r")) {
      dataEnd -= 1;
    }
    const slice = bytes.subarray(dataStart, dataEnd);
    let decoded: Uint8Array | null = null;
    try {
      decoded = new Uint8Array(inflateSync(slice));
    } catch {
      decoded = slice;
    }
    pieces.push(...pdfLiteralTexts(latin1String(decoded)));
    cursor = endAt + "endstream".length;
  }
  if (pieces.length === 0) pieces.push(...pdfLiteralTexts(raw));
  return pieces
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .trim();
}

// ------------------------------------------------------------------ DOCX

function readZipEntries(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= 0; offset -= 1) {
    if (u32(offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("docx: ZIP end of central directory not found");
  const count = u16(eocd + 10);
  let cursor = u32(eocd + 16);
  const entries = new Map<string, Uint8Array>();
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > bytes.length || u32(cursor) !== 0x02014b50) break;
    const method = u16(cursor + 10);
    const compressedSize = u32(cursor + 20);
    const nameLength = u16(cursor + 28);
    const extraLength = u16(cursor + 30);
    const commentLength = u16(cursor + 32);
    const localOffset = u32(cursor + 42);
    const name = latin1String(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    const localNameLength = u16(localOffset + 26);
    const localExtraLength = u16(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    try {
      const data =
        method === 8 ? new Uint8Array(inflateRawSync(compressed)) : new Uint8Array(compressed);
      entries.set(name, data);
    } catch {
      // Skip unreadable entries; document.xml is what matters.
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function docxXmlToText(xml: string): string {
  return decodeHtmlEntities(xml)
    .replace(/<w:tab[^>]*\/?>/gi, "\t")
    .replace(/<w:br[^>]*\/?>/gi, "\n")
    .replace(/<\/w:p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

/** Best-effort DOCX text extraction from `word/document.xml` (+ headers/footers). */
export function extractDocxText(bytes: Uint8Array): string {
  const entries = readZipEntries(bytes);
  const names = [...entries.keys()]
    .filter((name) => name === "word/document.xml" || /^word\/(header|footer)\d*\.xml$/i.test(name))
    .sort(
      (a, b) =>
        Number(a === "word/document.xml" ? -1 : 0) - Number(b === "word/document.xml" ? -1 : 0),
    );
  const parts = names
    .map((name) => docxXmlToText(latin1String(entries.get(name) ?? new Uint8Array())))
    .filter(Boolean);
  return parts.join("\n").trim();
}

// ------------------------------------------------------------------- URL

function isPrivateIp(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe8")) {
    return /^[0-9a-f:]+$/i.test(host);
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a = 0, b = 0] = ipv4.slice(1).map((part) => Number(part));
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** Reject non-public URL targets before fetching user-supplied document URLs. */
export function assertPublicWorkspaceUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("workspace document URL is invalid");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("workspace document URL must use http or https");
  }
  if (parsed.username || parsed.password) {
    throw new Error("workspace document URL must not embed credentials");
  }
  if (isPrivateIp(parsed.hostname)) {
    throw new Error("workspace document URL must be publicly reachable");
  }
  return parsed;
}

function toBytes(value: Uint8Array | ArrayBuffer): Uint8Array {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

function inferSourceType(input: IngestWorkspaceDocumentInput): WorkspaceKnowledgeSourceType {
  const declared = input.sourceType ?? input.source_type;
  if (isSourceType(declared)) return declared;
  const name = (input.fileName ?? input.file_name ?? input.sourceName ?? "").toLowerCase();
  if (name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".docx")) return "docx";
  if (name.endsWith(".csv")) return "csv";
  const mime = (input.mimeType ?? input.contentType ?? "").toLowerCase();
  if (mime.includes("pdf")) return "pdf";
  if (mime.includes("wordprocessingml") || mime.includes("msword")) return "docx";
  if (mime.includes("csv")) return "csv";
  if (input.url || input.sourceUrl || input.source_url) return "url";
  return "note";
}

function bytesFromBase64(base64: string): Uint8Array {
  const compact = base64.replace(/\s+/g, "");
  if (compact.length > Math.ceil((MAX_WORKSPACE_FILE_BYTES * 4) / 3) + 8) {
    throw new Error("workspace document file exceeds the size limit");
  }
  const buffer = Buffer.from(compact, "base64");
  if (buffer.length > MAX_WORKSPACE_FILE_BYTES) {
    throw new Error("workspace document file exceeds the size limit");
  }
  return new Uint8Array(buffer);
}

function bytesFromInput(input: IngestWorkspaceDocumentInput): Uint8Array | null {
  const raw = input.fileBytes ?? input.bytes ?? input.data ?? null;
  if (raw) {
    const bytes = toBytes(raw);
    if (bytes.length > MAX_WORKSPACE_FILE_BYTES) {
      throw new Error("workspace document file exceeds the size limit");
    }
    return bytes;
  }
  if (input.fileBase64) return bytesFromBase64(input.fileBase64);
  return null;
}

/** Fetch a URL document and reduce it to text (HTML stripped, PDF/DOCX/CSV decoded). */
export async function extractUrlText(
  rawUrl: string,
  options: WorkspaceRagOptions = {},
): Promise<string> {
  const url = assertPublicWorkspaceUrl(rawUrl);
  const fetchImpl = resolveFetch(options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetchImpl(url.toString(), {
      headers: { "User-Agent": "TrendRail Workspace Knowledge" },
      signal: controller.signal,
      redirect: "follow",
    });
    if (response.ok === false || response.status < 200 || response.status >= 300) {
      throw new Error(`workspace document URL fetch failed (${response.status})`);
    }
    const contentType = (response.headers?.get("content-type") ?? "").toLowerCase();
    if (contentType.includes("pdf")) {
      return extractPdfText(new Uint8Array(await response.arrayBuffer()));
    }
    if (contentType.includes("wordprocessingml") || contentType.includes("msword")) {
      return extractDocxText(new Uint8Array(await response.arrayBuffer()));
    }
    const text = await response.text();
    if (contentType.includes("csv")) return csvToText(text);
    return stripHtmlToText(text) || text.trim();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extract plain text from any supported workspace document input: raw text
 * or CSV text, uploaded PDF/DOCX/CSV bytes (or base64), or a fetched URL.
 */
export async function extractWorkspaceDocumentText(
  input: IngestWorkspaceDocumentInput,
  options: WorkspaceRagOptions = {},
): Promise<string> {
  const sourceType = inferSourceType(input);
  const bytes = bytesFromInput(input);
  if (bytes) {
    if (sourceType === "pdf") return extractPdfText(bytes);
    if (sourceType === "docx") return extractDocxText(bytes);
    if (sourceType === "csv") return csvToText(latin1String(bytes));
    return latin1String(bytes);
  }
  const url = cleanString(input.url ?? input.sourceUrl ?? input.source_url);
  const text = cleanString(input.text ?? input.content);
  if ((sourceType === "url" || sourceType === "competitor_url") && url && !text) {
    return extractUrlText(url, { ...options, fetchImpl: input.fetchImpl ?? options.fetchImpl });
  }
  if (sourceType === "csv" && text) return csvToText(text);
  if (text) return text;
  if (url)
    return extractUrlText(url, { ...options, fetchImpl: input.fetchImpl ?? options.fetchImpl });
  return "";
}
export const extractDocumentText = extractWorkspaceDocumentText;

// ------------------------------------------------------------- ingestion

type IngestArgs = {
  input: IngestWorkspaceDocumentInput;
  options: WorkspaceRagOptions;
  workspaceIdOverride?: string;
};

function parseIngestArgs(args: unknown[]): IngestArgs {
  if (typeof args[0] === "string") {
    return {
      workspaceIdOverride: args[0],
      input: (args[1] as IngestWorkspaceDocumentInput | undefined) ?? {},
      options: (args[2] as WorkspaceRagOptions | undefined) ?? {},
    };
  }
  return {
    input: (args[0] as IngestWorkspaceDocumentInput | undefined) ?? {},
    options: (args[1] as WorkspaceRagOptions | undefined) ?? {},
  };
}

/**
 * Extract, chunk, embed, and insert one workspace document. All chunks share
 * one `documentId` in metadata so `listWorkspaceDocuments` can regroup them.
 * Throws on empty text or database errors; callers map errors to 4xx/5xx.
 */
export async function ingestWorkspaceDocument(
  input: IngestWorkspaceDocumentInput,
  options?: WorkspaceRagOptions,
): Promise<IngestWorkspaceDocumentResult>;
export async function ingestWorkspaceDocument(
  workspaceId: string,
  input: IngestWorkspaceDocumentInput,
  options?: WorkspaceRagOptions,
): Promise<IngestWorkspaceDocumentResult>;
export async function ingestWorkspaceDocument(
  ...args: unknown[]
): Promise<IngestWorkspaceDocumentResult> {
  const { input, options, workspaceIdOverride } = parseIngestArgs(args);
  const workspaceId = cleanString(workspaceIdOverride ?? input.workspaceId ?? input.workspace_id);
  if (!workspaceId) throw new Error("workspaceId is required");
  const sourceType = inferSourceType(input);
  const sourceUrl = cleanString(input.url ?? input.sourceUrl ?? input.source_url) || null;
  let sourceName = cleanString(
    input.sourceName ?? input.source_name ?? input.fileName ?? input.file_name,
  );
  if (!sourceName && sourceUrl) {
    try {
      sourceName = new URL(sourceUrl).hostname;
    } catch {
      sourceName = "";
    }
  }
  const extracted = await extractWorkspaceDocumentText(input, options);
  const text = extracted.trim().slice(0, MAX_WORKSPACE_DOCUMENT_CHARS);
  if (!sourceName) sourceName = text.split("\n")[0]?.trim().slice(0, 120) || "Untitled document";
  if (!text) throw new Error("workspace document text is empty");

  const chunks = chunkDocumentText(text);
  if (chunks.length === 0) throw new Error("workspace document text is empty");
  const embeddings = await embedMany(chunks, options);
  const documentId = cleanString(input.documentId) || randomUUID();
  const ingestedAt = (options.now ?? new Date()).toISOString();
  const rows = chunks.map((content, chunkIndex) => ({
    workspace_id: workspaceId,
    source_type: sourceType,
    source_name: sourceName,
    source_url: sourceUrl,
    chunk_index: chunkIndex,
    content,
    metadata: {
      ...(input.metadata && typeof input.metadata === "object" ? input.metadata : {}),
      documentId,
      sourceName,
      chunkCount: chunks.length,
      ingestedAt,
    },
    embedding: toPgVectorLiteral(embeddings[chunkIndex] ?? []),
  }));

  const db = resolveClient(options);
  type InsertOutcome = { data: unknown; error: { message: string } | null };
  const builder = db.from(WORKSPACE_KNOWLEDGE_TABLE).insert(rows) as unknown as {
    select?: (cols: string) => PromiseLike<InsertOutcome>;
  } & PromiseLike<InsertOutcome>;
  const executed: PromiseLike<InsertOutcome> =
    typeof builder.select === "function"
      ? builder.select(
          "id,workspace_id,source_type,source_name,source_url,chunk_index,content,metadata,created_at",
        )
      : builder;
  const { data, error } = await executed;
  if (error) throw new Error(`ingest workspace document: ${error.message}`);

  const insertedChunks = normalizeChunks(data, workspaceId);
  return {
    ok: true,
    workspaceId,
    sourceType,
    sourceName,
    sourceUrl,
    documentId,
    chunkCount: chunks.length,
    chunksInserted: insertedChunks.length > 0 ? insertedChunks.length : chunks.length,
    inserted: insertedChunks.length > 0 ? insertedChunks.length : chunks.length,
    chunks: insertedChunks,
  };
}

// ---------------------------------------------------------------- search

function parseEmbedding(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map((entry) => {
      const number = typeof entry === "number" ? entry : Number(entry);
      return Number.isFinite(number) ? number : 0;
    });
  }
  if (typeof value === "string") {
    return (value.match(/[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g) ?? []).map((entry) =>
      Number(entry),
    );
  }
  return [];
}

function finiteNumber(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function trigramSimilarity(a: string, b: string): number {
  const trigramsOf = (value: string): Set<string> => {
    const set = new Set<string>();
    for (const word of tokenizeWords(value)) {
      const padded = `  ${word} `;
      const chars = Array.from(padded);
      for (let index = 0; index + 3 <= chars.length; index += 1) {
        set.add(chars.slice(index, index + 3).join(""));
      }
    }
    return set;
  };
  const setA = trigramsOf(a);
  const setB = trigramsOf(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const trigram of setA) if (setB.has(trigram)) intersection += 1;
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function lexicalScore(query: string, sourceName: string, content: string): number {
  const cleanQuery = cleanString(query);
  if (!cleanQuery) return 0;
  const lowerQuery = cleanQuery.toLowerCase();
  const documentText = `${sourceName} ${content}`;
  const trgm = Math.max(
    trigramSimilarity(cleanQuery, content),
    trigramSimilarity(cleanQuery, documentText),
  );
  const ilike =
    content.toLowerCase().includes(lowerQuery) || sourceName.toLowerCase().includes(lowerQuery)
      ? 1
      : 0;
  const documentTokens = new Set(tokenizeWords(documentText));
  const queryTokens = [...new Set(tokenizeWords(cleanQuery))];
  const tsquery =
    queryTokens.length > 0 && queryTokens.every((token) => documentTokens.has(token)) ? 1 : 0;
  return (trgm + ilike + tsquery) / 3;
}

function normalizeChunkRow(row: unknown): WorkspaceKnowledgeChunk | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const record = row as Record<string, unknown>;
  const workspaceId = cleanString(record.workspace_id ?? record.workspaceId);
  const sourceTypeRaw = cleanString(record.source_type ?? record.sourceType);
  const content = cleanString(record.content);
  if (!workspaceId || !content) return null;
  return {
    id: cleanString(record.id),
    workspace_id: workspaceId,
    source_type: isSourceType(sourceTypeRaw) ? sourceTypeRaw : "note",
    source_name: cleanString(record.source_name ?? record.sourceName) || "Untitled document",
    source_url:
      typeof (record.source_url ?? record.sourceUrl) === "string"
        ? cleanString(record.source_url ?? record.sourceUrl) || null
        : null,
    chunk_index: Math.max(0, Math.trunc(finiteNumber(record.chunk_index ?? record.chunkIndex, 0))),
    content,
    metadata:
      record.metadata && typeof record.metadata === "object" && !Array.isArray(record.metadata)
        ? (record.metadata as Record<string, unknown>)
        : {},
    created_at:
      typeof (record.created_at ?? record.createdAt) === "string"
        ? cleanString(record.created_at ?? record.createdAt) || null
        : null,
  };
}

function normalizeChunks(data: unknown, workspaceId?: string): WorkspaceKnowledgeChunk[] {
  const rows = Array.isArray(data) ? data : [];
  return rows
    .map((row) => normalizeChunkRow(row))
    .filter(
      (row): row is WorkspaceKnowledgeChunk =>
        row !== null && (!workspaceId || row.workspace_id === workspaceId),
    );
}

/**
 * Pure offline mirror of `search_workspace_knowledge` scoring:
 * `semantic = 0.6 * vector + 0.4 * lexical`. Rows belonging to any other
 * workspace are filtered out first, so cross-workspace leakage is impossible
 * even for in-memory callers.
 */
export type RankedWorkspaceChunk<T extends Record<string, unknown> = Record<string, unknown>> =
  T & {
    semantic_score: number;
    vector_score: number;
    lexical_score: number;
    score: number;
  };

export function rankWorkspaceKnowledgeChunks<T extends Record<string, unknown>>(
  chunks: readonly T[],
  query: string,
  queryEmbedding: readonly number[] | string | null | undefined,
  workspaceId?: string,
  options: { limit?: number } = {},
): RankedWorkspaceChunk<T>[] {
  const limit =
    options.limit === undefined
      ? DEFAULT_WORKSPACE_SEARCH_LIMIT
      : Number.isFinite(options.limit)
        ? Math.max(0, Math.trunc(options.limit))
        : DEFAULT_WORKSPACE_SEARCH_LIMIT;
  const queryVector = parseEmbedding(queryEmbedding);
  const scored: Array<
    T & { semantic_score: number; vector_score: number; lexical_score: number; score: number }
  > = [];
  for (const chunk of Array.isArray(chunks) ? chunks : []) {
    if (!chunk || typeof chunk !== "object") continue;
    const normalized = normalizeChunkRow(chunk);
    if (!normalized) continue;
    if (workspaceId && normalized.workspace_id !== workspaceId) continue;
    const vectorScore =
      queryVector.length > 0
        ? Math.max(0, Math.min(1, cosineSimilarity(parseEmbedding(chunk.embedding), queryVector)))
        : 0;
    const lexScore = lexicalScore(query, normalized.source_name, normalized.content);
    const semanticScore = 0.6 * vectorScore + 0.4 * lexScore;
    scored.push({
      ...chunk,
      semantic_score: semanticScore,
      vector_score: vectorScore,
      lexical_score: lexScore,
      score: semanticScore,
    });
  }
  scored.sort((a, b) => b.semantic_score - a.semantic_score);
  return scored.slice(0, limit);
}
export const rankWorkspaceChunks = rankWorkspaceKnowledgeChunks;

type SearchArgs = {
  workspaceId: string;
  query: string;
  options: WorkspaceRagOptions;
};

function parseSearchArgs(args: unknown[]): SearchArgs {
  if (typeof args[0] === "string") {
    const workspaceId = args[0];
    const query = typeof args[1] === "string" ? args[1] : "";
    const third = args[2];
    const options: WorkspaceRagOptions =
      typeof third === "number" ? { limit: third } : ((third as WorkspaceRagOptions) ?? {});
    return { workspaceId, query, options };
  }
  const input = (args[0] as Record<string, unknown> | undefined) ?? {};
  return {
    workspaceId: cleanString(input.workspaceId ?? input.workspace_id),
    query: cleanString(input.query ?? input.q),
    options: (args[1] as WorkspaceRagOptions) ?? {},
  };
}

/**
 * Hybrid-search one workspace's private knowledge via the
 * `search_workspace_knowledge` RPC (0.6 vector + 0.4 lexical, strictly
 * scoped to `p_workspace_id`). Any returned row from another workspace is
 * dropped client-side as a second line of defense.
 */
export async function searchWorkspaceKnowledge(
  workspaceId: string,
  query: string,
  options?: WorkspaceRagOptions,
): Promise<WorkspaceKnowledgeSearchResult[]>;
export async function searchWorkspaceKnowledge(
  input: { workspaceId: string; query: string },
  options?: WorkspaceRagOptions,
): Promise<WorkspaceKnowledgeSearchResult[]>;
export async function searchWorkspaceKnowledge(
  ...args: unknown[]
): Promise<WorkspaceKnowledgeSearchResult[]> {
  const { workspaceId, query, options } = parseSearchArgs(args);
  if (!workspaceId) throw new Error("workspaceId is required");
  const cleanQuery = cleanString(query);
  if (!cleanQuery) return [];
  const limit = Math.max(
    1,
    Math.min(
      50,
      Math.trunc(options.limit ?? DEFAULT_WORKSPACE_SEARCH_LIMIT) || DEFAULT_WORKSPACE_SEARCH_LIMIT,
    ),
  );
  const embeddings = await embedMany([cleanQuery], options);
  const db = resolveClient(options);
  const { data, error } = await db.rpc("search_workspace_knowledge", {
    p_workspace_id: workspaceId,
    p_query: cleanQuery,
    p_embedding: toPgVectorLiteral(embeddings[0] ?? []),
    p_limit: limit,
  });
  if (error) throw new Error(`search_workspace_knowledge: ${error.message}`);

  const results: WorkspaceKnowledgeSearchResult[] = [];
  for (const row of Array.isArray(data) ? data : []) {
    const normalized = normalizeChunkRow(row);
    if (!normalized || normalized.workspace_id !== workspaceId) continue;
    const record = row as Record<string, unknown>;
    const semanticScore = finiteNumber(
      record.semantic_score ?? record.semanticScore ?? record.score,
      0,
    );
    results.push({
      ...normalized,
      semantic_score: semanticScore,
      vector_score: finiteNumber(record.vector_score ?? record.vectorScore, 0),
      lexical_score: finiteNumber(record.lexical_score ?? record.lexicalScore, 0),
      score: finiteNumber(record.score, semanticScore),
    });
  }
  return results.slice(0, limit);
}

// ---------------------------------------------------------------- listing

function documentKey(chunk: WorkspaceKnowledgeChunk): string {
  const documentId = cleanString(chunk.metadata.documentId);
  if (documentId) return `doc:${documentId}`;
  return [
    chunk.source_type,
    chunk.source_name,
    chunk.source_url ?? "",
    chunk.created_at ?? "",
  ].join("|");
}

/**
 * List one workspace's knowledge documents (chunks regrouped by ingestion
 * batch). Rows are always filtered by `workspace_id` in the query itself.
 */
export async function listWorkspaceDocuments(
  workspaceId: string,
  options: WorkspaceRagOptions = {},
): Promise<WorkspaceKnowledgeDocument[]> {
  if (!cleanString(workspaceId)) throw new Error("workspaceId is required");
  const db = resolveClient(options);
  const limit = Math.max(1, Math.min(5000, Math.trunc(options.limit ?? 1000) || 1000));
  const { data, error } = await db
    .from(WORKSPACE_KNOWLEDGE_TABLE)
    .select(
      "id,workspace_id,source_type,source_name,source_url,chunk_index,content,metadata,created_at",
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .order("chunk_index", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`list workspace documents: ${error.message}`);

  const chunks = normalizeChunks(data, workspaceId);
  const groups = new Map<string, WorkspaceKnowledgeChunk[]>();
  for (const chunk of chunks) {
    const key = documentKey(chunk);
    const existing = groups.get(key);
    if (existing) existing.push(chunk);
    else groups.set(key, [chunk]);
  }

  const documents: WorkspaceKnowledgeDocument[] = [...groups.values()].map((group) => {
    const sorted = [...group].sort((a, b) => a.chunk_index - b.chunk_index);
    const first = sorted[0] as WorkspaceKnowledgeChunk;
    const documentId = cleanString(first.metadata.documentId) || null;
    const times = sorted
      .map((chunk) => chunk.created_at)
      .filter((value): value is string => Boolean(value))
      .sort();
    return {
      documentId,
      source_type: first.source_type,
      sourceType: first.source_type,
      source_name: first.source_name,
      sourceName: first.source_name,
      source_url: first.source_url,
      sourceUrl: first.source_url,
      chunkCount: sorted.length,
      chunkIndexes: sorted.map((chunk) => chunk.chunk_index),
      createdAt: times[0] ?? null,
      updatedAt: times[times.length - 1] ?? null,
      preview: (first.content ?? "").slice(0, 200),
      chunks: sorted,
    };
  });
  documents.sort((a, b) => {
    const timeA = a.updatedAt ? Date.parse(a.updatedAt) : Number.NEGATIVE_INFINITY;
    const timeB = b.updatedAt ? Date.parse(b.updatedAt) : Number.NEGATIVE_INFINITY;
    return timeB - timeA;
  });
  return documents;
}
