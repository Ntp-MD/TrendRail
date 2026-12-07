"use client";

import { useEffect, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { clearBrowserApiKey, readBrainConfig } from "@/lib/ai/browser-storage";
import type { CompetitorRecord } from "@/lib/ai/contracts";
import type { QuotaStatus } from "@/lib/ai/quota";
import { ConfirmForm } from "./confirm-form";
import { RailMemorySettings } from "./rail-memory-settings";

type ActionFn = (formData: FormData) => Promise<void>;

export function BrainSettings({
  preview = false,
  lang,
  canManage,
  quota,
  competitors,
  serverBrain,
  addCompetitorAction,
  toggleCompetitorConfirmAction,
  deleteCompetitorAction,
  memoryEnabled,
  memories,
  canManageMemory,
  setMemoryEnabled,
  clearMemory,
}: {
  preview?: boolean;
  lang: "th" | "en";
  canManage: boolean;
  quota: QuotaStatus | null;
  competitors: CompetitorRecord[];
  serverBrain?: {
    provider: "sensenova" | "gemini";
    model: string;
    configured: boolean;
  };
  addCompetitorAction: ActionFn;
  toggleCompetitorConfirmAction: ActionFn;
  deleteCompetitorAction: ActionFn;
  memoryEnabled: boolean;
  memories: Array<{
    id: string;
    kind: "summary" | "preference";
    content: string;
    expiresAt: string;
  }>;
  canManageMemory: boolean;
  setMemoryEnabled: ActionFn;
  clearMemory: () => Promise<void>;
}) {
  const t = (th: string, en: string) => (lang === "en" ? en : th);
  const activeServerProviderLabel =
    serverBrain?.provider === "gemini" ? "Google Gemini" : "SenseNova";
  const activeServerModel = serverBrain?.model || "sensenova-6.8-flash";

  const [hasSavedKey, setHasSavedKey] = useState(false);
  useEffect(() => {
    if (!preview) setHasSavedKey(Boolean(readBrainConfig().apiKey));
  }, [preview]);

  const confirmedCount = competitors.filter((competitor) => competitor.confirmed).length;

  return (
    <div className="stack" id="brain-settings">
      <section className="card stack settings-panel" aria-labelledby="settings-brain-title">
        <div className="card-head">
          <h2 id="settings-brain-title">
            {t("สมอง AI และโควตาการใช้งาน", "AI Brain & usage policy")}
          </h2>
          {quota ? <span className="chart-note">{quota.period}</span> : null}
        </div>

        {quota ? (
          <div className="settings-quota">
            <dl className="settings-inline-metrics">
              <div>
                <dt>{t("ใช้ไป", "Used")}</dt>
                <dd>{quota.used.toLocaleString(lang)}</dd>
              </div>
              <div>
                <dt>{t("เหลือ", "Left")}</dt>
                <dd>{quota.remaining.toLocaleString(lang)}</dd>
              </div>
              <div>
                <dt>{t("ลิมิต", "Limit")}</dt>
                <dd>{quota.limit.toLocaleString(lang)}</dd>
              </div>
            </dl>
            {quota.limit > 0 ? (
              <progress
                aria-label={t("โควตา AI ที่ใช้ไป", "AI quota used")}
                max={quota.limit}
                value={quota.used}
              />
            ) : null}
          </div>
        ) : null}

        <p className="chart-note chart-note-wrap">
          {t(
            `Raily ตอบคำถาม วิเคราะห์ และร่างคอนเทนต์ในแชตผ่าน ${activeServerProviderLabel} (${activeServerModel})`,
            `Raily answers questions, analyzes evidence, and drafts content in chat using ${activeServerProviderLabel} (${activeServerModel}).`,
          )}
        </p>
        {hasSavedKey && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              clearBrowserApiKey();
              setHasSavedKey(false);
            }}
          >
            {t("ล้างคีย์ AI เดิมจากเบราว์เซอร์", "Clear legacy browser AI key")}
          </button>
        )}
      </section>

      <RailMemorySettings
        enabled={memoryEnabled}
        memories={memories}
        canManage={canManageMemory}
        preview={preview}
        lang={lang}
        onEnabledChange={setMemoryEnabled}
        onClear={clearMemory}
      />

      <section
        className="card stack settings-panel"
        id="workspace-competitors"
        aria-labelledby="settings-competitors-title"
      >
        <div className="card-head">
          <h2 id="settings-competitors-title">{t("คู่แข่งของพื้นที่ทำงาน", "Workspace competitors")}</h2>
        </div>

        <p className="chart-note chart-note-wrap">
          {t(
            "Raily ใช้รายชื่อคู่แข่งที่ยืนยันแล้วเป็นบริบท รายการที่นำเข้าจาก Business Profile เดิมจะขึ้นสถานะรอยืนยัน",
            "Raily uses confirmed competitors as business context. Names backfilled from legacy Business Profile text start unconfirmed.",
          )}
        </p>

        <dl className="settings-inline-metrics">
          <div>
            <dt>{t("ทั้งหมด", "Total")}</dt>
            <dd>{competitors.length.toLocaleString(lang)}</dd>
          </div>
          <div>
            <dt>{t("ยืนยันแล้ว", "Confirmed")}</dt>
            <dd>{confirmedCount.toLocaleString(lang)}</dd>
          </div>
          <div>
            <dt>{t("รอยืนยัน", "Unconfirmed")}</dt>
            <dd>{(competitors.length - confirmedCount).toLocaleString(lang)}</dd>
          </div>
        </dl>

        {competitors.length ? (
          <ul className="latest-list">
            {competitors.map((comp) => (
              <li className="record" key={comp.id}>
                <div className="record-main">
                  <div className="cluster cluster-sm">
                    <strong>{comp.name}</strong>
                    <span className={comp.confirmed ? "pill pill-green" : "pill pill-yellow"}>
                      {comp.confirmed ? t("ยืนยันแล้ว", "Confirmed") : t("รอยืนยัน", "Unconfirmed")}
                    </span>
                    {comp.category ? <span className="pill pill-gray">{comp.category}</span> : null}
                  </div>
                  {comp.aliases.length ? (
                    <span className="record-meta">
                      {t("ชื่อเรียกอื่น", "Aliases")} {comp.aliases.join(", ")}
                    </span>
                  ) : null}
                  <span className="record-meta">
                    {comp.urls.length ? comp.urls.join(", ") : t("ยังไม่ระบุลิงก์", "No URL recorded")}
                  </span>
                  {comp.notes ? <p className="chart-note chart-note-wrap">{comp.notes}</p> : null}
                </div>
                {canManage || preview ? (
                  <div className="record-actions cluster cluster-sm">
                    <form action={preview ? undefined : toggleCompetitorConfirmAction}>
                      <input type="hidden" name="id" value={comp.id} />
                      <input type="hidden" name="confirmed" value={comp.confirmed ? "no" : "yes"} />
                      <SubmitButton
                        disabled={preview}
                        className="btn btn-ghost btn-sm"
                        pendingTh="กำลังบันทึก…"
                      >
                        {comp.confirmed ? t("ตั้งเป็นรอยืนยัน", "Unconfirm") : t("ยืนยันคู่แข่ง", "Confirm")}
                      </SubmitButton>
                    </form>
                    <ConfirmForm
                      action={deleteCompetitorAction}
                      title={t("ลบคู่แข่ง", "Remove competitor")}
                      message={t(
                        "รายชื่อคู่แข่งนี้จะถูกลบออกจากพื้นที่ทำงานอย่างถาวรและกู้คืนไม่ได้",
                        "This competitor will be permanently removed from the workspace and cannot be restored.",
                      )}
                      confirmLabel={t("ลบ", "Remove")}
                      workingTitle={t("กำลังลบ…", "Removing…")}
                    >
                      <input type="hidden" name="id" value={comp.id} />
                      <SubmitButton
                        disabled={preview}
                        className="mini-btn danger"
                        pendingTh="กำลังลบ…"
                      >
                        {t("ลบ", "Remove")}
                      </SubmitButton>
                    </ConfirmForm>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">
            {t("ยังไม่มีรายชื่อคู่แข่งในพื้นที่ทำงาน", "No competitors saved in this workspace yet.")}
          </p>
        )}

        <form
          action={preview ? undefined : addCompetitorAction}
          className="workspace-form"
          hidden={!canManage && !preview}
        >
          <h3>{t("เพิ่มหรืออัปเดตคู่แข่ง", "Add or update competitor")}</h3>
          <div className="form-grid">
            <label className="form-field">
              <span className="form-label">{t("ชื่อคู่แข่ง *", "Competitor name *")}</span>
              <input
                type="text"
                name="name"
                maxLength={120}
                required
                disabled={preview}
                placeholder={t("เช่น Siam Kitchen", "e.g. Siam Kitchen")}
              />
            </label>
            <label className="form-field">
              <span className="form-label">{t("หมวดหมู่ (ไม่บังคับ)", "Category (optional)")}</span>
              <input
                type="text"
                name="category"
                maxLength={80}
                disabled={preview}
                placeholder={t("เช่น มื้อกลางวันออฟฟิศ", "e.g. Office lunch")}
              />
            </label>
            <label className="form-field">
              <span className="form-label">
                {t("ชื่อเรียกอื่น (คั่นด้วย ,)", "Aliases (comma-separated)")}
              </span>
              <input
                type="text"
                name="aliases"
                disabled={preview}
                placeholder={t("เช่น ครัวสยาม", "e.g. Siam Kitchen BKK")}
              />
            </label>
            <label className="form-field">
              <span className="form-label">
                {t("ลิงก์เว็บไซต์/เพจ (คั่นด้วย ,)", "URLs (comma-separated)")}
              </span>
              <input type="text" name="urls" disabled={preview} placeholder="https://example.com" />
            </label>
            <label className="form-field form-field-wide">
              <span className="form-label">{t("หมายเหตุ", "Notes")}</span>
              <input
                type="text"
                name="notes"
                maxLength={500}
                disabled={preview}
                placeholder={t(
                  "เช่น จุดต่างเรื่องราคาหรือเงื่อนไขโปร",
                  "e.g. Pricing model or offer notes",
                )}
              />
            </label>
          </div>
          <label className="perm-option">
            <input type="checkbox" name="confirmed" value="yes" defaultChecked disabled={preview} />
            <span>{t("ยืนยันว่าเป็นคู่แข่งจริงแล้ว", "Mark as confirmed competitor")}</span>
          </label>
          <SubmitButton pendingTh="กำลังบันทึก…" disabled={preview}>
            {t("บันทึกคู่แข่ง", "Save competitor")}
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
