import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ContextBar } from "@/components/live/context-bar";
import { CopyButton } from "@/components/live/copy-button";
import { ProcessForm } from "@/components/live/process-form";
import { SubmitButton } from "@/components/submit-button";
import { generateConclusion, generateContentAction } from "@/lib/ai/actions";
import { formatProvenanceLabel } from "@/lib/ai/contracts";
import {
  CONTENT_FORMATS,
  CONTENT_STYLES,
  isContentFormat,
  isContentStyle,
} from "@/lib/ai/provider";
import {
  type AiOutputMeta,
  conclusionScopeKey,
  contentScopeKey,
  getConclusion,
  getContentWithMeta,
} from "@/lib/ai/store";
import { findingDraft } from "@/lib/analysis/finding-draft";
import { findingDraftKey } from "@/lib/analysis/finding-draft-key";
import { getAnalysis } from "@/lib/data/analysis-store";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { researchItemsHref } from "@/lib/data/research-links";
import { resolveScope } from "@/lib/data/scope";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { MOCK_ANALYSIS_REVISION } from "@/lib/mock/previews";
import { appVariant, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";

export const dynamic = "force-dynamic";

const FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"];

const STYLE_LABEL: Record<(typeof CONTENT_STYLES)[number], string> = {
  formal: "ทางการ",
  casual: "กันเอง",
  sales: "ขาย",
  storytelling: "เล่าเรื่อง",
};

/** Ideas come from collected items, not invented prompts: top rows per keyword + a format. */
export default async function IdeasPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    keyword?: string;
    profile?: string;
    days?: string;
    item?: string;
    style?: string;
    format?: string;
    analysis?: string;
    revision?: string;
    finding?: string;
  }>;
}) {
  const [sp, lang, workspaceContext] = await Promise.all([
    searchParams,
    getLang(),
    getWorkspaceContext(),
  ]);
  const scope = await resolveScope({
    keyword: sp.keyword ?? sp.q,
    profile: sp.profile,
    days: sp.days,
  });
  const writable = isWritable();
  const preview = appVariant() === "mockup";
  const [data, ai] = await Promise.all([
    getSummary({ q: scope.keyword, days: scope.days, keywords: scope.keywords }),
    getConclusion(conclusionScopeKey(scope)),
  ]);
  const aiSuggestions = ai.conclusion?.suggestions ?? [];

  const canGenerate =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "items.manage",
        workspaceContext.workspace?.isOwner ?? false,
      ));

  // Selected draft to display: the action redirects back with item+style+format.
  const selectedStyle = sp.style && isContentStyle(sp.style) ? sp.style : null;
  const selectedFormat = sp.format && isContentFormat(sp.format) ? sp.format : null;
  const selected =
    sp.item && selectedStyle && selectedFormat
      ? { itemId: sp.item, style: selectedStyle, format: selectedFormat }
      : null;
  // Existing handoff links used formal/post before finding-specific revisions were introduced.
  const legacyFinding = sp.item && sp.style === "formal" && sp.format === "post";
  const revision = Number(sp.revision);
  const fromAnalysis = Boolean(
    sp.analysis && sp.finding && Number.isSafeInteger(revision) && revision > 0,
  );
  const requestedDraft = Boolean(sp.finding || sp.item);
  let draftText: string | null = null;
  let draftMeta: AiOutputMeta | null = null;
  let analysisAnchor: {
    itemId: string;
    title: string;
    url: string;
    source: string;
    score: number;
    keyword: string;
  } | null = null;
  if (fromAnalysis && sp.analysis && sp.finding) {
    const stored = await getAnalysis(sp.analysis, revision);
    const matchedFinding =
      stored?.id === sp.analysis && stored.revision === revision
        ? stored.document.findings.find((f) => f.id === sp.finding)
        : undefined;
    const matchedSnapshot = matchedFinding
      ? stored?.document.snapshots.find((s) => matchedFinding.snapshotIds.includes(s.id))
      : undefined;
    if (matchedFinding) {
      analysisAnchor = {
        itemId: matchedSnapshot?.itemId || matchedSnapshot?.url || `${sp.analysis}:${sp.finding}`,
        title: matchedFinding.text,
        url: matchedSnapshot?.url ?? "",
        source: matchedSnapshot?.channel ?? "manual",
        score: matchedSnapshot?.metrics?.[0]?.value ?? 0,
        keyword: stored?.document.context?.topic || stored?.document.question || "",
      };
    }
    if (appVariant() === "mockup") {
      if (stored?.id === sp.analysis && stored.revision === revision) {
        draftText = findingDraft(stored.document, sp.finding);
        draftMeta = stored.document.provenance ?? { mode: "owner", provider: "fixture", origin: "fixture" };
      }
    } else {
      const contentRes = await getContentWithMeta(findingDraftKey(sp.analysis, revision, sp.finding));
      draftText = contentRes.draft?.draft ?? null;
      draftMeta = contentRes.meta;
    }
  } else if (legacyFinding && appVariant() === "mockup") {
    const doc = MOCK_ANALYSIS_REVISION.document;
    const finding = doc.findings.find((entry) => {
      const first = doc.snapshots.find((snapshot) => entry.snapshotIds.includes(snapshot.id));
      return (first?.itemId || first?.url) === sp.item;
    });
    if (finding) {
      draftText = findingDraft(doc, finding.id);
      draftMeta = doc.provenance ?? { mode: "owner", provider: "fixture", origin: "fixture" };
    }
  } else if (selected || legacyFinding) {
    const key = selected
      ? contentScopeKey(selected.itemId, selected.style, selected.format)
      : contentScopeKey(sp.item!, "formal", "post");
    const contentRes = await getContentWithMeta(key);
    draftText = contentRes.draft?.draft ?? null;
    draftMeta = contentRes.meta;
  }
  const draftProvenance = formatProvenanceLabel(draftMeta, lang);
  const aiProvenance = formatProvenanceLabel(ai.meta, lang);
  const byKeyword = new Map<string, typeof data.items>();
  for (const item of [...data.items].sort(
    (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0),
  )) {
    const list = byKeyword.get(item.keyword) ?? [];
    if (list.length < 3 && item.title) list.push(item);
    byKeyword.set(item.keyword, list);
  }
  const groups = [...byKeyword.entries()].slice(0, 5);

  const keywordOptions = [
    ...new Set([
      ...scope.profiles.flatMap((row) => row.keywords ?? []),
      ...data.items.map((item) => item.keyword),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  return (
    <section className="page active" id="page-ideas">
      <h2 className="visually-hidden">
        <T th="ไอเดียคอนเทนต์" />
      </h2>
      {requestedDraft && (
        <section
          className="card idea-result"
          id="content-draft"
          tabIndex={-1}
          aria-labelledby="draft-title"
        >
          <div className="card-head">
            <h3 id="draft-title">
              {tr(lang, fromAnalysis || legacyFinding ? "ร่างจากข้อค้นพบ" : "ดราฟต์ AI")}
            </h3>
            <span className="cluster cluster-sm">
              {draftProvenance ? <span className="pill pill-blue">{draftProvenance}</span> : null}
              {draftText && <CopyButton text={draftText} />}
            </span>
          </div>
          {draftText ? (
            <>
              {selected && (
                <p className="chart-note">
                  {tr(lang, STYLE_LABEL[selected.style])} · {tr(lang, selected.format)}
                </p>
              )}
              <p className="idea-result-text">{draftText}</p>
              {selected && (
                <p className="chart-note">
                  <T th="AI ช่วยร่าง — ตรวจทานก่อนนำไปใช้ ไม่มีการเผยแพร่อัตโนมัติ" />
                </p>
              )}
            </>
          ) : (
            <p role="status">
              <T th="ไม่พบร่างนี้ในพื้นที่ทำงาน" />
            </p>
          )}
          <div className="row-actions">
            {fromAnalysis && (
              <Link
                className="btn btn-ghost"
                href={`/live/analysis?${new URLSearchParams({ analysis: sp.analysis!, revision: String(revision) })}#finding-${encodeURIComponent(sp.finding!)}`}
              >
                <T th="กลับไปข้อค้นพบต้นทาง" />
              </Link>
            )}
            <Link className="btn btn-ghost" href={`/live/ideas${scope.query}`}>
              <T th="ดูไอเดียทั้งหมด" />
            </Link>
          </div>
          {fromAnalysis && draftText && (canGenerate || preview) && (
            <details className="compact-disclosure idea-generate">
              <summary>{tr(lang, "เปลี่ยนข้อค้นพบเป็นโพสต์ด้วย AI")}</summary>
              <ProcessForm
                className="record-actions idea-actions"
                action={preview ? undefined : generateContentAction}
                title="กำลังสร้างคอนเทนต์…"
                subtitle="กำลังร่างคอนเทนต์ตามสไตล์และรูปแบบที่เลือก"
              >
                {!preview && <small>{lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}</small>}
                <input
                  type="hidden"
                  name="itemId"
                  value={analysisAnchor?.itemId ?? `${sp.analysis}:${sp.finding}`}
                />
                <input
                  type="hidden"
                  name="title"
                  value={analysisAnchor?.title ?? draftText.split("\n")[0] ?? "Finding"}
                />
                <input type="hidden" name="url" value={analysisAnchor?.url ?? ""} />
                <input type="hidden" name="source" value={analysisAnchor?.source ?? "manual"} />
                <input type="hidden" name="score" value={String(analysisAnchor?.score ?? 0)} />
                <input type="hidden" name="keyword" value={analysisAnchor?.keyword ?? ""} />
                <input type="hidden" name="scopeKeyword" value={scope.keyword} />
                {scope.profile ? (
                  <input
                    type="hidden"
                    name="scopeProfile"
                    value={String(scope.profile.id ?? scope.profile.name)}
                  />
                ) : null}
                <input type="hidden" name="scopeDays" value={String(scope.days)} />
                <select
                  name="style"
                  aria-label={tr(lang, "สไตล์")}
                  defaultValue="casual"
                  disabled={preview}
                >
                  {CONTENT_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {tr(lang, STYLE_LABEL[style])}
                    </option>
                  ))}
                </select>
                <select
                  name="format"
                  aria-label={tr(lang, "รูปแบบ")}
                  defaultValue={CONTENT_FORMATS[0]}
                  disabled={preview}
                >
                  {CONTENT_FORMATS.map((format) => (
                    <option key={format} value={format}>
                      {tr(lang, format)}
                    </option>
                  ))}
                </select>
                <SubmitButton disabled={preview} className="btn btn-ghost btn-sm" pendingTh="กำลังสร้าง…">
                  <T th="สร้างคอนเทนต์" />
                </SubmitButton>
              </ProcessForm>
            </details>
          )}
        </section>
      )}
      <ContextBar
        action="/live/ideas"
        scope={scope}
        keywordOptions={keywordOptions}
        total={data.total}
      />
      {!aiSuggestions.length && canGenerate ? (
        <div className="card ideas-generate">
          <ProcessForm
            action={generateConclusion}
            title="กำลังสร้างสรุป AI…"
            subtitle="กำลังรวบรวมรายการและสรุปประเด็นหลักด้วย AI"
          >
            {!preview && <small>{lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}</small>}
            <input type="hidden" name="keyword" value={scope.keyword} />
            {scope.profile ? (
              <input
                type="hidden"
                name="profile"
                value={String(scope.profile.id ?? scope.profile.name)}
              />
            ) : null}
            <input type="hidden" name="days" value={String(scope.days)} />
            <SubmitButton className="btn btn-ghost" pendingTh="กำลังสร้าง…">
              <T th="สร้างสรุป AI" />
            </SubmitButton>
          </ProcessForm>
        </div>
      ) : null}
      <div className="idea-collection">
        {groups.length ? (
          groups.map(([keyword, items], index) => (
            <div className="card idea-card" key={keyword}>
              <div className="card-head idea-card-head">
                <h3>{keyword}</h3>
                <span className="chart-note">
                  {scope.days ? `${tr(lang, "ช่วง")} ${scope.days} ${tr(lang, "วัน")} · ` : ""}
                  {trTemplate(lang, "{count} รายการ · เลือกใช้ {top} อันดับแรก", {
                    count: String(data.items.filter((item) => item.keyword === keyword).length),
                    top: String(items.length),
                  })}
                </span>
                <Link
                  className="btn btn-ghost btn-sm idea-open"
                  href={researchItemsHref(scope.params, { keyword })}
                >
                  {tr(lang, "เปิดในรายการทั้งหมด →")}
                </Link>
              </div>
              {aiSuggestions.length ? (
                <p className="idea-insight">
                  <span className="idea-insight-label">{tr(lang, "AI แนะนำ")}</span>
                  <span>{aiSuggestions[index % aiSuggestions.length]}</span>
                  {aiProvenance && index === 0 ? (
                    <span className="pill pill-blue">{aiProvenance}</span>
                  ) : null}
                </p>
              ) : null}
              <ul className="latest-list idea-list">
                {[
                  ...new Map(
                    items.map((item) => [item.id ?? item.url ?? item.title, item] as const),
                  ).values(),
                ].map((item, index) => (
                  <li className="record idea-record" key={`${item.id ?? item.url ?? item.title}`}>
                    <div className="record-main">
                      <a
                        className="idea-link"
                        href={appVariant() === "mockup" ? undefined : item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {item.title}
                      </a>
                      <span className="idea-meta">
                        <b className="idea-format">{tr(lang, FORMATS[index % FORMATS.length])}</b>
                        {" · "}
                        {sourceLabel(item.source)}
                        {Number(item.score)
                          ? ` · ${Number(item.score).toLocaleString("en-US")} reach`
                          : ""}
                      </span>
                    </div>
                    {canGenerate || preview ? (
                      <details className="compact-disclosure idea-generate">
                        <summary>{tr(lang, "สร้างคอนเทนต์จากรายการนี้")}</summary>
                        <ProcessForm
                          className="record-actions idea-actions"
                          action={preview ? undefined : generateContentAction}
                          title="กำลังสร้างคอนเทนต์…"
                          subtitle="กำลังร่างคอนเทนต์ตามสไตล์และรูปแบบที่เลือก"
                        >
                          {!preview && <small>{lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}</small>}
                          {" "}
                          <input
                            type="hidden"
                            name="itemId"
                            value={item.id ?? item.url ?? item.title}
                          />
                          <input type="hidden" name="title" value={item.title ?? ""} />
                          <input type="hidden" name="url" value={item.url ?? ""} />
                          <input type="hidden" name="source" value={item.source ?? ""} />
                          <input type="hidden" name="score" value={String(item.score ?? 0)} />
                          <input type="hidden" name="keyword" value={item.keyword ?? ""} />
                          <input type="hidden" name="scopeKeyword" value={scope.keyword} />
                          {scope.profile ? (
                            <input
                              type="hidden"
                              name="scopeProfile"
                              value={String(scope.profile.id ?? scope.profile.name)}
                            />
                          ) : null}
                          <input type="hidden" name="scopeDays" value={String(scope.days)} />
                          <select
                            name="style"
                            aria-label={tr(lang, "สไตล์")}
                            disabled={preview}
                            defaultValue={
                              selected?.itemId === (item.id ?? item.url ?? item.title)
                                ? selected.style
                                : "casual"
                            }
                          >
                            {CONTENT_STYLES.map((style) => (
                              <option key={style} value={style}>
                                {tr(lang, STYLE_LABEL[style])}
                              </option>
                            ))}
                          </select>
                          <select
                            name="format"
                            aria-label={tr(lang, "รูปแบบ")}
                            disabled={preview}
                            defaultValue={
                              selected?.itemId === (item.id ?? item.url ?? item.title)
                                ? selected.format
                                : CONTENT_FORMATS[0]
                            }
                          >
                            {CONTENT_FORMATS.map((format) => (
                              <option key={format} value={format}>
                                {tr(lang, format)}
                              </option>
                            ))}
                          </select>
                          <SubmitButton
                            disabled={preview}
                            className="btn btn-ghost btn-sm"
                            pendingTh="กำลังสร้าง…"
                          >
                            <T th="สร้างคอนเทนต์" />
                          </SubmitButton>
                        </ProcessForm>
                      </details>
                    ) : (
                      <span className="chart-note">
                        <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างคอนเทนต์ AI ได้" />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        ) : (
          <div className="card">
            <div className="empty">
              <T th="ยังไม่มีไอเดียในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา" />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
