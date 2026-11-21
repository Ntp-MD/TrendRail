/**
 * Portable document contract for the manual analysis workbench.
 *
 * Pure module: no server-only, Supabase or network imports, so Node fixtures can load it
 * directly. It owns validation, the versioned JSON file contract and the table CSV.
 */

import { csvCell } from "@/lib/data/analysis-export";

export const ANALYSIS_FORMAT = "trendrail.analysis";
export const ANALYSIS_VERSION = 1;
export const ANALYSIS_MAX_ROWS = 100;
export const ANALYSIS_MAX_SNAPSHOTS = 200;
export const ANALYSIS_MAX_FINDINGS = 50;
export const ANALYSIS_MAX_FILE_BYTES = 1024 * 1024;

export type Metric = { name: string; value: number; unit: string };

export type Snapshot = {
  id: string;
  itemId?: string;
  channel: string;
  url: string;
  excerpt: string;
  publishedAt?: string | null;
  observedAt?: string | null;
  metrics: Metric[];
};

export type AnalysisRow = {
  id: string;
  snapshotId: string;
  message: string;
  offer: string;
  terms: string[];
  note: string;
  includeInCsv: boolean;
};

export type Finding = {
  id: string;
  text: string;
  snapshotIds: string[];
};

export type Keyword = {
  id: string;
  text: string;
  observed: boolean;
  rationale: string;
  findingId: string;
};

export type AnalysisDocument = {
  question: string;
  context: { businessName?: string; topic?: string; market?: string };
  snapshots: Snapshot[];
  rows: AnalysisRow[];
  findings: Finding[];
  keywords: Keyword[];
  gaps: string[];
};

export type ExportedAnalysis = {
  format: typeof ANALYSIS_FORMAT;
  version: typeof ANALYSIS_VERSION;
  exportedAt: string;
  analysisId?: string;
  revision?: number;
  document: AnalysisDocument;
};

export type ImportResult =
  | {
      ok: true;
      document: AnalysisDocument;
      counts: { rows: number; snapshots: number; findings: number };
      errors: [];
    }
  | { ok: false; document?: undefined; counts?: undefined; errors: string[] };

const isText = (value: unknown): value is string => typeof value === "string";

/** Return every structural or reference error in a document; never throws. */
export function validateDocument(document: unknown): string[] {
  const errors: string[] = [];
  if (!document || typeof document !== "object") return ["document must be an object"];
  const doc = document as Partial<AnalysisDocument>;
  if (!isText(doc.question) || !doc.question.trim()) errors.push("question is required");

  const snapshots = Array.isArray(doc.snapshots) ? doc.snapshots : [];
  const rows = Array.isArray(doc.rows) ? doc.rows : [];
  const findings = Array.isArray(doc.findings) ? doc.findings : [];
  const keywords = Array.isArray(doc.keywords) ? doc.keywords : [];
  if (snapshots.length > ANALYSIS_MAX_SNAPSHOTS) errors.push(`too many snapshots`);
  if (rows.length > ANALYSIS_MAX_ROWS) errors.push(`too many rows`);
  if (findings.length > ANALYSIS_MAX_FINDINGS) errors.push(`too many findings`);

  const snapshotIds = new Set(snapshots.map((snapshot) => snapshot?.id));
  const findingIds = new Set(findings.map((finding) => finding?.id));

  for (const row of rows) {
    if (!isText(row?.id) || !row.id.trim()) errors.push("row id is required");
    if (!snapshotIds.has(row?.snapshotId)) errors.push(`row cites unknown snapshot ${row?.snapshotId}`);
    if (!isText(row?.message)) errors.push(`row ${row?.id} message must be text`);
    if (!Array.isArray(row?.terms) || row.terms.some((term) => !isText(term))) {
      errors.push(`row ${row?.id} terms must be text`);
    }
  }
  for (const finding of findings) {
    if (!isText(finding?.id) || !finding.id.trim()) errors.push("finding id is required");
    if (!isText(finding?.text) || !finding.text.trim()) errors.push("finding text is required");
    for (const id of Array.isArray(finding?.snapshotIds) ? finding.snapshotIds : []) {
      if (!snapshotIds.has(id)) errors.push(`finding ${finding.id} cites unknown snapshot ${id}`);
    }
  }
  for (const keyword of keywords) {
    if (!isText(keyword?.text) || !keyword.text.trim()) errors.push("keyword text is required");
    if (!findingIds.has(keyword?.findingId)) {
      errors.push(`keyword ${keyword.id} cites unknown finding ${keyword.findingId}`);
    }
  }
  return errors;
}

/** Build the download file from a validated document. */
export function buildExport(
  document: AnalysisDocument,
  meta: { exportedAt: string; analysisId?: string; revision?: number },
): ExportedAnalysis {
  return {
    format: ANALYSIS_FORMAT,
    version: ANALYSIS_VERSION,
    exportedAt: meta.exportedAt,
    ...(meta.analysisId ? { analysisId: meta.analysisId } : {}),
    ...(meta.revision ? { revision: meta.revision } : {}),
    document,
  };
}

/** Validate an import file before any write; return preview counts on success. */
export function parseImport(text: string): ImportResult {
  if (typeof text !== "string" || text.length > ANALYSIS_MAX_FILE_BYTES) {
    return { ok: false, errors: ["file size exceeds the limit"] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["file is not valid JSON"] };
  }
  if (!parsed || typeof parsed !== "object") return { ok: false, errors: ["file must be an object"] };
  const file = parsed as Partial<ExportedAnalysis>;
  if (file.format !== ANALYSIS_FORMAT) return { ok: false, errors: ["unsupported format"] };
  if (file.version !== ANALYSIS_VERSION) return { ok: false, errors: ["unsupported version"] };
  const errors = validateDocument(file.document);
  if (errors.length) return { ok: false, errors };

  const document = file.document as AnalysisDocument;
  return {
    ok: true,
    document,
    counts: {
      rows: document.rows.length,
      snapshots: document.snapshots.length,
      findings: document.findings.length,
    },
    errors: [],
  };
}

const CSV_HEADER = [
  "row",
  "channel",
  "message",
  "offer",
  "observed_terms",
  "source_url",
  "published",
  "observed",
  "metrics",
];

/** Selected rows with their source links, in displayed order; notes stay private. */
export function csvProjection(document: AnalysisDocument): string {
  const snapshots = new Map(document.snapshots.map((snapshot) => [snapshot.id, snapshot]));
  const rows = document.rows
    .filter((row) => row.includeInCsv)
    .map((row) => {
      const snapshot = snapshots.get(row.snapshotId);
      const metrics = (snapshot?.metrics ?? [])
        .map((metric) => `${metric.name}=${metric.value} ${metric.unit}`)
        .join("; ");
      return [
        row.id,
        snapshot?.channel ?? "unknown",
        row.message,
        row.offer,
        row.terms.join(" "),
        snapshot?.url ?? "",
        snapshot?.publishedAt ?? "",
        snapshot?.observedAt ?? "",
        metrics,
      ]
        .map(csvCell)
        .join(",");
    });
  return `\uFEFF${[CSV_HEADER.join(","), ...rows].join("\r\n")}`;
}
