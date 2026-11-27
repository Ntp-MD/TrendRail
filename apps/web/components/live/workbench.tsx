"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  createAnalysisAction,
  draftAnalysisFromEvidence,
  handoffFindingToIdeas,
  importAnalysis,
  saveAnalysis,
  saveKeywordForSearch,
} from "@/app/live/(shell)/analysis/actions";
import { Spinner } from "@/components/submit-button";
import { runBrowserAnalysisAssist } from "@/lib/ai/adapters/browser";
import { readBrainConfig } from "@/lib/ai/browser-storage";
import {
  type BrainMode,
  type BrainProvenance,
  type CompetitorRecord,
  formatProvenanceLabel,
  PROMPT_VERSION,
} from "@/lib/ai/contracts";
import {
  buildCopyPasteBrief,
  type CopyPasteParseResult,
  parseCopyPasteResult,
} from "@/lib/ai/prompts";
import { applyCsvImport, type CsvPreview, previewCsvImport } from "@/lib/analysis/csv-import";
import {
  type AnalysisDocument,
  type BusinessAction,
  buildActionCard,
  type Finding,
  type Keyword,
  parseImport,
  suggestFromSelection,
} from "@/lib/analysis/document";
import { findingDraft, findingIdeasHref } from "@/lib/analysis/finding-draft";
import { sourceLabel } from "@/lib/data/sources";
import { ProcessDialog, type ProcessPhase } from "./process-dialog";

type Candidate = {
  id: string;
  channel: string;
  url: string;
  title: string;
  excerpt: string;
  publishedAt: string | null;
  observedAt: string | null;
  metric: string;
  score: number;
};

type Row = Candidate & {
  snapshotId: string;
  message: string;
  offer: string;
  terms: string[];
  note: string;
  includeInCsv: boolean;
};

type Summary = { id: string; currentRevision: number; origin: string; updatedAt: string };

const ANALYSIS_STAGES = [
  { id: "analysis-question", th: "คำถาม", en: "Question" },
  { id: "analysis-library", th: "หลักฐาน", en: "Evidence" },
  { id: "analysis-canvas", th: "ข้อค้นพบ", en: "Findings" },
  { id: "analysis-output", th: "ผลลัพธ์", en: "Output" },
] as const;

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function formatIsoShort(iso: string, lang: "th" | "en"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso.slice(0, 10);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return m[0];
  return `${day} ${(lang === "en" ? MONTHS_EN : MONTHS_TH)[month - 1]} ${year}`;
}

function formatEvidenceDate(
  publishedAt: string | null | undefined,
  observedAt: string | null | undefined,
  lang: "th" | "en",
): string {
  if (publishedAt?.trim()) {
    const formatted = formatIsoShort(publishedAt, lang);
    return lang === "en" ? `Published ${formatted}` : `เผยแพร่ ${formatted}`;
  }
  if (observedAt?.trim()) {
    const formatted = formatIsoShort(observedAt, lang);
    return lang === "en" ? `Observed ${formatted}` : `เก็บเมื่อ ${formatted}`;
  }
  return lang === "en" ? "Date unknown" : "ไม่ทราบวันที่";
}

const CONTEXT_LABELS: Record<string, { th: string; en: string }> = {
  businessName: { th: "ชื่อธุรกิจ", en: "Business" },
  products: { th: "สินค้า/บริการ", en: "Products" },
  audience: { th: "กลุ่มเป้าหมาย", en: "Audience" },
  goals: { th: "เป้าหมาย", en: "Goals" },
  competitors: { th: "คู่แข่ง", en: "Competitors" },
  tone: { th: "โทนเสียง", en: "Tone" },
  topic: { th: "หัวข้อ", en: "Topic" },
  market: { th: "ตลาด", en: "Market" },
};

const QUICK_CHANNELS = [
  "facebook",
  "tiktok",
  "fbads",
  "ttads",
  "website",
  "gnews",
  "youtube",
  "manual",
] as const;

function analysisSection(id: string): HTMLElement | null {
  return document.getElementById(id);
}

type Props = {
  lang: "th" | "en";
  candidates: Candidate[];
  analyses: Summary[];
  initialId: string;
  initialRevision: number;
  initialDocument: AnalysisDocument | null;
  initialQuestion?: string;
  confirmedContext: AnalysisDocument["context"];
  competitors?: CompetitorRecord[];
  writable: boolean;
  fixturePreview: boolean;
};

function fromDocument(doc: AnalysisDocument): {
  rows: Row[];
  question: string;
  findings: Finding[];
  keywords: Keyword[];
  gaps: string;
  actions: BusinessAction[];
  context: AnalysisDocument["context"];
  provenance?: BrainProvenance;
} {
  const byId = new Map(doc.snapshots.map((snapshot) => [snapshot.id, snapshot]));
  const rows: Row[] = doc.rows.map((row) => {
    const snapshot = byId.get(row.snapshotId);
    return {
      id: row.id,
      snapshotId: row.snapshotId,
      channel: snapshot?.channel ?? "",
      url: snapshot?.url ?? "",
      title: "",
      excerpt: snapshot?.excerpt ?? "",
      publishedAt: snapshot?.publishedAt ?? null,
      observedAt: snapshot?.observedAt ?? null,
      metric: snapshot?.metrics[0]?.unit ?? "none",
      score: snapshot?.metrics[0]?.value ?? 0,
      message: row.message,
      offer: row.offer,
      terms: row.terms,
      note: row.note,
      includeInCsv: row.includeInCsv,
    };
  });
  return {
    rows,
    question: doc.question,
    findings: doc.findings,
    keywords: doc.keywords,
    gaps: doc.gaps.join("\n"),
    actions: doc.actions ?? [],
    context: doc.context,
    provenance: doc.provenance,
  };
}

