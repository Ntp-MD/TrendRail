/**
 * Inbound spreadsheet mapping for the analysis workbench.
 *
 * Pure module: parses a bounded CSV, proposes a heading mapping and previews provenance
 * before anything is applied. Rows without a source link or quoted text stay as notes and
 * can never become evidence for a factual finding.
 */

export const CSV_IMPORT_MAX_BYTES = 1024 * 1024;
export const CSV_IMPORT_MAX_ROWS = 500;

export type CsvMapping = {
  url: string | null;
  channel: string | null;
  excerpt: string | null;
  note: string | null;
};

export type CsvPreviewRow = {
  url: string;
  channel: string;
  excerpt: string;
  note: string;
  usable: boolean;
};

export type CsvPreview = {
  ok: boolean;
  errors: string[];
  mapping: CsvMapping;
  rows: CsvPreviewRow[];
  duplicates: string[];
  unmapped: string[];
};

const HEADERS: Record<keyof CsvMapping, string[]> = {
  url: ["source url", "url", "source link", "link", "แหล่งที่มา", "ลิงก์", "ลิงค์"],
  channel: ["channel", "source channel", "platform", "ช่องทาง", "แพลตฟอร์ม"],
  excerpt: [
    "quoted text",
    "quoted passage",
    "excerpt",
    "passage",
    "text",
    "ข้อความ",
    "ข้อความต้นฉบับ",
  ],
  note: ["analyst note", "note", "notes", "หมายเหตุ", "บันทึก"],
};

function parseRecords(text: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field.trim());
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length)) records.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field.trim());
    if (row.some((cell) => cell.length)) records.push(row);
  }
  return records;
}

function mapHeader(header: string): keyof CsvMapping | null {
  const normalized = header.trim().toLowerCase();
  for (const [key, aliases] of Object.entries(HEADERS) as Array<[keyof CsvMapping, string[]]>) {
    if (aliases.includes(normalized)) return key;
  }
  return null;
}

/** Parse and preview a spreadsheet without writing anything. */
export function previewCsvImport(text: string): CsvPreview {
  const empty: CsvPreview = {
    ok: false,
    errors: [],
    mapping: { url: null, channel: null, excerpt: null, note: null },
    rows: [],
    duplicates: [],
    unmapped: [],
  };
  if (typeof text !== "string" || text.length > CSV_IMPORT_MAX_BYTES) {
    return { ...empty, errors: ["file size exceeds the limit"] };
  }
  const records = parseRecords(text);
  if (records.length < 2) return { ...empty, errors: ["file needs a heading row and data"] };

  const [headers, ...data] = records;
  const mapping: CsvMapping = { url: null, channel: null, excerpt: null, note: null };
  const unmapped: string[] = [];
  headers.forEach((header) => {
    const key = mapHeader(header);
    if (key && !mapping[key]) mapping[key] = header;
    else if (!key) unmapped.push(header);
  });

  const rows: CsvPreviewRow[] = data.slice(0, CSV_IMPORT_MAX_ROWS).map((record) => {
    const cell = (key: keyof CsvMapping) => {
      const header = mapping[key];
      const index = header ? headers.indexOf(header) : -1;
      return index >= 0 ? String(record[index] ?? "") : "";
    };
    const url = cell("url");
    const excerpt = cell("excerpt");
    return {
      url,
      channel: cell("channel") || "unknown",
      excerpt,
      note: cell("note"),
      usable: Boolean(url.trim() && excerpt.trim()),
    };
  });

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const row of rows) {
    if (!row.usable) continue;
    if (seen.has(row.url)) duplicates.add(row.url);
    seen.add(row.url);
  }

  return {
    ok: true,
    errors: [],
    mapping,
    rows,
    duplicates: [...duplicates],
    unmapped,
  };
}

/** Apply a reviewed preview: one snapshot per usable URL, everything else stays a note. */
export function applyCsvImport(preview: CsvPreview): {
  snapshots: Array<{
    id: string;
    channel: string;
    url: string;
    excerpt: string;
    publishedAt: null;
    observedAt: null;
    metrics: [];
  }>;
  rows: Array<{
    id: string;
    snapshotId: string;
    message: string;
    offer: string;
    terms: string[];
    note: string;
    includeInCsv: boolean;
  }>;
  notes: string[];
} {
  const snapshots: ReturnType<typeof applyCsvImport>["snapshots"] = [];
  const rows: ReturnType<typeof applyCsvImport>["rows"] = [];
  const notes: string[] = [];
  const seen = new Set<string>();
  let index = 1;
  for (const row of preview.rows) {
    if (!row.usable || seen.has(row.url)) {
      if (row.note || row.excerpt) notes.push(row.note || row.excerpt);
      continue;
    }
    seen.add(row.url);
    const snapshotId = `csv-${index}`;
    snapshots.push({
      id: snapshotId,
      channel: row.channel,
      url: row.url,
      excerpt: row.excerpt,
      publishedAt: null,
      observedAt: null,
      metrics: [],
    });
    rows.push({
      id: `csv-r${index}`,
      snapshotId,
      message: row.excerpt,
      offer: "",
      terms: [],
      note: row.note,
      includeInCsv: true,
    });
    index += 1;
  }
  return { snapshots, rows, notes };
}
