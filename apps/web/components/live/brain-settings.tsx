"use client";

import { useEffect, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { testBrowserConnection } from "@/lib/ai/adapters/browser";
import {
  type ClientApiProvider,
  clearBrowserApiKey,
  DEFAULT_CLIENT_MODELS,
  exchangeOpenRouterCode,
  isClientApiProvider,
  readBrainConfig,
  saveBrainPrefs,
  saveBrowserApiKey,
  startOpenRouterPkce,
} from "@/lib/ai/browser-storage";
import { type BrainMode, type CompetitorRecord, formatProvenanceLabel } from "@/lib/ai/contracts";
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

  const [mode, setMode] = useState<BrainMode>("owner");
  const [provider, setProvider] = useState<ClientApiProvider>("gemini");
  const [model, setModel] = useState<string>(DEFAULT_CLIENT_MODELS.gemini);
  const [rememberOnDevice, setRememberOnDevice] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [statusTone, setStatusTone] = useState<"info" | "ok" | "error">("info");
  const [testing, setTesting] = useState(false);

  // Mockup simulation controls
  const [simScenarioId, setSimScenarioId] =
    useState<(typeof MOCK_BRAIN_PREVIEW.scenarios)[number]["id"]>("owner");
  const [simOutcomeId, setSimOutcomeId] =
    useState<(typeof MOCK_BRAIN_PREVIEW.outcomes)[number]["id"]>("success");

  useEffect(() => {
    const cfg = readBrainConfig();
    setMode(cfg.mode);
    setProvider(cfg.provider);
    setModel(cfg.model);
    setRememberOnDevice(cfg.rememberOnDevice);
    setHasSavedKey(Boolean(cfg.apiKey));
  }, []);

  useEffect(() => {
    if (preview || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (!code) return;
    let active = true;
    void (async () => {
      const result = await exchangeOpenRouterCode(code);
      if (!active) return;
      if (result.ok) {
        const next = readBrainConfig();
        setMode(next.mode);
        setProvider(next.provider);
        setModel(next.model);
        setHasSavedKey(Boolean(next.apiKey));
        setStatusTone("ok");
        setStatusMsg(
          lang === "en"
            ? "Connected OpenRouter via PKCE — key stored in this browser only."
            : "เชื่อมต่อ OpenRouter ผ่าน PKCE แล้ว — เก็บคีย์ไว้ในเบราว์เซอร์นี้เท่านั้น",
        );
      } else {
        setStatusTone("error");
        setStatusMsg(result.error);
      }
      params.delete("code");
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", nextUrl);
    })();
    return () => {
      active = false;
    };
  }, [lang, preview]);

  const effectiveQuota = preview ? MOCK_BRAIN_PREVIEW.monthlyQuota : quota;
  const effectiveCompetitors = preview ? MOCK_COMPETITORS : competitors;
  const simScenario =
    MOCK_BRAIN_PREVIEW.scenarios.find((s) => s.id === simScenarioId) ??
    MOCK_BRAIN_PREVIEW.scenarios[0]!;
  const simOutcome =
    MOCK_BRAIN_PREVIEW.outcomes.find((o) => o.id === simOutcomeId) ??
    MOCK_BRAIN_PREVIEW.outcomes[0]!;

  function selectMode(nextMode: BrainMode) {
    setMode(nextMode);
    if (!preview) {
      saveBrainPrefs({ mode: nextMode });
      setStatusTone("info");
      setStatusMsg(
        nextMode === "client_api"
          ? t(
              "เลือกโหมด Client API — การร่างในเบราว์เซอร์จะใช้คีย์ของคุณเองและไม่ใช้โควตา Owner",
              "Client API mode selected — browser calls use your key with 0 Owner quota.",
            )
          : nextMode === "client_mcp"
            ? t(
                "เลือกโหมด AI ภายนอก — ใช้สะพานคัดลอก/วาง JSON ในหน้าวิเคราะห์ (ไม่ใช้โควตา Owner)",
                "External AI mode selected — use the Copy/Paste JSON Bridge in Analysis Workbench (0 Owner quota).",
              )
            : t(
                "เลือกโหมด Owner — ใช้โควตาทดลองฟรีรายเดือนของบัญชีนี้",
                "Owner mode selected — uses your monthly per-user trial quota.",
              ),
      );
    }
  }

  function handleSaveBrowserConfig() {
    if (preview) return;
    const savedPrefs = saveBrainPrefs({
      mode: mode === "owner" ? "client_api" : mode,
      provider,
      model,
      rememberOnDevice,
    });
    if (apiKeyInput.trim()) {
      saveBrowserApiKey(apiKeyInput, rememberOnDevice);
      setHasSavedKey(true);
      setApiKeyInput("");
    }
    setMode(savedPrefs.mode);
    setModel(savedPrefs.model);
    setStatusTone("ok");
    setStatusMsg(
      rememberOnDevice
        ? t(
            "บันทึกการตั้งค่าและคีย์ไว้ในเบราว์เซอร์เครื่องนี้แล้ว (ไม่ส่งไปเซิร์ฟเวอร์)",
            "Saved settings and key on this device (localStorage only — never sent to TrendRail servers).",
          )
        : t(
            "บันทึกการตั้งค่าและคีย์ไว้สำหรับเซสชันนี้แล้ว (ปิดแท็บแล้วลบอัตโนมัติ)",
            "Saved settings and key for this browser session only (sessionStorage — cleared when tab closes).",
          ),
    );
  }

  function handleClearKey() {
    if (preview) return;
    clearBrowserApiKey();
    setApiKeyInput("");
    setHasSavedKey(false);
    setStatusTone("info");
    setStatusMsg(t("ลบ API key ออกจากเบราว์เซอร์แล้ว", "Cleared browser API key."));
  }

  async function handleTestConnection() {
    if (preview || testing) return;
    const keyToUse = apiKeyInput.trim() || readBrainConfig().apiKey;
    setTesting(true);
    try {
      const result = await testBrowserConnection({
        provider,
        apiKey: keyToUse,
        model,
      });
      if (result.ok) {
        setStatusTone("ok");
        setStatusMsg(
          t(
            `เชื่อมต่อสำเร็จ (${result.provider} · ${result.model})`,
            `Connection verified (${result.provider} · ${result.model}).`,
          ),
        );
      } else {
        setStatusTone("error");
        setStatusMsg(`[${result.code}] ${result.message}`);
      }
    } finally {
      setTesting(false);
    }
  }

  async function handleOpenRouterPkce() {
    if (preview || typeof window === "undefined") return;
    const callbackUrl = `${window.location.origin}/live/settings?section=brain`;
    const authUrl = await startOpenRouterPkce(callbackUrl);
    window.location.assign(authUrl);
  }

  return (
    <div className="stack" id="brain-settings">
      <div className="card stack">
        <div className="card-head">
          <h3>{t("สมอง AI และโควตาการใช้งาน", "AI Brain & usage policy")}</h3>
          {effectiveQuota ? (
            <span className="pill pill-blue">
              {t(
                `โควตาเดือน ${effectiveQuota.period}: ใช้ไป ${effectiveQuota.used}/${effectiveQuota.limit} · เหลือ ${effectiveQuota.remaining}`,
                `${effectiveQuota.period} trial: ${effectiveQuota.used}/${effectiveQuota.limit} used · ${effectiveQuota.remaining} left`,
              )}
            </span>
          ) : null}
        </div>

        <p className="chart-note chart-note-wrap">
          {t(
            "เลือกวิธีร่างข้อค้นพบในหน้าวิเคราะห์ ส่วนภาพรวม ไอเดีย และแผนใช้โควตาเซิร์ฟเวอร์ — โควตา Owner นับต่อผู้ใช้ต่อเดือนและคืนสิทธิ์อัตโนมัติเมื่อผู้ให้บริการล้มเหลว ส่วนคีย์ในโหมด Client API จะอยู่ในเบราว์เซอร์ของคุณเท่านั้น",
            "Choose how Analysis Workbench drafts findings. Overview, Ideas and Plan use server credits. Owner mode counts per-user monthly trial credits and auto-refunds provider failures; Client API keys never leave your browser.",
          )}
        </p>

        <fieldset className="brain-mode-grid" aria-label={t("โหมด AI", "AI Brain modes")}>
          <button
            type="button"
            className="brain-mode-btn"
            aria-pressed={mode === "owner"}
            onClick={() => selectMode("owner")}
          >
            <strong>
              {t("1. Owner Mode (ทดลองฟรีรายเดือน)", "1. Owner mode (Monthly free trial)")}
            </strong>
            <span>
              {t(
                `ใช้ ${activeServerProviderLabel} (${activeServerModel}) ผ่านเซิร์ฟเวอร์ TrendRail · จำกัด 20 ครั้ง/ผู้ใช้/เดือน`,
                `Server ${activeServerProviderLabel} (${activeServerModel}) · 20 calls per user/month, refunded on failure.`,
              )}
            </span>
          </button>
          <button
            type="button"
            className="brain-mode-btn"
            aria-pressed={mode === "client_api"}
            onClick={() => selectMode("client_api")}
          >
            <strong>
              {t("2. Client API (ต่อตรงจากเบราว์เซอร์)", "2. Client API (Browser direct)")}
            </strong>
            <span>
              {t(
                "ใช้คีย์ Gemini หรือ OpenRouter ของคุณเอง · ไม่ใช้โควตา Owner",
                "Your Gemini or OpenRouter key · 0 Owner quota used.",
              )}
            </span>
          </button>
          <button
            type="button"
            className="brain-mode-btn"
            aria-pressed={mode === "client_mcp"}
            onClick={() => selectMode("client_mcp")}
          >
            <strong>
              {t("3. คัดลอกบรีฟไปใช้กับ AI ภายนอก", "3. Copy a brief to an external AI")}
            </strong>
            <span>
              {t(
                "คัดลอกบรีฟไปรันนอกระบบแล้ววาง JSON กลับมาตรวจสอบ",
                "Copy/Paste JSON bridge in Workbench.",
              )}
            </span>
          </button>
        </fieldset>
      </div>

      <div className="card stack" hidden={mode !== "client_api"}>
        <div className="card-head">
          <h3>
            {t("ตั้งค่า Client API (เฉพาะในเบราว์เซอร์นี้)", "Client API setup (this browser only)")}
          </h3>
          <span className={hasSavedKey ? "pill pill-green" : "pill pill-gray"}>
            {hasSavedKey
              ? t("มีคีย์ในเบราว์เซอร์แล้ว", "Browser key ready")
              : t("ยังไม่ได้ใส่คีย์", "No key stored")}
          </span>
        </div>

        <p className="chart-note chart-note-wrap">
          {t(
            "ค่าเริ่มต้นเก็บคีย์ชั่วคราวใน sessionStorage (ปิดแท็บแล้วหาย) หรือเลือกจำบนเครื่องนี้ (localStorage) ได้ คีย์ไม่ถูกส่งไปเซิร์ฟเวอร์ของ TrendRail และจะไม่สลับไปใช้โควตา Owner อัตโนมัติหากคีย์ผิดพลาด",
            "Keys stay in sessionStorage by default (cleared when tab closes) unless you opt in to remember on this device. Keys never reach TrendRail servers and failures never silently fall back to Owner quota.",
          )}
        </p>

        <div className="form-grid">
          <label className="form-field">
            <span className="form-label">{t("ผู้ให้บริการ", "Provider")}</span>
            <select
              value={provider}
              disabled={preview}
              onChange={(event) => {
                const nextProvider = isClientApiProvider(event.target.value)
                  ? event.target.value
                  : "gemini";
                setProvider(nextProvider);
                setModel(DEFAULT_CLIENT_MODELS[nextProvider]);
              }}
            >
              <option value="gemini">Google Gemini (generativelanguage.googleapis.com)</option>
              <option value="openrouter">OpenRouter (openrouter.ai)</option>
            </select>
          </label>
          <label className="form-field">
            <span className="form-label">{t("โมเดล", "Model")}</span>
            <input
              type="text"
              value={model}
              disabled={preview}
              onChange={(event) => setModel(event.target.value)}
              placeholder={DEFAULT_CLIENT_MODELS[provider]}
            />
          </label>
          <label className="form-field form-field-wide">
            <span className="form-label">
              {t("API key (เก็บเฉพาะเบราว์เซอร์)", "API key (stored locally in browser)")}
            </span>
            <input
              type="password"
              autoComplete="off"
              value={apiKeyInput}
              disabled={preview}
              onChange={(event) => setApiKeyInput(event.target.value)}
              placeholder={
                hasSavedKey
                  ? t(
                      "•••••••• (มีคีย์ที่บันทึกไว้แล้ว — วางคีย์ใหม่เพื่อแทนที่)",
                      "•••••••• (key stored — paste to replace)",
                    )
                  : provider === "gemini"
                    ? "AIza…"
                    : "sk-or-v1-…"
              }
            />
          </label>
        </div>

        <label className="perm-option">
          <input
            type="checkbox"
            checked={rememberOnDevice}
            disabled={preview}
            onChange={(event) => setRememberOnDevice(event.target.checked)}
          />
          <span>
            {t(
              "จำคีย์ไว้บนเครื่องนี้ (localStorage แทน sessionStorage)",
              "Remember key on this device (localStorage instead of sessionStorage)",
            )}
          </span>
        </label>

        <div className="cluster cluster-sm">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={preview}
            onClick={handleSaveBrowserConfig}
          >
            {t("บันทึกในเบราว์เซอร์", "Save in browser")}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={preview || testing}
            onClick={handleTestConnection}
          >
            {testing ? t("กำลังทดสอบ…", "Testing…") : t("ทดสอบการเชื่อมต่อ", "Test connection")}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={preview}
            onClick={handleOpenRouterPkce}
          >
            {t("เชื่อมต่อ OpenRouter (PKCE)", "Connect OpenRouter (PKCE)")}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={preview || !hasSavedKey}
            onClick={handleClearKey}
          >
            {t("ล้างคีย์", "Clear key")}
          </button>
        </div>

        {statusMsg ? (
          <p
            className={
              statusTone === "error"
                ? "notice notice-error"
                : statusTone === "ok"
                  ? "notice notice-ok"
                  : "notice"
            }
            role={statusTone === "error" ? "alert" : "status"}
          >
            {statusMsg}
          </p>
        ) : null}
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

      {preview ? (
        <div className="card stack" id="brain-preview-simulator">
          <div className="card-head">
            <h3>{t("สถานะตัวอย่าง Multi-Mode Brain", "Multi-Mode Brain preview states")}</h3>
            <span className="pill pill-gray">
              {t("โหมดตัวอย่าง · ปิดการเขียนจริง", "Preview · real calls disabled")}
            </span>
          </div>
          <p className="chart-note chart-note-wrap">
            {t(
              "สลับโหมดและผลลัพธ์จำลองเพื่อตรวจขั้นตอนทำงานและข้อความผิดพลาดโดยไม่ต้องใส่คีย์จริง",
              "Switch preview modes and failure states below to audit UX and error recovery without real API keys or writes.",
            )}
          </p>
          <fieldset className="cluster cluster-sm" aria-label={t("โหมดตัวอย่าง", "Preview modes")}>
            {MOCK_BRAIN_PREVIEW.scenarios.map((scenario) => (
              <button
                key={scenario.id}
                type="button"
                className={
                  simScenarioId === scenario.id ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"
                }
                aria-pressed={simScenarioId === scenario.id}
                onClick={() => setSimScenarioId(scenario.id)}
              >
                {scenario.label[lang]}
              </button>
            ))}
          </fieldset>
          <fieldset
            className="cluster cluster-sm"
            aria-label={t("ผลลัพธ์ตัวอย่าง", "Preview outcomes")}
          >
            {MOCK_BRAIN_PREVIEW.outcomes.map((outcome) => (
              <button
                key={outcome.id}
                type="button"
                className={
                  simOutcomeId === outcome.id ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"
                }
                aria-pressed={simOutcomeId === outcome.id}
                onClick={() => setSimOutcomeId(outcome.id)}
              >
                {outcome.label[lang]}
              </button>
            ))}
          </fieldset>
          <div className="brain-meter stack stack-sm">
            <div className="cluster cluster-sm">
              <span className="pill pill-blue">
                {formatProvenanceLabel(
                  {
                    mode: simScenario.mode,
                    provider: simScenario.provider,
                    model: simScenario.model,
                  },
                  lang,
                )}
              </span>
              <span className="chart-note chart-note-wrap">{simScenario.quotaDelta[lang]}</span>
            </div>
            <p className="settings-prose">{simScenario.summary[lang]}</p>
            <p
              className={simOutcome.tone === "error" ? "notice notice-error" : "notice notice-ok"}
              role={simOutcome.tone === "error" ? "alert" : "status"}
            >
              {simOutcome.statusText[lang]} — {simOutcome.detailText[lang]}
            </p>
          </div>
        </div>
      ) : null}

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
            "รายชื่อคู่แข่งที่ยืนยันแล้วจะถูกแนบไปกับบรีฟของ Analysis Workbench โดยอัตโนมัติ รายการที่นำเข้าจาก Business Profile เดิมจะขึ้นสถานะรอยืนยัน",
            "Confirmed competitors are automatically attached to Analysis Workbench briefs. Names backfilled from legacy Business Profile text start unconfirmed.",
          )}
        </p>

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
