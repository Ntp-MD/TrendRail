"use client";

import { useEffect, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { clearBrowserApiKey, readBrainConfig } from "@/lib/ai/browser-storage";
import type { CompetitorRecord } from "@/lib/ai/contracts";
import type { QuotaStatus } from "@/lib/ai/quota";
import { MOCK_BRAIN_PREVIEW, MOCK_COMPETITORS } from "@/lib/mock/previews";
import { RailMemorySettings } from "./rail-memory-settings";

type ActionFn = (formData: FormData) => Promise<void>;

export function BrainSettings({
  preview,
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
  preview: boolean;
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

  const effectiveQuota = preview ? MOCK_BRAIN_PREVIEW.monthlyQuota : quota;
  const effectiveCompetitors = preview ? MOCK_COMPETITORS : competitors;

  return (
    <div className="stack" id="brain-settings">
      <div className="card stack">
        <div className="card-head">
          <h3>{t("สมอง AI และโควตาการใช้งาน", "AI Brain & usage policy")}</h3>
          {effectiveQuota ? <span className="pill pill-blue">{effectiveQuota.period}</span> : null}
        </div>

        {effectiveQuota ? (
          <div className="metric-grid">
            <div className="m">
              <span>{t("ใช้ไป", "Used")}</span>
              <b>{effectiveQuota.used.toLocaleString(lang)}</b>
            </div>
            <div className="m">
              <span>{t("เหลือ", "Left")}</span>
              <b>{effectiveQuota.remaining.toLocaleString(lang)}</b>
            </div>
            <div className="m">
              <span>{t("ลิมิต", "Limit")}</span>
              <b>{effectiveQuota.limit.toLocaleString(lang)}</b>
            </div>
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
      </div>

      <RailMemorySettings
        enabled={memoryEnabled}
        memories={memories}
        canManage={canManageMemory}
        preview={preview}
        lang={lang}
        onEnabledChange={setMemoryEnabled}
        onClear={clearMemory}
      />

      <div className="card stack" id="workspace-competitors">
        <div className="card-head">
          <h3>{t("คู่แข่งของพื้นที่ทำงาน", "Workspace competitors")}</h3>
          <span className="chart-note">
            {t(
              `ทั้งหมด ${effectiveCompetitors.length} รายการ (ยืนยันแล้ว ${effectiveCompetitors.filter((c) => c.confirmed).length})`,
              `${effectiveCompetitors.length} total (${effectiveCompetitors.filter((c) => c.confirmed).length} confirmed)`,
            )}
          </span>
        </div>

        <p className="chart-note chart-note-wrap">
          {t(
            "Raily ใช้รายชื่อคู่แข่งที่ยืนยันแล้วเป็นบริบท รายการที่นำเข้าจาก Business Profile เดิมจะขึ้นสถานะรอยืนยัน",
            "Raily uses confirmed competitors as business context. Names backfilled from legacy Business Profile text start unconfirmed.",
          )}
        </p>

        <div className="metric-grid">
          <div className="m">
            <span>{t("ทั้งหมด", "Total")}</span>
            <b>{effectiveCompetitors.length.toLocaleString(lang)}</b>
          </div>
          <div className="m">
            <span>{t("ยืนยันแล้ว", "Confirmed")}</span>
            <b>{effectiveCompetitors.filter((c) => c.confirmed).length.toLocaleString(lang)}</b>
          </div>
          <div className="m">
            <span>{t("รอยืนยัน", "Unconfirmed")}</span>
            <b>{effectiveCompetitors.filter((c) => !c.confirmed).length.toLocaleString(lang)}</b>
          </div>
        </div>

        {effectiveCompetitors.length ? (
          <ul className="latest-list">
            {effectiveCompetitors.map((comp) => (
              <li className="record" key={comp.id}>
                <div className="record-main">
                  <div className="cluster cluster-sm">
                    <strong>{comp.name}</strong>
                    <span className={comp.confirmed ? "pill pill-green" : "pill pill-yellow"}>
                      {comp.confirmed ? t("ยืนยันแล้ว", "Confirmed") : t("รอยืนยัน", "Unconfirmed")}
                    </span>
                    {comp.category ? <span className="pill pill-gray">{comp.category}</span> : null}
                  </div>
                  <span className="record-meta">
                    {comp.aliases.length
                      ? `${t("ชื่อเรียกอื่น", "Aliases")}: ${comp.aliases.join(", ")} · `
                      : ""}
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
                    <form action={preview ? undefined : deleteCompetitorAction}>
                      <input type="hidden" name="id" value={comp.id} />
                      <SubmitButton
                        disabled={preview}
                        className="mini-btn danger"
                        pendingTh="กำลังลบ…"
                      >
                        {t("ลบ", "Remove")}
                      </SubmitButton>
                    </form>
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
          <h4>{t("เพิ่มหรืออัปเดตคู่แข่ง", "Add or update competitor")}</h4>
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
      </div>
    </div>
  );
}
