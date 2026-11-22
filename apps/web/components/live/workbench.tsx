"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  createAnalysisAction,
  handoffFindingToIdeas,
  importAnalysis,
  saveAnalysis,
  saveKeywordForSearch,
} from "@/app/live/(shell)/analysis/actions";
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

type Props = {
  lang: "th" | "en";
  candidates: Candidate[];
  analyses: Summary[];
  initialId: string;
  initialRevision: number;
  initialDocument: AnalysisDocument | null;
  confirmedContext: AnalysisDocument["context"];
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
  };
}

export function Workbench({
  lang,
  candidates,
  analyses,
  initialId,
  initialRevision,
  initialDocument,
  confirmedContext,
  writable,
  fixturePreview,
}: Props) {
  const t = (th: string, en: string) => (lang === "en" ? en : th);
  const initial = initialDocument ? fromDocument(initialDocument) : null;
  const [analysisId, setAnalysisId] = useState(initialId);
  const [revision, setRevision] = useState(initialRevision);
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [rows, setRows] = useState<Row[]>(initial?.rows ?? []);
  const [findings, setFindings] = useState<Finding[]>(initial?.findings ?? []);
  const [keywords, setKeywords] = useState<Keyword[]>(initial?.keywords ?? []);
  const [gaps, setGaps] = useState(initial?.gaps ?? "");
  const [actions, setActions] = useState<BusinessAction[]>(initial?.actions ?? []);
  const [context, setContext] = useState<AnalysisDocument["context"]>(
    initial?.context ?? confirmedContext,
  );
  const [openQuestion, setOpenQuestion] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState<{ finding: string; href: string } | null>(null);
  const [savedDocument, setSavedDocument] = useState(initialDocument);
  const [preview, setPreview] = useState<AnalysisDocument | null>(null);
  const [importRequestId, setImportRequestId] = useState("");
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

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
    }),
    [question, rows, findings, keywords, gaps, actions, context],
  );

  function toggle(candidate: Candidate) {
    const exists = rows.some((row) => row.snapshotId === candidate.id);
    if (exists) {
      setRows(rows.filter((row) => row.snapshotId !== candidate.id));
      setFindings(
        findings
          .map((finding) => ({
            ...finding,
            snapshotIds: finding.snapshotIds.filter((id) => id !== candidate.id),
          }))
          .filter((finding) => finding.snapshotIds.length > 0),
      );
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

  function onSave() {
    setMessage("");
    startTransition(async () => {
      try {
        let id = analysisId;
        if (!id) {
          id = await createAnalysisAction();
          setAnalysisId(id);
        }
        const result = await saveAnalysis(id, revision, document);
        if (!result.ok) {
          setMessage(
            result.reason === "conflict"
              ? t(
                  "มีการบันทึกเวอร์ชันใหม่ก่อนหน้า กรุณาโหลดใหม่",
                  "A newer revision was saved. Reload before saving.",
                )
              : t("บันทึกไม่สำเร็จ", "Save failed."),
          );
          return;
        }
        setRevision(result.revision);
        setSavedDocument(document);
        setSent(null);
        setMessage(t(`บันทึกเวอร์ชัน ${result.revision} แล้ว`, `Saved revision ${result.revision}`));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error));
      }
    });
  }

  function onSuggest() {
    const result = suggestFromSelection(document);
    const fresh = result.keywords.filter(
      (candidate) => !keywords.some((keyword) => keyword.text === candidate.text),
    );
    if (fresh.length) setKeywords([...keywords, ...fresh]);
    setMessage(
      t(
        `ตัวอย่าง ${result.sampleSize} ข้อความ · ไม่ทราบเมตริก ${result.unknownMetrics} รายการ · คำแนะนำ ${fresh.length} คำ`,
        `Sample ${result.sampleSize} passages · ${result.unknownMetrics} with unknown metrics · ${fresh.length} suggestions`,
      ),
    );
  }

  async function onSpreadsheetPreview(file: File | undefined) {
    if (!file) return;
    const result = previewCsvImport(await file.text());
    setCsvPreview(result);
    if (!result.ok) setMessage(result.errors.join("; "));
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
    setMessage(
      t(
        `เพิ่ม ${added.length} แถวที่มีแหล่งที่มา · ${applied.notes.length} รายการเก็บเป็นหมายเหตุ`,
        `Added ${added.length} sourced rows · ${applied.notes.length} kept as notes`,
      ),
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

  function onHandoffFinding(findingId: string) {
    if (!analysisId) return;
    setMessage("");
    startTransition(async () => {
      try {
        const result = await handoffFindingToIdeas(analysisId, revision, findingId);
        setSent({ finding: findingId, href: result.href });
        setMessage(t("บันทึกข้อค้นพบเป็นไอเดียแล้ว", "Finding saved to Ideas"));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error));
      }
    });
  }

  function onSaveKeyword(keywordId: string) {
    if (!analysisId) return;
    setMessage("");
    startTransition(async () => {
      try {
        const result = await saveKeywordForSearch(analysisId, revision, keywordId);
        setMessage(t(`บันทึกคำหลัก ${result.keyword} แล้ว`, `Saved keyword ${result.keyword}`));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error));
      }
    });
  }

  async function onPreviewFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseImport(await file.text());
    if (!parsed.ok) {
      setPreview(null);
      setMessage(parsed.errors.join("; "));
      return;
    }
    setPreview(parsed.document);
    setImportRequestId(crypto.randomUUID());
    setMessage(
      t(
        `ตรวจแล้ว ${parsed.counts.rows} แถว ${parsed.counts.findings} ข้อค้นพบ`,
        `Preview: ${parsed.counts.rows} rows, ${parsed.counts.findings} findings`,
      ),
    );
  }

  function onConfirmImport() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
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
        setOpenQuestion("");
        setPreview(null);
        setMessage(t("นำเข้าสำเร็จ", "Imported successfully"));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error));
      }
    });
  }

  async function onCsv() {
    try {
      const response = await fetch("/api/analysis/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(document),
      });
      if (!response.ok) {
        setMessage(t("ไม่มีสิทธิ์ส่งออก", "Export is not permitted"));
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = window.document.createElement("a");
      link.href = url;
      link.download = "trendrail-analysis-table.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div className="analysis-workbench">
      <div className="analysis-bar">
        <label>
          {t("คำถาม", "Question")}
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={!writable}
            maxLength={500}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onSave}
          disabled={!writable || pending}
        >
          {t("บันทึกเวอร์ชัน", "Save revision")}
        </button>
        <a
          className="btn btn-ghost"
          href={
            !fixturePreview && analysisId
              ? `/api/analysis/download?id=${encodeURIComponent(analysisId)}`
              : undefined
          }
          aria-disabled={fixturePreview || !analysisId}
        >
          {t("ดาวน์โหลด", "Download")}
        </a>
        <button type="button" className="btn btn-ghost" onClick={onCsv} disabled={fixturePreview}>
          {t("ส่งออกตาราง CSV", "Export table CSV")}
        </button>
      </div>

      {message ? (
        <p className="notice" role="status">
          {message}
        </p>
      ) : null}
      <div className="workbench-grid">
        <fieldset className="workbench-panel">
          <legend>{t("เลือกข้อมูลจากคลัง", "Select library records")}</legend>
          {candidates.map((candidate) => (
            <label key={candidate.id} className="analysis-pick">
              <input
                type="checkbox"
                checked={rows.some((row) => row.snapshotId === candidate.id)}
                onChange={() => toggle(candidate)}
                disabled={!writable}
              />
              <span>{candidate.title}</span>
              <small>{candidate.channel}</small>
            </label>
          ))}
        </fieldset>

        <div className="workbench-panel">
          <h3>{t("เปรียบเทียบและบันทึก", "Compare and annotate")}</h3>
          {rows.length === 0 ? (
            <p>{t("ยังไม่ได้เลือกข้อมูล", "No records selected")}</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("ข้อความต้นฉบับ", "Original copy")}</th>
                  <th>{t("ข้อเสนอ", "Offer")}</th>
                  <th>{t("คำที่พบ", "Observed terms")}</th>
                  <th>{t("หมายเหตุ", "Notes")}</th>
                  <th>URL</th>
                  <th>{t("รวม CSV", "In CSV")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.snapshotId}>
                    <td>
                      <input
                        value={row.message}
                        onChange={(e) => patchRow(index, { message: e.target.value })}
                        disabled={!writable}
                      />
                      <small>{row.excerpt}</small>
                    </td>
                    <td>
                      <input
                        value={row.offer}
                        onChange={(e) => patchRow(index, { offer: e.target.value })}
                        disabled={!writable}
                      />
                    </td>
                    <td>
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
                        disabled={!writable}
                      />
                    </td>
                    <td>
                      <textarea
                        value={row.note}
                        onChange={(e) => patchRow(index, { note: e.target.value })}
                        disabled={!writable}
                      />
                    </td>
                    <td>
                      <a href={row.url} target="_blank" rel="noopener noreferrer">
                        {t("แหล่งที่มา", "Source")}
                      </a>
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={row.includeInCsv}
                        onChange={(e) => patchRow(index, { includeInCsv: e.target.checked })}
                        disabled={!writable}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="workbench-grid">
        <div className="workbench-panel">
          <h3>{t("ข้อค้นพบ", "Findings")}</h3>
          {findings.map((finding, index) => {
            const draft = findingDraft(document, finding.id);
            const saved =
              draft && savedDocument && draft === findingDraft(savedDocument, finding.id);
            return (
              <div id={`finding-${finding.id}`} tabIndex={-1} key={finding.id}>
                <input
                  value={finding.text}
                  onChange={(e) =>
                    setFindings(
                      findings.map((item, i) =>
                        i === index ? { ...item, text: e.target.value } : item,
                      ),
                    )
                  }
                  disabled={!writable}
                />
                {rows.map((row) => (
                  <label key={row.snapshotId}>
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
                                    : item.snapshotIds.filter((id) => id !== row.snapshotId),
                                }
                              : item,
                          ),
                        )
                      }
                      disabled={!writable}
                    />
                    {row.snapshotId}
                  </label>
                ))}
                {fixturePreview && initialId && revision > 0 && saved ? (
                  <Link
                    className="btn btn-ghost"
                    href={findingIdeasHref(initialId, revision, finding.id)}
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
                      disabled={!writable || pending}
                      onClick={() => onHandoffFinding(finding.id)}
                    >
                      {t("ส่งไปไอเดียคอนเทนต์", "Send to Ideas")}
                    </button>
                  )
                ) : (
                  writable &&
                  (draft ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={pending}
                      onClick={onSave}
                    >
                      {t("บันทึกเวอร์ชันเพื่อส่งไปไอเดีย", "Save revision to enable handoff")}
                    </button>
                  ) : (
                    <small>
                      {t(
                        "เขียนข้อค้นพบและเลือกหลักฐานอย่างน้อยหนึ่งรายการ",
                        "Write a finding and cite at least one passage.",
                      )}
                    </small>
                  ))
                )}
              </div>
            );
          })}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!writable}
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

        <div className="workbench-panel">
          <h3>{t("คำหลักที่เสนอ", "Suggested keywords")}</h3>
          <button type="button" className="btn btn-ghost" onClick={onSuggest}>
            {t("แนะนำจากข้อมูลที่เลือก", "Suggest from selection")}
          </button>
          {keywords.map((keyword, index) => (
            <div key={keyword.id}>
              <input
                value={keyword.text}
                onChange={(e) =>
                  setKeywords(
                    keywords.map((item, i) =>
                      i === index ? { ...item, text: e.target.value } : item,
                    ),
                  )
                }
                disabled={!writable}
              />
              <textarea
                value={keyword.rationale}
                onChange={(e) =>
                  setKeywords(
                    keywords.map((item, i) =>
                      i === index ? { ...item, rationale: e.target.value } : item,
                    ),
                  )
                }
                disabled={!writable}
              />
              <label>
                <input type="checkbox" checked={keyword.observed} disabled readOnly />
                {t("พบในข้อความจริง", "Observed in passage")}
              </label>
              <select
                value={keyword.findingId}
                onChange={(e) =>
                  setKeywords(
                    keywords.map((item, i) =>
                      i === index ? { ...item, findingId: e.target.value } : item,
                    ),
                  )
                }
                disabled={!writable}
              >
                {findings.map((finding) => (
                  <option key={finding.id} value={finding.id}>
                    {finding.id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!writable || !analysisId || pending}
                onClick={() => onSaveKeyword(keyword.id)}
              >
                {t("บันทึกคำหลักสำหรับค้นหา", "Save keyword for search")}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!writable || findings.length === 0}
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
      </div>

      {Object.keys(context).length ? (
        <div className="workbench-panel">
          <h3>{t("บริบทธุรกิจที่ยืนยันแล้ว", "Confirmed business context")}</h3>
          <ul>
            {Object.entries(context).map(([key, value]) => (
              <li key={key}>
                <strong>{key}</strong> {value}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="workbench-panel">
        <h3>{t("ข้อเสนอเชิงธุรกิจ", "Business action")}</h3>
        <button type="button" className="btn btn-ghost" onClick={onBuildAction}>
          {t("สร้างข้อเสนอจากหลักฐาน", "Build action from evidence")}
        </button>
        {openQuestion ? (
          <p className="notice" role="status">
            {openQuestion}
          </p>
        ) : null}
        {actions.map((action) => (
          <div key={action.id} className="card">
            <h4>{action.objective}</h4>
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
          </div>
        ))}
      </div>

      <div className="workbench-panel">
        <h3>{t("นำเข้าจากสเปรดชีต", "Bring in a spreadsheet")}</h3>
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={!writable}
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

      <div className="workbench-panel">
        <h3>{t("ช่องว่างของข้อมูล", "Coverage gaps")}</h3>
        <textarea value={gaps} onChange={(e) => setGaps(e.target.value)} disabled={!writable} />
        <h3>{t("นำเข้าไฟล์การวิเคราะห์", "Import an analysis file")}</h3>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          disabled={!writable}
          onChange={(event) => onPreviewFile(event.target.files?.[0])}
        />
        {preview ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onConfirmImport}
            disabled={pending}
          >
            {t("ยืนยันนำเข้า", "Confirm import")}
          </button>
        ) : null}
        {analyses.length ? (
          <div>
            <h3>{t("ประวัติ", "History")}</h3>
            {analyses.map((analysis) => (
              <a
                key={analysis.id}
                href={`/live/analysis?analysis=${encodeURIComponent(analysis.id)}&revision=${analysis.currentRevision}`}
              >
                {analysis.id} · r{analysis.currentRevision}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
