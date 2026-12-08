import type { AnalysisDocument, Finding, Snapshot } from "@/lib/analysis/document";
import { sourceLabel } from "@/lib/data/sources";

export type AnalysisAssistInput = {
  question: string;
  snapshots: Snapshot[];
  context: AnalysisDocument["context"];
  lang?: "th" | "en";
};

export type AnalysisAssistRow = {
  snapshotId: string;
  offer: string;
  terms: string[];
};

export type AnalysisAssistDraft = {
  rows: AnalysisAssistRow[];
  findings: Finding[];
  gaps: string[];
};

const PRICE_RE = /(\d[\d,]*(?:\.\d+)?\s*(?:บาท|baht|thb|฿|%))/gi;
const OFFER_PHRASE_RE =
  /(ซื้อ\s*\d+\s*แถม\s*\d+|buy\s*\d+\s*get\s*\d+|ลด\s*\d+%?|ส่วนลด\s*[^,.;\n]{1,30}|ส่งฟรี|free\s+\w+|ทดลองฟรี|free trial)/gi;
const TERM_PATTERNS: Array<{ pattern: RegExp; th: string; en: string }> = [
  {
    pattern: /(จันทร์-ศุกร์|mon(?:day)?\s*[-–]\s*fri(?:day)?|weekday)/i,
    th: "วันธรรมดา",
    en: "Weekday",
  },
  {
    pattern:
      /(ก่อน\s*\d{1,2}[:.]\d{2}|before\s+\d{1,2}:\d{2}|\d{1,2}[:.]\d{2}\s*-\s*\d{1,2}[:.]\d{2})/i,
    th: "จำกัดช่วงเวลา",
    en: "Time window",
  },
  {
    pattern: /(\d+\s*(?:คน|ท่าน)ขึ้นไป|groups?\s+of\s+\d+|สมาชิก|member|ลูกค้าใหม่)/i,
    th: "เงื่อนไขกลุ่ม/สมาชิก",
    en: "Group or member condition",
  },
  {
    pattern: /(ไม่รวมวันหยุด|ไม่สามารถใช้ร่วม|no combining|separate menu)/i,
    th: "มีเงื่อนไขยกเว้น",
    en: "Exclusions apply",
  },
];

function extractOfferAndTerms(
  excerpt: string,
  lang: "th" | "en",
): { offer: string; terms: string[] } {
  const prices = [...excerpt.matchAll(PRICE_RE)].map((m) => m[1].trim());
  const promos = [...excerpt.matchAll(OFFER_PHRASE_RE)].map((m) => m[1].trim());
  const offerParts = [...new Set([...prices, ...promos])].slice(0, 3);
  const terms: string[] = [];
  for (const entry of TERM_PATTERNS) {
    const match = excerpt.match(entry.pattern);
    if (match) terms.push(match[0].trim() || (lang === "th" ? entry.th : entry.en));
  }
  return {
    offer: offerParts.join(" · "),
    terms: [...new Set(terms)].slice(0, 5),
  };
}

/** Validate and strip any finding or row citing an unknown snapshot ID. */
export function sanitizeAnalysisAssist(
  raw: unknown,
  validSnapshotIds: Set<string>,
): AnalysisAssistDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const rawFindings = Array.isArray(record.findings) ? record.findings : [];
  const findings: Finding[] = [];
  for (const entry of rawFindings) {
    if (!entry || typeof entry !== "object") continue;
    const f = entry as Record<string, unknown>;
    const text = typeof f.text === "string" ? f.text.trim() : "";
    if (!text) continue;
    const rawIds = Array.isArray(f.snapshotIds) ? f.snapshotIds : [];
    const snapshotIds = [
      ...new Set(
        rawIds.filter((id): id is string => typeof id === "string" && validSnapshotIds.has(id)),
      ),
    ];
    if (!snapshotIds.length) continue;
    findings.push({
      id: `ai-f${findings.length + 1}`,
      text,
      snapshotIds,
    });
    if (findings.length >= 5) break;
  }
  if (!findings.length) return null;

  const rawRows = Array.isArray(record.rows) ? record.rows : [];
  const rows: AnalysisAssistRow[] = [];
  const seenRowIds = new Set<string>();
  for (const entry of rawRows) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    const snapshotId = typeof r.snapshotId === "string" ? r.snapshotId : "";
    if (!validSnapshotIds.has(snapshotId) || seenRowIds.has(snapshotId)) continue;
    seenRowIds.add(snapshotId);
    const offer = typeof r.offer === "string" ? r.offer.trim().slice(0, 200) : "";
    const terms = Array.isArray(r.terms)
      ? r.terms
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 80))
          .slice(0, 5)
      : [];
    if (offer || terms.length) rows.push({ snapshotId, offer, terms });
  }

  const rawGaps = Array.isArray(record.gaps) ? record.gaps : [];
  const gaps = [
    ...new Set(
      rawGaps
        .filter((g): g is string => typeof g === "string" && g.trim().length > 0)
        .map((g) => g.trim().slice(0, 240)),
    ),
  ].slice(0, 6);

  return { rows, findings, gaps };
}

