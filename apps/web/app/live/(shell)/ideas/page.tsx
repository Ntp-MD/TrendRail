import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ContextBar } from "@/components/live/context-bar";
import { CopyButton } from "@/components/live/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { generateConclusion, generateContentAction } from "@/lib/ai/actions";
import {
  CONTENT_FORMATS,
  CONTENT_STYLES,
  isContentFormat,
  isContentStyle,
} from "@/lib/ai/provider";
import { conclusionScopeKey, contentScopeKey, getConclusion, getContent } from "@/lib/ai/store";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { resolveScope } from "@/lib/data/scope";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { isWritable } from "@/lib/variant";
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
  }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const scope = await resolveScope({
    keyword: sp.keyword ?? sp.q,
    profile: sp.profile,
    days: sp.days,
  });
  const workspaceContext = await getWorkspaceContext();
  const writable = isWritable();
  const data = await getSummary({
    q: scope.keyword,
    days: scope.days,
    keywords: scope.keywords,
  });
  // Reuse the stored conclusion for this scope; never auto-call the LLM.
  const ai = await getConclusion(
    conclusionScopeKey({ keyword: scope.keyword, keywords: scope.keywords, days: scope.days }),
  );
  const aiSuggestions = ai.conclusion?.suggestions ?? [];

  // Content generation is editor and above (items.manage). Mockup/legacy-owner mode has
  // no workspace gate, so the button stays enabled there (mockup serves fixtures offline).
  const canGenerate =
    !workspaceContext.enabled ||
    can(
      workspaceContext.workspace?.role ?? null,
      "items.manage",
      workspaceContext.workspace?.isOwner ?? false,
    );

  // Selected draft to display: the action redirects back with item+style+format.
  const selectedStyle = sp.style && isContentStyle(sp.style) ? sp.style : null;
  const selectedFormat = sp.format && isContentFormat(sp.format) ? sp.format : null;
  const selected =
    sp.item && selectedStyle && selectedFormat
      ? { itemId: sp.item, style: selectedStyle, format: selectedFormat }
      : null;
  const selectedDraft = selected
    ? await getContent(contentScopeKey(selected.itemId, selected.style, selected.format))
    : { draft: null as null, stored: false };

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
      <ContextBar
        action="/live/ideas"
        scope={scope}
        keywordOptions={keywordOptions}
        total={data.total}
      />
      {!aiSuggestions.length && writable ? (
        <div className="card" style={{ marginBottom: 12 }}>
          <form action={generateConclusion}>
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
          </form>
        </div>
      ) : null}
      {groups.length ? (
        groups.map(([keyword, items], index) => (
          <div className="card" key={keyword} style={{ marginBottom: 12 }}>
            <div className="card-head">
              <h3>{keyword}</h3>
              <span className="chart-note">
                {scope.days ? `${tr(lang, "ช่วง")} ${scope.days} ${tr(lang, "วัน")} · ` : ""}
                {trTemplate(lang, "{count} รายการ · เลือกใช้ {top} อันดับแรก", {
                  count: String(data.items.filter((item) => item.keyword === keyword).length),
                  top: String(items.length),
                })}
              </span>
            </div>
            <ul className="latest-list">
              {[
                ...new Map(
                  items.map((item) => [item.id ?? item.url ?? item.title, item] as const),
                ).values(),
              ].map((item, index) => (
                <li key={`${item.id ?? item.url ?? item.title}`}>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title}
                  </a>
                  <span>
                    <b className="idea-format">{tr(lang, FORMATS[index % FORMATS.length])}</b>
                    {" · "}
                    {sourceLabel(item.source)}
                    {Number(item.score)
                      ? ` · ${Number(item.score).toLocaleString("en-US")} reach`
                      : ""}
                  </span>
                  {canGenerate ? (
                    <form
                      action={generateContentAction}
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        alignItems: "center",
                        marginTop: 6,
                      }}
                    >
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
                      <button
                        className="btn btn-ghost"
                        type="submit"
                        style={{ padding: "6px 12px", fontSize: 12 }}
                      >
                        <T th="สร้างคอนเทนต์" />
                      </button>
                    </form>
                  ) : (
                    <span className="chart-note">
                      <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างคอนเทนต์ AI ได้" />
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {aiSuggestions.length ? (
              <p className="chart-note" style={{ margin: "8px 0 0" }}>
                {tr(lang, "AI แนะนำ")}: {aiSuggestions[index % aiSuggestions.length]}
              </p>
            ) : null}
            {selected &&
            selectedDraft.draft &&
            items.some((row) => (row.id ?? row.url ?? row.title) === selected.itemId) ? (
              <div className="card" style={{ marginTop: 10 }}>
                <div className="card-head">
                  <h4>
                    {tr(lang, "ดราฟต์ AI")} · {tr(lang, STYLE_LABEL[selected.style])} ·{" "}
                    {tr(lang, selected.format)}
                  </h4>
                  <CopyButton text={selectedDraft.draft.draft} />
                </div>
                <p style={{ whiteSpace: "pre-wrap", margin: "0 0 8px" }}>
                  {selectedDraft.draft.draft}
                </p>
                <p className="chart-note" style={{ margin: 0 }}>
                  <T th="AI ช่วยร่าง — ตรวจทานก่อนนำไปใช้ ไม่มีการเผยแพร่อัตโนมัติ" />
                </p>
              </div>
            ) : null}
            <div className="card-head" style={{ marginTop: 10, marginBottom: 0 }}>
              <Link
                className="btn btn-ghost"
                href={`/live/items?keyword=${encodeURIComponent(keyword)}`}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                {tr(lang, "เปิดในรายการทั้งหมด →")}
              </Link>
            </div>
          </div>
        ))
      ) : (
        <div className="card">
          <div className="empty">
            <T th="ยังไม่มีไอเดียในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา" />
          </div>
        </div>
      )}
    </section>
  );
}