export function Workbench({
  lang,
  candidates,
  analyses,
  initialId,
  initialRevision,
  initialDocument,
  initialQuestion = "",
  confirmedContext,
  competitors = [],
  writable,
  fixturePreview,
}: Props) {
  const t = (th: string, en: string) => (lang === "en" ? en : th);
  const editable = writable && !fixturePreview;
  const initial = initialDocument ? fromDocument(initialDocument) : null;
  const [analysisId, setAnalysisId] = useState(initialId);
  const [revision, setRevision] = useState(initialRevision);
  const [question, setQuestion] = useState(initial?.question ?? initialQuestion);
  const [rows, setRows] = useState<Row[]>(initial?.rows ?? []);
  const [findings, setFindings] = useState<Finding[]>(initial?.findings ?? []);
  const [keywords, setKeywords] = useState<Keyword[]>(initial?.keywords ?? []);
  const [gaps, setGaps] = useState(initial?.gaps ?? "");
  const [actions, setActions] = useState<BusinessAction[]>(initial?.actions ?? []);
  const [context, setContext] = useState<AnalysisDocument["context"]>(
    initial?.context ?? confirmedContext,
  );
  const [provenance, setProvenance] = useState<BrainProvenance | undefined>(initial?.provenance);
  const [brainMode, setBrainMode] = useState<BrainMode>("owner");
  const [briefText, setBriefText] = useState("");
  const [pasteJson, setPasteJson] = useState("");
  const [pastePreview, setPastePreview] = useState<CopyPasteParseResult | null>(null);
  const [openQuestion, setOpenQuestion] = useState("");
  const [candidateQuery, setCandidateQuery] = useState("");
  const [candidateSource, setCandidateSource] = useState("all");
  const [candidateLimit, setCandidateLimit] = useState(12);
  const [quickChannel, setQuickChannel] = useState<string>("facebook");
  const [quickUrl, setQuickUrl] = useState("");
  const [quickExcerpt, setQuickExcerpt] = useState("");
  const [quickOffer, setQuickOffer] = useState("");
  const [quickPublished, setQuickPublished] = useState("");
  const [activeTab, setActiveTab] = useState<"findings" | "compare">("findings");
  const [activeStage, setActiveStage] = useState<string>(ANALYSIS_STAGES[0].id);
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "success" | "error">("info");
  const [sent, setSent] = useState<{ finding: string; href: string } | null>(null);
  const [savedDocument, setSavedDocument] = useState(initialDocument);
  const [preview, setPreview] = useState<AnalysisDocument | null>(null);
  const [importRequestId, setImportRequestId] = useState("");
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const [busyAction, setBusyAction] = useState<
    "save" | "csv" | "handoff" | "keyword" | "import" | "assist" | null
  >(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importPhase, setImportPhase] = useState<ProcessPhase>("working");
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const isBusy = pending || busyAction !== null;

  function showMessage(text: string, tone: "info" | "success" | "error" = "info") {
    setMessageTone(tone);
    setMessage(text);
  }

  useEffect(() => {
    setBrainMode(readBrainConfig().mode);
  }, []);

  useEffect(() => {
    if (!importDialogOpen || importPhase !== "done") return;
    const timer = window.setTimeout(() => setImportDialogOpen(false), 900);
    return () => window.clearTimeout(timer);
  }, [importDialogOpen, importPhase]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sections = ANALYSIS_STAGES.map((stage) => analysisSection(stage.id)).filter(
      (section): section is HTMLElement => section !== null,
    );
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveStage(visible.target.id);
      },
      { rootMargin: "-15% 0px -55% 0px", threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const document = useMemo<AnalysisDocument>(
    () => ({
      question,
      context,
      snapshots: rows.map((row) => ({
        id: row.snapshotId,
        channel: row.channel,
        url: row.url,
        excerpt: row.excerpt,
        publishedAt: row.publishedAt,
        observedAt: row.observedAt,
        metrics:
          row.metric && row.metric !== "none"
            ? [{ name: row.metric, value: row.score, unit: row.metric }]
            : [],
      })),
      rows: rows.map((row, index) => ({
        id: row.id || `r${index + 1}`,
        snapshotId: row.snapshotId,
        message: row.message,
        offer: row.offer,
        terms: row.terms,
        note: row.note,
        includeInCsv: row.includeInCsv,
      })),
      findings,
      keywords,
      gaps: gaps
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      actions,
      ...(provenance ? { provenance } : {}),
    }),
    [question, rows, findings, keywords, gaps, actions, context, provenance],
  );

  const candidateSources = [...new Set(candidates.map((candidate) => candidate.channel))].sort(
    (a, b) => sourceLabel(a).localeCompare(sourceLabel(b)),
  );
  const visibleCandidates = candidates.filter((candidate) => {
    const query = candidateQuery.trim().toLocaleLowerCase();
    const matchesSource = candidateSource === "all" || candidate.channel === candidateSource;
    const matchesQuery =
      !query ||
      [candidate.title, sourceLabel(candidate.channel), candidate.channel]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    return matchesSource && matchesQuery;
  });
  const shownCandidates = visibleCandidates.slice(0, candidateLimit);
  const unsaved = JSON.stringify(document) !== JSON.stringify(savedDocument);
  const saveState = !analysisId
    ? t("ยังไม่บันทึก", "Not saved yet")
    : unsaved
      ? t("มีการเปลี่ยนแปลงที่ยังไม่บันทึก", "Unsaved changes")
      : t(`บันทึกเวอร์ชัน ${revision} แล้ว`, `Saved revision ${revision}`);

  function evidenceLabel(row: Row) {
    const value = row.message || row.excerpt || row.url;
    return value ? value.replace(/\s+/g, " ").trim() : t("หลักฐาน", "Evidence");
  }

  function removeSnapshot(snapshotId: string) {
    setRows(rows.filter((row) => row.snapshotId !== snapshotId));
    setFindings(
      findings
        .map((finding) => ({
          ...finding,
          snapshotIds: finding.snapshotIds.filter((id) => id !== snapshotId),
        }))
        .filter((finding) => finding.snapshotIds.length > 0),
    );
    if (highlightedRowId === snapshotId) setHighlightedRowId(null);
  }

  function toggle(candidate: Candidate) {
    const exists = rows.some((row) => row.snapshotId === candidate.id);
    if (exists) {
      removeSnapshot(candidate.id);
      return;
    }
    setRows([
      ...rows,
      {
        ...candidate,
        snapshotId: candidate.id,
        message: candidate.title,
        offer: "",
        terms: [],
        note: "",
        includeInCsv: true,
      },
    ]);
  }

  function patchRow(index: number, patch: Partial<Row>) {
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function openCompare(snapshotId?: string) {
    if (snapshotId) setHighlightedRowId(snapshotId);
    setActiveTab("compare");
    window.requestAnimationFrame(() => {
      const target = snapshotId
        ? window.document.querySelector(`[data-snapshot-id="${CSS.escape(snapshotId)}"]`)
        : window.document.getElementById("analysis-canvas");
      target?.scrollIntoView({ block: "start", behavior: "auto" });
    });
  }

  function onSave() {
    setMessage("");
    if (!editable) return;
    setBusyAction("save");
    startTransition(async () => {
      try {
        let id = analysisId;
        if (!id) {
          id = await createAnalysisAction();
          setAnalysisId(id);
        }
        const result = await saveAnalysis(id, revision, document);
        if (!result.ok) {
          showMessage(
            result.reason === "conflict"
              ? t(
                  "มีการบันทึกเวอร์ชันใหม่ก่อนหน้า กรุณาโหลดใหม่",
                  "A newer revision was saved. Reload before saving.",
                )
              : t("บันทึกไม่สำเร็จ", "Save failed."),
            "error",
          );
          return;
        }
        setRevision(result.revision);
        setSavedDocument(document);
        setSent(null);
        showMessage(
          t(`บันทึกเวอร์ชัน ${result.revision} แล้ว`, `Saved revision ${result.revision}`),
          "success",
        );
      } catch (error) {
        showMessage(error instanceof Error ? error.message : String(error), "error");
      } finally {
        setBusyAction(null);
      }
    });
  }

  function onSuggest() {
    const result = suggestFromSelection(document);
    const fresh = result.keywords.filter(
      (candidate) => !keywords.some((keyword) => keyword.text === candidate.text),
    );
    if (fresh.length) setKeywords([...keywords, ...fresh]);
    showMessage(
      t(
        `ตัวอย่าง ${result.sampleSize} ข้อความ · ไม่ทราบเมตริก ${result.unknownMetrics} รายการ · คำแนะนำ ${fresh.length} คำ`,
        `Sample ${result.sampleSize} passages · ${result.unknownMetrics} with unknown metrics · ${fresh.length} suggestions`,
      ),
      "info",
    );
  }

  async function onSpreadsheetPreview(file: File | undefined) {
    if (!file) return;
    const result = previewCsvImport(await file.text());
    setCsvPreview(result);
    if (!result.ok) showMessage(result.errors.join("; "), "error");
  }

  function onSpreadsheetConfirm() {
    if (!csvPreview?.ok) return;
    const applied = applyCsvImport(csvPreview);
    const added = applied.snapshots.map((snapshot, index) => ({
      id: snapshot.id,
      snapshotId: snapshot.id,
      channel: snapshot.channel,
      url: snapshot.url,
      title: "",
      excerpt: snapshot.excerpt,
      publishedAt: null,
      observedAt: null,
      metric: "none",
      score: 0,
      message: snapshot.excerpt,
      offer: "",
      terms: [],
      note: applied.rows[index]?.note ?? "",
      includeInCsv: true,
    }));
    setRows([...rows, ...added]);
    if (applied.notes.length) {
      setGaps([gaps, ...applied.notes].filter(Boolean).join("\n"));
    }
    setCsvPreview(null);
    showMessage(
      t(
        `เพิ่ม ${added.length} แถวที่มีแหล่งที่มา · ${applied.notes.length} รายการเก็บเป็นหมายเหตุ`,
        `Added ${added.length} sourced rows · ${applied.notes.length} kept as notes`,
      ),
      "success",
    );
  }

  function onBuildAction() {
    const result = buildActionCard(document);
    if (result.ok) {
      setActions([...actions.filter((action) => action.id !== result.action.id), result.action]);
      setOpenQuestion("");
    } else {
      setOpenQuestion(result.question);
    }
  }

  function onQuickAdd() {
    if (!editable) return;
    const excerpt = quickExcerpt.trim();
    if (!excerpt) {
      showMessage(t("กรุณากรอกข้อความหรือสรุปจากหลักฐาน", "Enter a quote or summary first."), "error");
      return;
    }
    const url = quickUrl.trim();
    if (url && !/^https?:\/\//i.test(url)) {
      showMessage(t("ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://", "Link must start with http:// or https://"), "error");
      return;
    }
    const id = `manual-${rows.length + 1}-${Date.now().toString(36)}`;
    const newRow: Row = {
      id: `r-${id}`,
      snapshotId: id,
      channel: quickChannel || "manual",
      url,
      title: excerpt.slice(0, 80),
      excerpt: excerpt.slice(0, 500),
      publishedAt: quickPublished ? `${quickPublished}T00:00:00Z` : null,
      observedAt: new Date().toISOString(),
      metric: "none",
      score: 0,
      message: excerpt.slice(0, 500),
      offer: quickOffer.trim(),
      terms: [],
      note: "",
      includeInCsv: true,
    };
    setRows([...rows, newRow]);
    setQuickUrl("");
    setQuickExcerpt("");
    setQuickOffer("");
    setQuickPublished("");
    showMessage(
      t("เพิ่มหลักฐานด้วยตนเองแล้ว — ดูในรายการหลักฐานที่เลือก", "Added note/URL to selected evidence."),
      "success",
    );
  }

  function mergeAssistResult(
    assistRows: Array<{ snapshotId: string; offer: string; terms: string[] }>,
    assistFindings: Array<{ id: string; text: string; snapshotIds: string[] }>,
    assistGaps: string[],
    nextProvenance?: BrainProvenance,
  ) {
    const bySnapshot = new Map(assistRows.map((r) => [r.snapshotId, r]));
    setRows((prev) =>
      prev.map((row) => {
        const patch = bySnapshot.get(row.snapshotId);
        if (!patch) return row;
        return {
          ...row,
          offer: row.offer.trim() ? row.offer : patch.offer,
          terms: row.terms.length ? row.terms : patch.terms,
        };
      }),
    );
    setFindings((prev) => {
      const existingIds = new Set(prev.map((f) => f.id));
      let nextIndex = prev.length + 1;
      const appended = assistFindings.map((f) => {
        let id = `f${nextIndex++}`;
        while (existingIds.has(id)) id = `f${nextIndex++}`;
        existingIds.add(id);
        return { ...f, id };
      });
      return [...prev, ...appended];
    });
    if (assistGaps.length) {
      const current = new Set(
        gaps
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      );
      const additions = assistGaps.filter((g) => !current.has(g));
      if (additions.length) {
        setGaps([gaps, ...additions].filter(Boolean).join("\n"));
      }
    }
    if (nextProvenance) setProvenance(nextProvenance);
  }

  function onDraftFromEvidence() {
    if (!editable || isBusy) return;
    if (!question.trim()) {
      showMessage(t("พิมพ์คำถามที่ต้องการวิเคราะห์ก่อน", "Enter your analysis question first."), "error");
      return;
    }
    if (!document.snapshots.length) {
      showMessage(t("เลือกหลักฐานอย่างน้อย 1 รายการก่อน", "Select at least one evidence item first."), "error");
      return;
    }
    const cfg = readBrainConfig();
    setBrainMode(cfg.mode);

    if (cfg.mode === "client_mcp") {
      showMessage(
        t(
          "โหมด Client MCP เปิดอยู่ — ใช้สะพานคัดลอก/วาง JSON ในแผงผลลัพธ์ (ไม่ใช้โควตา Owner)",
          "Client MCP mode active — use the Copy/Paste JSON Bridge in Output & context (uses 0 Owner quota).",
        ),
        "info",
      );
      return;
    }

    setMessage("");
    setBusyAction("assist");
    startTransition(async () => {
      try {
        if (cfg.mode === "client_api") {
          const browserRes = await runBrowserAnalysisAssist(
            { provider: cfg.provider, apiKey: cfg.apiKey, model: cfg.model },
            { question, snapshots: document.snapshots, context, lang },
          );
          if (!browserRes.ok) {
            showMessage(
              t(
                `ข้อผิดพลาด Client API [${browserRes.code}]: ${browserRes.message} — ตรวจสอบใน Settings → สมอง AI (ไม่สลับไปใช้โควตา Owner)`,
                `Client API error [${browserRes.code}]: ${browserRes.message} — check Settings → AI Brain (never falls back to Owner quota).`,
              ),
              "error",
            );
            return;
          }
          mergeAssistResult(
            browserRes.draft.rows,
            browserRes.draft.findings,
            browserRes.draft.gaps,
            browserRes.provenance,
          );
          showMessage(
            t(
              `ร่างข้อค้นพบผ่าน ${cfg.provider === "openrouter" ? "OpenRouter" : "Gemini"} ในเบราว์เซอร์แล้ว (ไม่ใช้โควตา Owner) — ตรวจแก้และกดบันทึกเวอร์ชัน`,
              `Drafted findings via browser ${cfg.provider === "openrouter" ? "OpenRouter" : "Gemini"} (0 Owner quota used) — review and save revision.`,
            ),
            "success",
          );
          return;
        }

        const res = await draftAnalysisFromEvidence({
          question,
          snapshots: document.snapshots,
          context,
          lang,
        });
        if (!res.ok) {
          showMessage(
            t(
              `โควตา AI รายเดือนหมดแล้ว (${res.limit} ครั้ง/เดือน) — ลองใหม่เดือนหน้าหรือเปลี่ยนเป็น Client API ใน Settings → สมอง AI`,
              `Monthly AI trial quota reached (${res.limit}/month) — try again next month or switch to Client API in Settings → AI Brain.`,
            ),
            "error",
          );
          return;
        }
        mergeAssistResult(res.draft.rows, res.draft.findings, res.draft.gaps, res.provenance);
        showMessage(
          res.source === "llm"
            ? t(
                `ร่างข้อค้นพบจากหลักฐานแล้ว (เหลือโควตารายเดือน ${res.remainingQuota}/${res.limit}) — ตรวจแก้และกดบันทึกเวอร์ชัน`,
                `Drafted findings from evidence (${res.remainingQuota}/${res.limit} monthly quota left) — review and save revision.`,
              )
            : t(
                "AI ไม่พร้อม — ร่างข้อค้นพบจากหลักฐานแบบอัตโนมัติ (คืนโควตาแล้ว) — ตรวจแก้และกดบันทึกเวอร์ชัน",
                "AI unavailable — drafted grounded findings locally (quota refunded) — review and save revision.",
              ),
          res.source === "llm" ? "success" : "info",
        );
      } catch (error) {
        showMessage(error instanceof Error ? error.message : String(error), "error");
      } finally {
        setBusyAction(null);
      }
    });
  }

  async function onCopyBrief() {
    const contextObj: Record<string, string> = {};
    for (const [k, v] of Object.entries(context ?? {})) {
      if (typeof v === "string" && v.trim()) contextObj[k] = v;
    }
    const brief = buildCopyPasteBrief({
      question: question || initialQuestion || "",
      context: contextObj,
      competitors,
      snapshots: rows.map((r) => ({
        id: r.snapshotId,
        channel: r.channel,
        url: r.url,
        title: r.title || r.message || r.excerpt,
        message: r.message || r.excerpt,
        offer: r.offer,
        publishedAt: r.publishedAt,
        observedAt: r.observedAt,
      })),
    });
    setBriefText(brief);
    try {
      await navigator.clipboard?.writeText?.(brief);
      showMessage(
        t("คัดลอกบรีฟสำหรับ AI ภายนอกแล้ว", "Copied external AI brief to clipboard."),
        "success",
      );
    } catch {
      showMessage(
        t("สร้างบรีฟด้านล่างแล้ว — คัดลอกข้อความจากกล่องได้ทันที", "Brief generated below — copy directly from the box."),
        "info",
      );
    }
  }

  function onPreviewCopyPaste() {
    const allowedIds = rows.map((r) => r.snapshotId);
    const result = parseCopyPasteResult(pasteJson, allowedIds, lang);
    setPastePreview(result);
    if (!result.ok) {
      showMessage(result.error, "error");
    } else {
      showMessage(
        t(
          `ตรวจสอบผ่านแล้ว: ${result.findings.length} ข้อค้นพบ · ${result.coverageGaps.length} ช่องว่างข้อมูล`,
          `Validated JSON: ${result.findings.length} findings · ${result.coverageGaps.length} coverage gaps`,
        ),
        "info",
      );
    }
  }

  function onApplyCopyPaste() {
    if (!editable || !pastePreview?.ok) return;
    const bridgeProvenance: BrainProvenance = {
      mode: "client_mcp",
      provider: "external_mcp",
      model: "copy-paste-json-v1",
      promptVersion: PROMPT_VERSION,
      generatedAt: new Date().toISOString(),
    };
    if (pastePreview.importedDocument) {
      const loaded = fromDocument(pastePreview.importedDocument);
      setQuestion(loaded.question);
      setRows(loaded.rows);
      setFindings(loaded.findings);
      setKeywords(loaded.keywords);
      setGaps(loaded.gaps);
      setActions(loaded.actions);
      setContext(loaded.context);
      setProvenance(loaded.provenance ?? bridgeProvenance);
    } else {
      mergeAssistResult(
        pastePreview.rows,
        pastePreview.findings,
        pastePreview.coverageGaps,
        bridgeProvenance,
      );
    }
    setActiveTab("findings");
    setPasteJson("");
    setPastePreview(null);
    showMessage(
      t("นำเข้าผลลัพธ์จากสะพาน JSON แล้ว — ตรวจแก้และกดบันทึกเวอร์ชัน", "Applied validated JSON bridge output — review and save revision."),
      "success",
    );
  }

  function onHandoffFinding(findingId: string) {
    if (!analysisId) return;
    setMessage("");
    if (!editable) return;
    setBusyAction("handoff");
    startTransition(async () => {
      try {
        const result = await handoffFindingToIdeas(analysisId, revision, findingId);
        setSent({ finding: findingId, href: result.href });
        showMessage(t("บันทึกข้อค้นพบเป็นไอเดียแล้ว", "Finding saved to Ideas"), "success");
      } catch (error) {
        showMessage(error instanceof Error ? error.message : String(error), "error");
      } finally {
        setBusyAction(null);
      }
    });
  }

  function onSaveKeyword(keywordId: string) {
    if (!analysisId) return;
    setMessage("");
    if (!editable) return;
    setBusyAction("keyword");
    startTransition(async () => {
      try {
        const result = await saveKeywordForSearch(analysisId, revision, keywordId);
        showMessage(
          t(`บันทึกคำหลัก ${result.keyword} แล้ว`, `Saved keyword ${result.keyword}`),
          "success",
        );
      } catch (error) {
        showMessage(error instanceof Error ? error.message : String(error), "error");
      } finally {
        setBusyAction(null);
      }
    });
  }

  async function onPreviewFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseImport(await file.text());
    if (!parsed.ok) {
      setPreview(null);
      showMessage(parsed.errors.join("; "), "error");
      return;
    }
    setPreview(parsed.document);
    setImportRequestId(crypto.randomUUID());
    showMessage(
      t(
        `ตรวจแล้ว ${parsed.counts.rows} แถว ${parsed.counts.findings} ข้อค้นพบ`,
        `Preview: ${parsed.counts.rows} rows, ${parsed.counts.findings} findings`,
      ),
      "info",
    );
  }

  function onConfirmImport() {
    const file = fileRef.current?.files?.[0];
    if (!file || !preview) return;
    if (!editable) return;
    setBusyAction("import");
    setImportError(null);
    setImportPhase("working");
    setImportDialogOpen(true);
    startTransition(async () => {
      try {
        const result = await importAnalysis(file, importRequestId);
        const loaded = fromDocument(preview as AnalysisDocument);
        setAnalysisId(result.analysisId);
        setRevision(result.revision);
        setSavedDocument(preview);
        setSent(null);
        setQuestion(loaded.question);
        setRows(loaded.rows);
        setFindings(loaded.findings);
        setKeywords(loaded.keywords);
        setGaps(loaded.gaps);
        setActions(loaded.actions);
        setContext(loaded.context);
        setProvenance(loaded.provenance);
        setOpenQuestion("");
        setPreview(null);
        setImportPhase("done");
        showMessage(t("นำเข้าสำเร็จ", "Imported successfully"), "success");
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        setImportError(detail);
        setImportPhase("error");
        showMessage(detail, "error");
      } finally {
        setBusyAction(null);
      }
    });
  }

  async function onCsv() {
    if (fixturePreview) return;
    setBusyAction("csv");
    try {
      const response = await fetch("/api/analysis/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(document),
      });
      if (!response.ok) {
        showMessage(t("ไม่มีสิทธิ์ส่งออก", "Export is not permitted"), "error");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = window.document.createElement("a");
      link.href = url;
      link.download = "trendrail-analysis-table.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusyAction(null);
    }
  }

  const provenanceBadge = formatProvenanceLabel(provenance, lang);
  const modeBadge =
    brainMode === "client_api"
      ? t("โหมด: Client API", "Mode: Client API")
      : brainMode === "client_mcp"
        ? t("โหมด: Client MCP", "Mode: Client MCP")
        : t("โหมด: Owner", "Mode: Owner");

  return (
    <div className="analysis-workspace">
      <div className="analysis-toolbar">
        <div className="analysis-commandbar">
          <div className="cluster cluster-sm">
            <span className="analysis-workspace-label">
              {t("พื้นที่ทำงานวิเคราะห์", "Analysis workspace")}
            </span>
            <span className="analysis-save-state" role="status">
              {saveState}
            </span>
            <span className="pill pill-gray">{modeBadge}</span>
            {provenanceBadge ? <span className="pill pill-blue">{provenanceBadge}</span> : null}
          </div>
          <div className="analysis-command-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={onSave}
              disabled={!editable || isBusy}
            >
              {busyAction === "save" ? (
                <>
                  <Spinner />
                  {t("กำลังบันทึก…", "Saving…")}
                </>
              ) : (
                t("บันทึกเวอร์ชัน", "Save revision")
              )}
            </button>
            {fixturePreview ? (
              <button type="button" className="btn btn-ghost" disabled>
                {t("ดาวน์โหลด", "Download")}
              </button>
            ) : (
              <a
                className="btn btn-ghost"
                href={
                  analysisId
                    ? `/api/analysis/download?id=${encodeURIComponent(analysisId)}`
                    : undefined
                }
                aria-disabled={!analysisId}
              >
                {t("ดาวน์โหลด", "Download")}
              </a>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onCsv}
              disabled={fixturePreview || isBusy}
            >
              {busyAction === "csv" ? (
                <>
                  <Spinner />
                  {t("กำลังส่งออก…", "Exporting…")}
                </>
              ) : (
                t("ส่งออกตาราง CSV", "Export table CSV")
              )}
            </button>
          </div>
        </div>

        <nav className="analysis-stagebar" aria-label={t("ขั้นตอนการวิเคราะห์", "Analysis stages")}>
          {ANALYSIS_STAGES.map((stage, index) => (
            <a
              key={stage.id}
              href={`#${stage.id}`}
              aria-current={activeStage === stage.id ? "location" : undefined}
              onClick={() => {
                setActiveStage(stage.id);
                if (stage.id === "analysis-canvas") setActiveTab("findings");
              }}
            >
              <span>{index + 1}</span>
              {t(stage.th, stage.en)}
            </a>
          ))}
        </nav>
      </div>

      {message ? (
        <p
          className={
            messageTone === "error"
              ? "notice notice-error"
              : messageTone === "success"
                ? "notice notice-ok"
                : "notice"
          }
          role={messageTone === "error" ? "alert" : "status"}
        >
          {message}
        </p>
      ) : null}

      <div className="analysis-layout">
        <aside className="analysis-library" id="analysis-library" aria-labelledby="library-title">
          <div className="analysis-panel-head">
            <h3 id="library-title">{t("คลังหลักฐาน", "Evidence library")}</h3>
            <span>{visibleCandidates.length}</span>
          </div>
          <div className="analysis-library-tools">
            <input
              className="analysis-search"
              type="search"
              value={candidateQuery}
              onChange={(event) => {
                setCandidateQuery(event.target.value);
                setCandidateLimit(12);
              }}
              placeholder={t("ค้นหาหัวข้อหรือแหล่งข่าว…", "Search titles or sources…")}
              aria-label={t("ค้นหาคลังข้อมูล", "Search the item library")}
            />
            <label>
              <span className="visually-hidden">{t("กรองตามแหล่งข่าว", "Filter by source")}</span>
              <select
                value={candidateSource}
                onChange={(event) => {
                  setCandidateSource(event.target.value);
                  setCandidateLimit(12);
                }}
              >
                <option value="all">{t("ทุกแหล่งข่าว", "All sources")}</option>
                {candidateSources.map((source) => (
                  <option key={source} value={source}>
                    {sourceLabel(source)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <details className="compact-disclosure analysis-quick-add">
            <summary>{t("เพิ่มหลักฐานด้วยตนเอง (URL / ข้อความ)", "Add note or URL")}</summary>
            <div className="analysis-quick-fields">
              <label>
                {t("ช่องทาง", "Channel")}
                <select
                  value={quickChannel}
                  onChange={(e) => setQuickChannel(e.target.value)}
                  disabled={!editable}
                >
                  {QUICK_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {sourceLabel(ch)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("ลิงก์ต้นทาง (ไม่บังคับ)", "Source URL (optional)")}
                <input
                  type="url"
                  value={quickUrl}
                  onChange={(e) => setQuickUrl(e.target.value)}
                  disabled={!editable}
                  placeholder="https://…"
                />
              </label>
              <label>
                {t("ข้อความ/โปรที่พบ", "Quoted copy or promo")}
                <textarea
                  rows={2}
                  maxLength={500}
                  value={quickExcerpt}
                  onChange={(e) => setQuickExcerpt(e.target.value)}
                  disabled={!editable}
                  placeholder={t("เช่น ชุดกลางวัน 199 บาท จันทร์-ศุกร์", "e.g. Weekday set 199 baht Mon–Fri")}
                />
              </label>
              <div className="analysis-quick-row">
                <label>
                  {t("ราคา/โปร (ไม่บังคับ)", "Offer (optional)")}
                  <input
                    type="text"
                    value={quickOffer}
                    onChange={(e) => setQuickOffer(e.target.value)}
                    disabled={!editable}
                    placeholder={t("199 บาท", "199 baht")}
                  />
                </label>
                <label>
                  {t("วันที่เผยแพร่", "Published date")}
                  <input
                    type="date"
                    value={quickPublished}
                    onChange={(e) => setQuickPublished(e.target.value)}
                    disabled={!editable}
                  />
                </label>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!editable}
                onClick={onQuickAdd}
              >
                {t("เพิ่มเป็นหลักฐาน", "Add to evidence")}
              </button>
            </div>
          </details>
          <div className="analysis-library-list">
            {shownCandidates.map((candidate) => (
              <label key={candidate.id} className="record analysis-pick">
                <input
                  type="checkbox"
                  checked={rows.some((row) => row.snapshotId === candidate.id)}
                  onChange={() => toggle(candidate)}
                  disabled={!editable}
                />
                <span className="record-main">
                  <span className="analysis-pick-title">{candidate.title}</span>
                  <small className="record-meta">
                    {sourceLabel(candidate.channel)} ·{" "}
                    {formatEvidenceDate(candidate.publishedAt, candidate.observedAt, lang)}
                    {candidate.metric && candidate.metric !== "none"
                      ? ` · ${candidate.score.toLocaleString("en-US")} ${candidate.metric}`
                      : ""}
                  </small>
                </span>
              </label>
            ))}
            {!shownCandidates.length ? (
              <p className="empty">{t("ไม่พบรายการที่ตรงกับการค้นหา", "No matching items")}</p>
            ) : null}
            {visibleCandidates.length > shownCandidates.length ? (
              <button
                type="button"
                className="btn btn-ghost analysis-show-more"
                onClick={() => setCandidateLimit((limit) => limit + 12)}
              >
                {t(
                  `แสดงเพิ่มอีก ${visibleCandidates.length - shownCandidates.length} รายการ`,
                  `Show ${visibleCandidates.length - shownCandidates.length} more`,
                )}
              </button>
            ) : null}
          </div>
          <div className="selected-evidence-tray">
            <div className="selected-evidence-head">
              <h4>{t("หลักฐานที่เลือก", "Selected evidence")}</h4>
              <span>{rows.length}</span>
            </div>
            {rows.length ? (
              <div className="selected-evidence-list">
                {rows.map((row) => (
                  <div className="selected-evidence-item" key={row.snapshotId}>
                    <button
                      type="button"
                      className="selected-evidence-open"
                      onClick={() => openCompare(row.snapshotId)}
                    >
                      <span>{evidenceLabel(row)}</span>
                      <small>
                        {sourceLabel(row.channel)} ·{" "}
                        {formatEvidenceDate(row.publishedAt, row.observedAt, lang)}
                      </small>
                    </button>
                    <button
                      type="button"
                      className="selected-evidence-remove"
                      onClick={() => removeSnapshot(row.snapshotId)}
                      disabled={!editable}
                      aria-label={t(`นำออก ${evidenceLabel(row)}`, `Remove ${evidenceLabel(row)}`)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="m6 6 12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">
                {t("เลือกรายการจากคลังเพื่อเริ่มเปรียบเทียบ", "Choose library records to begin comparing.")}
              </p>
            )}
          </div>
        </aside>

        <section className="analysis-canvas" id="analysis-canvas" aria-labelledby="canvas-title">
          <div className="analysis-panel-head">
            <h3 id="canvas-title">{t("พื้นที่ทำงาน", "Canvas")}</h3>
            <span>
              {rows.length} {t("หลักฐาน", "evidence")}
            </span>
          </div>
          <section className="analysis-question" id="analysis-question" tabIndex={-1}>
            <label htmlFor="analysis-question-input">
              {t("คำถามที่ต้องการวิเคราะห์", "Question to answer")}
            </label>
            <input
              id="analysis-question-input"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              disabled={!editable}
              maxLength={500}
              placeholder={t("เช่น อะไรทำให้โฆษณาเหล่านี้ถูกจำ?", "e.g. What makes these ads memorable?")}
            />
          </section>

          <div className="analysis-tabs-wrap">
            <div
              className="analysis-tabs"
              role="tablist"
              onKeyDown={(event) => {
                let next: typeof activeTab;
                switch (event.key) {
                  case "Home":
                    next = "findings";
                    break;
                  case "End":
                    next = "compare";
                    break;
                  case "ArrowLeft":
                  case "ArrowRight":
                    next = activeTab === "findings" ? "compare" : "findings";
                    break;
                  default:
                    return;
                }
                event.preventDefault();
                setActiveTab(next);
                window.document.getElementById(`${next}-tab`)?.focus();
              }}
              aria-label={t("มุมมองการวิเคราะห์", "Analysis views")}
            >
              <button
                type="button"
                className="analysis-tab"
                role="tab"
                id="findings-tab"
                tabIndex={activeTab === "findings" ? 0 : -1}
                aria-controls="analysis-findings-panel"
                aria-selected={activeTab === "findings"}
                onClick={() => setActiveTab("findings")}
              >
                {t("ข้อค้นพบ", "Findings")}
                <span>{findings.length}</span>
              </button>
              <button
                type="button"
                className="analysis-tab"
                role="tab"
                id="compare-tab"
                tabIndex={activeTab === "compare" ? 0 : -1}
                aria-controls="analysis-compare-panel"
                aria-selected={activeTab === "compare"}
                onClick={() => setActiveTab("compare")}
              >
                {t("เปรียบเทียบหลักฐาน", "Compare evidence")}
                <span>{rows.length}</span>
              </button>
            </div>
          </div>

          {activeTab === "findings" ? (
            <div id="analysis-findings-panel" role="tabpanel" aria-labelledby="findings-tab">
              <div className="analysis-section-head">
                <p>
                  {t(
                    "เขียนข้อค้นพบแล้วผูกกับหลักฐานที่รองรับ",
                    "Write findings and cite the evidence that supports them.",
                  )}
                </p>
                <div className="finding-head-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!editable || isBusy || rows.length === 0 || !question.trim()}
                    onClick={onDraftFromEvidence}
                  >
                    {busyAction === "assist" ? <Spinner /> : null}
                    {t("ร่างข้อค้นพบจากหลักฐาน", "Draft from evidence")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!editable}
                    onClick={() =>
                      setFindings([
                        ...findings,
                        { id: `f${findings.length + 1}`, text: "", snapshotIds: [] },
                      ])
                    }
                  >
                    {t("เพิ่มข้อค้นพบ", "Add finding")}
                  </button>
                </div>
              </div>
              {findings.length ? (
                <div className="finding-list">
                  {findings.map((finding, index) => {
                    const draft = findingDraft(document, finding.id);
                    const saved =
                      draft && savedDocument && draft === findingDraft(savedDocument, finding.id);
                    const citedRows = rows.filter((row) => finding.snapshotIds.includes(row.snapshotId));
                    return (
                      <article
                        className="finding-card"
                        id={`finding-${finding.id}`}
                        tabIndex={-1}
                        key={finding.id}
                      >
                        <div className="finding-card-head">
                          <h4>{t(`ข้อค้นพบ ${index + 1}`, `Finding ${index + 1}`)}</h4>
                          <span className="badge">
                            {saved ? t("บันทึกแล้ว", "Saved") : t("ร่าง", "Draft")}
                          </span>
                        </div>
                        <label>
                          {t("ข้อค้นพบ", "Finding")}
                          <textarea
                            value={finding.text}
                            onChange={(e) =>
                              setFindings(
                                findings.map((item, i) =>
                                  i === index ? { ...item, text: e.target.value } : item,
                                ),
                              )
                            }
                            disabled={!editable}
                          />
                        </label>
                        {citedRows.length ? (
                          <div className="cluster cluster-sm">
                            {citedRows.map((row) => (
                              <button
                                key={row.snapshotId}
                                type="button"
                                className="finding-cite-chip"
                                onClick={() => openCompare(row.snapshotId)}
                              >
                                <strong>{sourceLabel(row.channel)}</strong>
                                <span>{evidenceLabel(row)}</span>
                                <small>{formatEvidenceDate(row.publishedAt, row.observedAt, lang)}</small>
                              </button>
                            ))}
                          </div>
                        ) : null}
                        <details
                          className="compact-disclosure finding-cite-picker"
                          open={finding.snapshotIds.length === 0 || undefined}
                        >
                          <summary>
                            {t(
                              `แก้ไขอ้างอิงหลักฐาน (${finding.snapshotIds.length}/${rows.length})`,
                              `Edit cited evidence (${finding.snapshotIds.length}/${rows.length})`,
                            )}
                          </summary>
                          <fieldset className="finding-evidence">
                            <legend>{t("หลักฐานที่รองรับ", "Supporting evidence")}</legend>
                            {rows.length ? (
                              rows.map((row) => (
                                <label className="evidence-choice" key={row.snapshotId}>
                                  <input
                                    type="checkbox"
                                    checked={finding.snapshotIds.includes(row.snapshotId)}
                                    onChange={(e) =>
                                      setFindings(
                                        findings.map((item, i) =>
                                          i === index
                                            ? {
                                                ...item,
                                                snapshotIds: e.target.checked
                                                  ? [...item.snapshotIds, row.snapshotId]
                                                  : item.snapshotIds.filter(
                                                      (id) => id !== row.snapshotId,
                                                    ),
                                              }
                                            : item,
                                        ),
                                      )
                                    }
                                    disabled={!editable}
                                  />
                                  <span>{evidenceLabel(row)}</span>
                                  <small>
                                    {sourceLabel(row.channel)} ·{" "}
                                    {formatEvidenceDate(row.publishedAt, row.observedAt, lang)}
                                  </small>
                                </label>
                              ))
                            ) : (
                              <p className="empty">
                                {t("เลือกหลักฐานจากคลังก่อน", "Select evidence from the library first.")}
                              </p>
                            )}
                          </fieldset>
                        </details>
                        <div className="finding-actions">
                          {fixturePreview && analysisId && revision > 0 && saved ? (
                            <Link
                              className="btn btn-ghost"
                              href={findingIdeasHref(analysisId, revision, finding.id)}
                            >
                              {t("ดูตัวอย่างในไอเดีย", "Preview in Ideas")}
                            </Link>
                          ) : saved ? (
                            sent?.finding === finding.id ? (
                              <Link className="btn btn-primary" href={sent.href}>
                                {t("เปิดร่างในไอเดีย", "Open draft in Ideas")}
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost"
                                disabled={!editable || isBusy}
                                onClick={() => onHandoffFinding(finding.id)}
                              >
                                {busyAction === "handoff" ? <Spinner /> : null}
                                {t("ส่งไปไอเดียคอนเทนต์", "Send to Ideas")}
                              </button>
                            )
                          ) : editable && draft ? (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={isBusy}
                              onClick={onSave}
                            >
                              {busyAction === "save" ? <Spinner /> : null}
                              {t("บันทึกเวอร์ชันเพื่อส่งไปไอเดีย", "Save revision to enable handoff")}
                            </button>
                          ) : (
                            <small>
                              {t(
                                "เขียนข้อค้นพบและเลือกหลักฐานอย่างน้อยหนึ่งรายการ",
                                "Write a finding and cite at least one passage.",
                              )}
                            </small>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="empty">
                  {t(
                    "ยังไม่มีข้อค้นพบ — เพิ่มข้อค้นพบแรกจากหลักฐานที่เลือก",
                    "No findings yet. Add your first finding from the selected evidence.",
                  )}
                </div>
              )}
            </div>
          ) : (
            <div id="analysis-compare-panel" role="tabpanel" aria-labelledby="compare-tab">
              <div className="analysis-section-head">
                <p>
                  {t(
                    "แก้ไขข้อความ ข้อเสนอ คำสำคัญ และบันทึกของแต่ละหลักฐาน",
                    "Edit the message, offer, terms, and notes for each passage.",
                  )}
                </p>
              </div>
              {rows.length ? (
                <div className="compare-list">
                  {rows.map((row, index) => (
                    <article
                      className={`compare-record${highlightedRowId === row.snapshotId ? " highlighted" : ""}`}
                      data-snapshot-id={row.snapshotId}
                      key={row.snapshotId}
                    >
                      <div className="compare-record-head">
                        <div>
                          <span>
                            {sourceLabel(row.channel)} ·{" "}
                            {formatEvidenceDate(row.publishedAt, row.observedAt, lang)}
                            {row.metric && row.metric !== "none"
                              ? ` · ${row.score.toLocaleString("en-US")} ${row.metric}`
                              : ""}
                          </span>
                          <h4>{evidenceLabel(row)}</h4>
                        </div>
                        <a
                          href={fixturePreview ? undefined : row.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("เปิดแหล่งที่มา", "Open source")}
                        </a>
                      </div>
                      {row.excerpt && row.excerpt !== row.message ? (
                        <details className="compact-disclosure">
                          <summary>{t("ดูข้อความต้นฉบับ", "View original passage")}</summary>
                          <p>{row.excerpt}</p>
                        </details>
                      ) : null}
                      <div className="compare-fields">
                        <label>
                          {t("ข้อความต้นฉบับ", "Original copy")}
                          <textarea
                            value={row.message}
                            onChange={(e) => patchRow(index, { message: e.target.value })}
                            disabled={!editable}
                          />
                        </label>
                        <label>
                          {t("ข้อเสนอ", "Offer")}
                          <input
                            value={row.offer}
                            onChange={(e) => patchRow(index, { offer: e.target.value })}
                            disabled={!editable}
                          />
                        </label>
                        <label>
                          {t("คำที่พบ", "Observed terms")}
                          <input
                            value={row.terms.join(", ")}
                            onChange={(e) =>
                              patchRow(index, {
                                terms: e.target.value
                                  .split(",")
                                  .map((term) => term.trim())
                                  .filter(Boolean),
                              })
                            }
                            disabled={!editable}
                          />
                        </label>
                        <label>
                          {t("หมายเหตุ", "Notes")}
                          <textarea
                            value={row.note}
                            onChange={(e) => patchRow(index, { note: e.target.value })}
                            disabled={!editable}
                          />
                        </label>
                        <label className="include-csv">
                          <input
                            type="checkbox"
                            checked={row.includeInCsv}
                            onChange={(e) => patchRow(index, { includeInCsv: e.target.checked })}
                            disabled={!editable}
                          />
                          {t("รวมในการส่งออก CSV", "Include in CSV export")}
                        </label>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty">{t("ยังไม่ได้เลือกข้อมูล", "No records selected")}</div>
              )}
            </div>
          )}
        </section>

        <aside className="analysis-output" id="analysis-output" aria-labelledby="output-title">
          <div className="analysis-panel-head">
            <h3 id="output-title">{t("ผลลัพธ์และบริบท", "Output & context")}</h3>
          </div>

          <section className="output-section">
            <label>
              {t("สิ่งที่ยังไม่รู้ / ช่องว่างของข้อมูล", "What's still unknown (Coverage gaps)")}
              <textarea
                value={gaps}
                aria-label={t("ช่องว่างของข้อมูล", "Coverage gaps")}
                onChange={(e) => setGaps(e.target.value)}
                disabled={!editable}
              />
            </label>
          </section>

          <section className="output-section">
            <div className="output-section-head">
              <h4>{t("ข้อเสนอเชิงธุรกิจ", "Business action")}</h4>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onBuildAction}
                disabled={!editable}
              >
                {t("สร้างจากหลักฐาน", "Build")}
              </button>
            </div>
            {openQuestion ? (
              <p className="notice" role="status">
                {openQuestion}
              </p>
            ) : null}
            {actions.map((action) => (
              <article className="action-card" key={action.id}>
                <h5>{action.objective}</h5>
                <p>
                  <strong>{t("หลักฐาน", "Evidence")}</strong>
                </p>
                <ul>
                  {action.evidence.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <p>
                  <strong>{t("ความไม่แน่นอน", "Uncertainty")}</strong> {action.uncertainty}
                </p>
                <p>
                  <strong>{t("ผลเสียที่อาจเกิด", "Downside")}</strong> {action.downside}
                </p>
                <p>
                  <strong>{t("ขั้นตอน", "Practical steps")}</strong>
                </p>
                <ol>
                  {action.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <p>
                  <strong>{t("ตัวชี้วัดความสำเร็จ", "Success measure")}</strong> {action.successMeasure}
                </p>
              </article>
            ))}
          </section>

          <details className="compact-disclosure output-disclosure">
            <summary>
              {t(`คำหลักที่เสนอ (${keywords.length})`, `Suggested keywords (${keywords.length})`)}
            </summary>
            <div className="output-section">
              <div className="output-section-head">
                <h4>{t("คำหลักที่เสนอ", "Suggested keywords")}</h4>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={onSuggest}
                  disabled={!editable}
                >
                  {t("แนะนำจากข้อมูล", "Suggest")}
                </button>
              </div>
              {keywords.map((keyword, index) => (
                <div className="keyword-card" key={keyword.id}>
                  <label>
                    {t("คำหลัก", "Keyword")}
                    <input
                      value={keyword.text}
                      onChange={(e) =>
                        setKeywords(
                          keywords.map((item, i) =>
                            i === index ? { ...item, text: e.target.value } : item,
                          ),
                        )
                      }
                      disabled={!editable}
                    />
                  </label>
                  <label>
                    {t("เหตุผล", "Rationale")}
                    <textarea
                      value={keyword.rationale}
                      onChange={(e) =>
                        setKeywords(
                          keywords.map((item, i) =>
                            i === index ? { ...item, rationale: e.target.value } : item,
                          ),
                        )
                      }
                      disabled={!editable}
                    />
                  </label>
                  <label className="include-csv">
                    <input type="checkbox" checked={keyword.observed} disabled readOnly />
                    {t("พบในข้อความจริง", "Observed in passage")}
                  </label>
                  <label>
                    {t("เชื่อมกับข้อค้นพบ", "Linked finding")}
                    <select
                      value={keyword.findingId}
                      onChange={(e) =>
                        setKeywords(
                          keywords.map((item, i) =>
                            i === index ? { ...item, findingId: e.target.value } : item,
                          ),
                        )
                      }
                      disabled={!editable}
                    >
                      {findings.map((finding, fi) => (
                        <option key={finding.id} value={finding.id}>
                          {t(`ข้อค้นพบ ${fi + 1}`, `Finding ${fi + 1}`)}
                          {finding.text.trim() ? ` — ${finding.text.trim().slice(0, 40)}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!editable || !analysisId || isBusy}
                    onClick={() => onSaveKeyword(keyword.id)}
                  >
                    {busyAction === "keyword" ? <Spinner /> : null}
                    {t("บันทึกคำหลักสำหรับค้นหา", "Save keyword for search")}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!editable || findings.length === 0}
                onClick={() =>
                  setKeywords([
                    ...keywords,
                    {
                      id: `k${keywords.length + 1}`,
                      text: "",
                      observed: false,
                      rationale: "",
                      findingId: findings[0]?.id ?? "",
                    },
                  ])
                }
              >
                {t("เพิ่มคำหลัก", "Add keyword")}
              </button>
            </div>
          </details>

          {Object.keys(context).length ? (
            <details className="compact-disclosure output-disclosure">
              <summary>{t("บริบทธุรกิจที่ยืนยันแล้ว", "Confirmed business context")}</summary>
              <ul className="context-summary-list">
                {Object.entries(context).map(([key, value]) => {
                  const label = CONTEXT_LABELS[key];
                  return (
                    <li key={key}>
                      <strong>{label ? t(label.th, label.en) : key}</strong> {value}
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}

          <details className="compact-disclosure output-disclosure">
            <summary>{t("สะพานคัดลอก/วาง JSON (Client MCP)", "Copy/Paste JSON Bridge (Client MCP)")}</summary>
            <div className="output-section stack stack-sm">
              <p className="chart-note chart-note-wrap">
                {t(
                  "คัดลอกบรีฟหลักฐานไปรันใน Claude/ChatGPT/Codex ของคุณ แล้ววางผลลัพธ์ JSON กลับมาตรวจสอบก่อนนำเข้า (remote /api/mcp เลื่อนไปเฟสถัดไป)",
                  "Copy the bounded evidence brief into your own Claude/ChatGPT/Codex session and paste validated JSON back (remote /api/mcp deferred).",
                )}
              </p>
              <div className="cluster cluster-sm">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onCopyBrief}
                  disabled={!rows.length && !question.trim()}
                >
                  {t("คัดลอกบรีฟสำหรับ AI ภายนอก", "Copy AI brief")}
                </button>
              </div>
              {briefText ? (
                <label className="field-stack">
                  <span className="form-label">{t("บรีฟที่สร้างแล้ว (JSON + คำสั่ง)", "Generated brief")}</span>
                  <textarea rows={4} readOnly value={briefText} />
                </label>
              ) : null}
              <label className="field-stack">
                <span className="form-label">{t("วางผลลัพธ์ JSON จาก AI ภายนอก", "Paste external AI JSON")}</span>
                <textarea
                  rows={4}
                  value={pasteJson}
                  onChange={(event) => {
                    setPasteJson(event.target.value);
                    setPastePreview(null);
                  }}
                  placeholder='{"findings": [{"text": "...", "snapshotIds": ["s1"]}], "coverageGaps": ["..."]}'
                />
              </label>
              <div className="cluster cluster-sm">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onPreviewCopyPaste}
                >
                  {t("ตรวจสอบ JSON", "Preview JSON")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!editable || !pastePreview?.ok}
                  onClick={onApplyCopyPaste}
                >
                  {t("นำเข้าสู่ร่างนี้", "Apply to draft")}
                </button>
              </div>
              {pastePreview ? (
                pastePreview.ok ? (
                  <p className="notice notice-ok" role="status">
                    {t(
                      `พร้อมนำเข้า: ${pastePreview.findings.length} ข้อค้นพบ · ${pastePreview.coverageGaps.length} ช่องว่างข้อมูล`,
                      `Ready: ${pastePreview.findings.length} findings · ${pastePreview.coverageGaps.length} coverage gaps`,
                    )}
                    {pastePreview.warnings.length ? ` — ${pastePreview.warnings.join("; ")}` : ""}
                  </p>
                ) : (
                  <p className="notice notice-error" role="alert">
                    {pastePreview.error}
                  </p>
                )
              ) : null}
            </div>
          </details>

          <details className="compact-disclosure output-disclosure">
            <summary>{t("นำเข้า ประวัติ และไฟล์", "Import, history & files")}</summary>
            <div className="output-section">
              <h4>{t("นำเข้าจากสเปรดชีต", "Bring in a spreadsheet")}</h4>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label={t("เลือกไฟล์ CSV", "Choose a CSV file")}
                disabled={!editable}
                onChange={(event) => onSpreadsheetPreview(event.target.files?.[0])}
              />
              {csvPreview ? (
                <div>
                  <p>
                    {t(
                      `แถว ${csvPreview.rows.length} · ใช้เป็นหลักฐานได้ ${csvPreview.rows.filter((row) => row.usable).length}`,
                      `${csvPreview.rows.length} rows · ${csvPreview.rows.filter((row) => row.usable).length} usable as evidence`,
                    )}
                  </p>
                  {csvPreview.duplicates.length ? (
                    <p>
                      {t(
                        `ลิงก์ซ้ำ ${csvPreview.duplicates.length} รายการ`,
                        `${csvPreview.duplicates.length} duplicate links`,
                      )}
                    </p>
                  ) : null}
                  {csvPreview.unmapped.length ? (
                    <p>
                      {t(
                        `คอลัมน์ที่ไม่จับคู่ ${csvPreview.unmapped.join(", ")}`,
                        `Unmapped columns: ${csvPreview.unmapped.join(", ")}`,
                      )}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!csvPreview.ok || !csvPreview.rows.some((row) => row.usable)}
                    onClick={onSpreadsheetConfirm}
                  >
                    {t("ยืนยันเพิ่มแถว", "Confirm rows")}
                  </button>
                </div>
              ) : null}
            </div>
            <div className="output-section">
              <h4>{t("นำเข้าไฟล์การวิเคราะห์", "Import an analysis file")}</h4>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                aria-label={t("เลือกไฟล์การวิเคราะห์", "Choose an analysis file")}
                disabled={!editable}
                onChange={(event) => onPreviewFile(event.target.files?.[0])}
              />
              {preview ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onConfirmImport}
                  disabled={isBusy}
                >
                  {busyAction === "import" ? <Spinner /> : null}
                  {t("ยืนยันนำเข้า", "Confirm import")}
                </button>
              ) : null}
            </div>
            {analyses.length ? (
              <div className="output-section">
                <h4>{t("ประวัติ", "History")}</h4>
                <div className="analysis-history">
                  {analyses.map((analysis) => {
                    const historyTitle =
                      analysis.id === analysisId && question.trim()
                        ? question.trim()
                        : `${formatIsoShort(analysis.updatedAt, lang)} · ${analysis.id.slice(0, 8)}`;
                    return (
                      <a
                        key={analysis.id}
                        href={`/live/analysis?analysis=${encodeURIComponent(analysis.id)}&revision=${analysis.currentRevision}`}
                      >
                        <span>{historyTitle}</span>
                        <small>
                          {t(`เวอร์ชัน ${analysis.currentRevision}`, `Rev ${analysis.currentRevision}`)}
                        </small>
                      </a>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </details>
        </aside>
      </div>
      <ProcessDialog
        open={importDialogOpen}
        phase={importPhase}
        title={t("กำลังนำเข้าการวิเคราะห์…", "Importing analysis…")}
        subtitle={t(
          "กำลังตรวจสอบและสร้างสำเนาการวิเคราะห์ในพื้นที่ทำงาน",
          "Validating and creating an analysis copy in this workspace.",
        )}
        errorText={importError}
        onClose={() => {
          if (importPhase !== "working") setImportDialogOpen(false);
        }}
        onRetry={onConfirmImport}
      />
    </div>
  );
}