/** Deterministic offline fallback synthesis grounded solely in the supplied snapshots. */
export function fallbackAnalysisDraft(input: AnalysisAssistInput): AnalysisAssistDraft {
  const lang = input.lang === "en" ? "en" : "th";
  const snapshots = input.snapshots.slice(0, 20);
  if (!snapshots.length) {
    return {
      rows: [],
      findings: [],
      gaps: [
        lang === "th"
          ? "ยังไม่มีหลักฐานที่เลือก — เลือกหลักฐานอย่างน้อย 1 รายการก่อนสังเคราะห์"
          : "No evidence selected yet — select at least one item before synthesizing.",
      ],
    };
  }

  const rows: AnalysisAssistRow[] = snapshots.map((snapshot) => {
    const parsed = extractOfferAndTerms(snapshot.excerpt || "", lang);
    return {
      snapshotId: snapshot.id,
      offer: parsed.offer,
      terms: parsed.terms,
    };
  });

  const findings: Finding[] = [];
  const withOffer = rows.filter((row) => row.offer);
  if (withOffer.length) {
    const summaryParts = withOffer.slice(0, 3).map((row) => {
      const snap = snapshots.find((s) => s.id === row.snapshotId);
      const label = snap ? sourceLabel(snap.channel) : row.snapshotId;
      return `${label}: ${row.offer}`;
    });
    findings.push({
      id: "ai-f1",
      text:
        lang === "th"
          ? `พบข้อเสนอ/ราคาที่ระบุชัดในหลักฐาน ${withOffer.length} รายการ (${summaryParts.join("; ")})`
          : `${withOffer.length} selected passages state explicit prices or promotions (${summaryParts.join("; ")})`,
      snapshotIds: withOffer.map((r) => r.snapshotId),
    });
  }

  const withTerms = rows.filter((row) => row.terms.length > 0);
  if (withTerms.length) {
    findings.push({
      id: `ai-f${findings.length + 1}`,
      text:
        lang === "th"
          ? `มีหลักฐาน ${withTerms.length} รายการที่ระบุเงื่อนไขจำกัดช่วงเวลา กลุ่มลูกค้า หรือข้อยกเว้น — ควรเทียบเงื่อนไขก่อนตั้งราคาตาม`
          : `${withTerms.length} passages carry explicit time windows, group rules, or exclusions that affect headline comparisons`,
      snapshotIds: withTerms.map((r) => r.snapshotId),
    });
  }

  if (!findings.length) {
    const channels = [...new Set(snapshots.map((s) => sourceLabel(s.channel)))].join(", ");
    const firstExcerpt = snapshots[0]?.excerpt?.replace(/\s+/g, " ").trim().slice(0, 120) || "";
    findings.push({
      id: "ai-f1",
      text:
        lang === "th"
          ? `จากหลักฐาน ${snapshots.length} รายการ (${channels}) ประเด็นที่พบคือ “${firstExcerpt}” — ยังไม่พบตัวเลขราคา/เงื่อนไขที่เทียบตรงกันได้`
          : `Across ${snapshots.length} selected passages (${channels}), evidence mentions "${firstExcerpt}" without explicit comparable prices`,
      snapshotIds: snapshots.slice(0, 3).map((s) => s.id),
    });
  }

  const gaps: string[] = [];
  if (snapshots.length < 3) {
    gaps.push(
      lang === "th"
        ? `มีหลักฐานเพียง ${snapshots.length} รายการ — อาจยังไม่ครอบคลุมคู่แข่งหลักทั้งหมด`
        : `Only ${snapshots.length} evidence items selected — key competitors may be missing`,
    );
  }
  const missingDates = snapshots.filter((s) => !s.publishedAt && !s.observedAt).length;
  if (missingDates > 0) {
    gaps.push(
      lang === "th"
        ? `มี ${missingDates} รายการที่ไม่ทราบวันที่เผยแพร่/เก็บข้อมูล — ควรตรวจว่าโปรยังใช้อยู่หรือไม่`
        : `${missingDates} passage(s) lack a published or observed date — verify whether offers are still active`,
    );
  }
  const missingMetrics = snapshots.filter((s) => !s.metrics.length).length;
  if (missingMetrics > 0) {
    gaps.push(
      lang === "th"
        ? `มี ${missingMetrics} รายการที่ไม่มีตัวเลขยอดเข้าถึงหรือการตอบรับจริง — ยังสรุปผลตอบรับของลูกค้าไม่ได้`
        : `${missingMetrics} passage(s) have no engagement metrics — customer response and margin impact remain unknown`,
    );
  }

  return {
    rows: rows.filter((r) => r.offer || r.terms.length > 0),
    findings,
    gaps,
  };
}
