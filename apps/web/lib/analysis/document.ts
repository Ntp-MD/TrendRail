/**
 * Portable document contract for the manual analysis workbench.
 *
 * Pure module: no server-only, Supabase or network imports, so Node fixtures can load it
 * directly. It owns validation, the versioned JSON file contract and the table CSV.
 */

import { type BrainProvenance, validateProvenance } from "@/lib/ai/contracts";
import { csvCell } from "@/lib/data/analysis-export";
import { sourceLabel } from "@/lib/data/sources";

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

export type BusinessAction = {
  id: string;
  objective: string;
  findingIds: string[];
  evidence: string[];
  uncertainty: string;
  downside: string;
  steps: string[];
  successMeasure: string;
};

export type AnalysisDocument = {
  question: string;
  context: {
    businessName?: string;
    products?: string;
    audience?: string;
    goals?: string;
    competitors?: string;
    tone?: string;
    topic?: string;
    market?: string;
  };
  snapshots: Snapshot[];
  rows: AnalysisRow[];
  findings: Finding[];
  keywords: Keyword[];
  gaps: string[];
  actions?: BusinessAction[];
  provenance?: BrainProvenance;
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
  if (doc.context !== undefined) {
    if (!doc.context || typeof doc.context !== "object" || Array.isArray(doc.context)) {
      errors.push("context must be an object");
    } else {
      for (const [key, value] of Object.entries(doc.context)) {
        if (!isText(value)) errors.push(`context.${key} must be text`);
      }
    }
  }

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
    if (!snapshotIds.has(row?.snapshotId))
      errors.push(`row cites unknown snapshot ${row?.snapshotId}`);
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
  for (const action of Array.isArray(doc.actions) ? doc.actions : []) {
    if (!isText(action?.objective) || !action.objective.trim()) {
      errors.push("action objective is required");
    }
    for (const id of Array.isArray(action?.findingIds) ? action.findingIds : []) {
      if (!findingIds.has(id)) errors.push(`action ${action.id} cites unknown finding ${id}`);
    }
    if (!isText(action?.downside) || !action.downside.trim())
      errors.push("action downside is required");
    if (!Array.isArray(action?.steps) || action.steps.length === 0)
      errors.push("action steps are required");
    if (!isText(action?.successMeasure) || !action.successMeasure.trim()) {
      errors.push("action success measure is required");
    }
  }
  if (doc.provenance !== undefined && validateProvenance(doc.provenance) === null) {
    errors.push("provenance is invalid");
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
  if (!parsed || typeof parsed !== "object")
    return { ok: false, errors: ["file must be an object"] };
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

export type SuggestionResult = {
  keywords: Keyword[];
  sampleSize: number;
  unknownMetrics: number;
};

/**
 * Deterministic assistance over the selected passages. A term is suggested only when it
 * actually occurs in a passage cited by a finding, so suggestions cannot invent evidence
 * or point at a foreign finding. Unknown metrics stay unknown.
 */
export function suggestFromSelection(document: AnalysisDocument): SuggestionResult {
  const cited = new Set(document.findings.flatMap((finding) => finding.snapshotIds));
  const terms = new Set<string>();
  for (const row of document.rows) {
    for (const term of row.terms) {
      if (term.trim()) terms.add(term.trim());
    }
  }

  const keywords: Keyword[] = [];
  let index = 1;
  for (const term of terms) {
    const lower = term.toLowerCase();
    const matches = document.snapshots.filter(
      (snapshot) => cited.has(snapshot.id) && snapshot.excerpt.toLowerCase().includes(lower),
    );
    if (!matches.length) continue;
    const finding = document.findings.find((item) =>
      matches.some((snapshot) => item.snapshotIds.includes(snapshot.id)),
    );
    if (!finding) continue;
    keywords.push({
      id: `suggested-${index++}`,
      text: term,
      observed: true,
      rationale: `Observed in ${matches.length} of ${document.rows.length} selected passages; cited by ${finding.id}.`,
      findingId: finding.id,
    });
  }

  const unknownMetrics = document.rows.filter((row) => {
    const snapshot = document.snapshots.find((item) => item.id === row.snapshotId);
    return !snapshot || snapshot.metrics.length === 0;
  }).length;

  return { keywords, sampleSize: document.rows.length, unknownMetrics };
}

export type ActionResult =
  | { ok: true; action: BusinessAction }
  | { ok: false; question: string; action?: undefined };

/**
 * Rule-based action card from the current evidence. An empty or unsupported evidence set
 * returns the open question instead of inventing a recommendation or a lift estimate.
 */
export function buildActionCard(document: AnalysisDocument): ActionResult {
  const usable = document.findings.filter((finding) =>
    finding.snapshotIds.some((id) => document.snapshots.some((snapshot) => snapshot.id === id)),
  );
  if (!usable.length || !document.question.trim()) {
    const open = [document.question.trim() || "the stated question"];
    open.push(
      document.findings.length
        ? "a finding that cites an available passage"
        : "at least one finding citing a source passage",
    );
    open.push(...document.gaps);
    return { ok: false, question: `Still open: ${open.join("; ")}.` };
  }

  const finding = usable[0];
  const cited = document.snapshots.filter((snapshot) => finding.snapshotIds.includes(snapshot.id));
  const evidence = cited.map((snapshot) => {
    const pub = snapshot.publishedAt ? snapshot.publishedAt.slice(0, 10) : "";
    const obs = snapshot.observedAt ? snapshot.observedAt.slice(0, 10) : "";
    const date = pub ? `published ${pub}` : obs ? `observed ${obs}` : "date unknown";
    return `${sourceLabel(snapshot.channel)}: ${snapshot.excerpt}${snapshot.url ? ` — ${snapshot.url}` : ""} (${date})`;
  });
  const business = document.context?.businessName?.trim() || "the business";
  const audience = document.context?.audience?.trim() || "the confirmed audience";
  const goal = document.context?.goals?.trim() || "";
  return {
    ok: true,
    action: {
      id: `action-${finding.id}`,
      objective: document.question.trim(),
      findingIds: [finding.id],
      evidence,
      uncertainty: document.gaps.length
        ? document.gaps.join("; ")
        : "No recorded gaps; confirm the passage and dates with the owner before acting.",
      downside:
        "Expected benefit is unknown until measured; the trial may not improve the outcome and consumes owner time.",
      steps: [
        "Confirm each cited passage against its original source.",
        `Run the change for a bounded trial with ${audience}.`,
        `Compare the trial against ${business}'s own baseline.`,
      ],
      successMeasure: goal
        ? `Measure progress toward "${goal}" during the trial against the recorded baseline; expected lift is unknown until measured.`
        : "Measure the target business outcome and margin during the trial against the recorded baseline; expected lift is unknown until measured.",
    },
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
