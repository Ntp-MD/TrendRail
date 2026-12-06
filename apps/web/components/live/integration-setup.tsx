"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  requestOpenBrowser,
  requestTestConnection,
  saveIntegrationKey,
  toggleSource,
} from "@/app/live/(shell)/sources/actions";
import { useT } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";
import type { IntegrationSettingView } from "@/lib/integrations/settings";
import type { SetupHelp } from "@/lib/integrations/source-help";
import { ProcessDialog, type ProcessPhase } from "./process-dialog";

type RequestSnapshot = { status: string; resultMessage: string | null };
type TestResult = { ok: boolean; message: string };
type BusyAction = "toggle" | "test" | "save" | "browser" | null;

const KEY_MIN = 16;
const POLL_MS = 2_500;
// ~10 minutes at POLL_MS, matching the worker's SETUP_REQUEST_TIMEOUT_S default.
const MAX_POLLS = 240;
// A null snapshot three times in a row means the scoped request cannot be read.
const MAX_MISSES = 3;

/** Short English literals from the action are rendered as Thai source copy through `t`. */
const RESULT_COPY: Record<string, string> = {
  "Connection successful": "เชื่อมต่อสำเร็จ",
  "Key too short — minimum 16 characters": "คีย์สั้นเกินไป — ต้องมีอย่างน้อย 16 ตัวอักษร",
  "Key format accepted — awaiting collector": "รูปแบบคีย์ใช้ได้ — รอ collector",
  "No test endpoint configured for this source": "ไม่มี endpoint สำหรับทดสอบแหล่งนี้",
  "Connection check failed": "ตรวจสอบการเชื่อมต่อไม่สำเร็จ",
  "No connection test for this source": "ไม่มีการทดสอบการเชื่อมต่อสำหรับแหล่งนี้",
};

/** Translate an action result. Unknown server text gets an honest generic fallback. */
export function resultCopy(message: string, t: (thai: string) => string): string {
  if (message === "SAVED") return t("บันทึกแล้ว");
  if (message === "LOGIN_TIMED_OUT") return t("หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่");
  if (message === "REQUEST_STATUS_UNAVAILABLE") return t("ไม่ได้รับสถานะจาก worker — กรุณาลองใหม่");
  const exact = RESULT_COPY[message];
  if (exact) return t(exact);
  if (message.startsWith("Provider rejected the key (")) {
    const status = message.slice("Provider rejected the key (".length, -1);
    return t("provider ปฏิเสธคีย์ ({status})").replace("{status}", status);
  }
  const lower = message.toLowerCase();
  if (lower.includes("browser session saved")) return t("บันทึก session ของ browser แล้ว");
  if (lower.includes("browser closed without saving")) return t("ปิด browser โดยยังไม่ได้บันทึก session");
  if (message.includes("awaiting collector")) return t("รอ collector");
  // Never echo raw server English into the Thai UI; use a stable, translated copy.
  return t("ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่");
}

function resultTone(message: string, ok: boolean): string {
  if (message.includes("awaiting collector")) return "info";
  return ok ? "ok" : "bad";
}

/** Fixture result for offline simulation: no network, but the same branches the real action has. */
function simulateTest(mode: string, key: string): TestResult {
  if (key.trim().length < KEY_MIN) {
    return { ok: false, message: "Key too short — minimum 16 characters" };
  }
  if (mode === "format") {
    return { ok: false, message: "Key format accepted — awaiting collector" };
  }
  return { ok: true, message: "Connection successful" };
}

/**
 * Per-source setup controls. `sourceId`, `setting` and `help` describe the row;
 * `canConfigure` gates controls that would throw when workspaces are unavailable,
 * `simulate` runs the offline fixture flow, and `pollRequest` is a scoped server
 * action that reads one browser-login request by id.
 */
export function IntegrationSetup({
  sourceId,
  setting,
  help,
  canConfigure = true,
  operational = true,
  simulate = false,
  showPermissionNote = true,
  pollRequest,
}: {
  sourceId: string;
  setting: IntegrationSettingView;
  help: SetupHelp | null;
  canConfigure?: boolean;
  operational?: boolean;
  simulate?: boolean;
  showPermissionNote?: boolean;
  pollRequest?: (requestId: string) => Promise<RequestSnapshot | null>;
}) {
  const t = useT();
  const tRef = useRef(t);
  tRef.current = t;
  const router = useRouter();
  const mode = help?.mode ?? "none";

  const [howOpen, setHowOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [key, setKey] = useState("");
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [request, setRequest] = useState<RequestSnapshot | null>(null);
  const [browserDialogOpen, setBrowserDialogOpen] = useState(false);
  const [browserPhase, setBrowserPhase] = useState<ProcessPhase>("working");
  const [browserError, setBrowserError] = useState<string | null>(null);
  const [optimisticEnabled, setOptimisticEnabled] = useState<boolean | null>(null);
  const [confirmedPulse, setConfirmedPulse] = useState(false);
  const confirmedPulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enabled = setting.enabled === true;
  const currentEnabled = optimisticEnabled ?? enabled;
  const busy = busyAction !== null;

  useEffect(() => {
    if (optimisticEnabled !== null && optimisticEnabled === enabled) {
      setOptimisticEnabled(null);
    }
  }, [enabled, optimisticEnabled]);

  useEffect(() => {
    return () => {
      if (confirmedPulseTimer.current) clearTimeout(confirmedPulseTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!browserDialogOpen || browserPhase !== "done") return;
    const timer = window.setTimeout(() => setBrowserDialogOpen(false), 900);
    return () => window.clearTimeout(timer);
  }, [browserDialogOpen, browserPhase]);

  // Poll a browser-login request by id until a terminal status, an unreadable
  // request, or the bounded attempt budget ends the wait.
  useEffect(() => {
    const id: string = requestId ?? "";
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let misses = 0;

    async function poll() {
      attempts += 1;
      let snapshot: RequestSnapshot | null = null;
      if (simulate) {
        snapshot =
          attempts < 2
            ? { status: "running", resultMessage: null }
            : { status: "done", resultMessage: "Browser session saved for this source." };
      } else if (pollRequest) {
        try {
          snapshot = await pollRequest(id);
        } catch {
          snapshot = null;
        }
      }
      if (cancelled) return;

      misses = snapshot ? 0 : misses + 1;
      if (snapshot) setRequest(snapshot);
      if (snapshot && (snapshot.status === "done" || snapshot.status === "failed")) {
        setRequestId(null);
        if (snapshot.status === "done") {
          setBrowserPhase("done");
          if (!simulate) router.refresh();
        } else {
          setBrowserError(
            snapshot.resultMessage
              ? resultCopy(snapshot.resultMessage, tRef.current)
              : tRef.current("เกิดข้อผิดพลาด กรุณาลองใหม่"),
          );
          setBrowserPhase("error");
        }
        return;
      }
      // Terminal instead of rescheduling forever on null snapshots / repeated errors.
      if (misses >= MAX_MISSES || attempts >= MAX_POLLS) {
        setRequest({ status: "failed", resultMessage: "REQUEST_STATUS_UNAVAILABLE" });
        setRequestId(null);
        setBrowserError(resultCopy("REQUEST_STATUS_UNAVAILABLE", tRef.current));
        setBrowserPhase("error");
        return;
      }
      timer = setTimeout(() => void poll(), simulate ? 900 : POLL_MS);
    }

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [requestId, simulate, pollRequest, router]);

  function startRequest() {
    setBusyAction("browser");
    setError(false);
    setRequest(null);
    setBrowserError(null);
    setBrowserPhase("working");
    setBrowserDialogOpen(true);
    void (async () => {
      try {
        const id = simulate ? "sim-req" : await requestOpenBrowser(sourceId);
        setRequestId(id);
      } catch {
        setError(true);
        setBrowserError(t("เกิดข้อผิดพลาด กรุณาลองใหม่"));
        setBrowserPhase("error");
      } finally {
        setBusyAction(null);
      }
    })();
  }

  async function onTest() {
    setBusyAction("test");
    setError(false);
    setResult(null);
    try {
      const value = simulate ? simulateTest(mode, key) : await requestTestConnection(sourceId, key);
      setResult(value);
    } catch {
      setError(true);
    } finally {
      setBusyAction(null);
    }
  }

  function pulseConfirmed() {
    setConfirmedPulse(true);
    if (confirmedPulseTimer.current) clearTimeout(confirmedPulseTimer.current);
    confirmedPulseTimer.current = setTimeout(() => {
      setConfirmedPulse(false);
      confirmedPulseTimer.current = null;
    }, 320);
  }

  async function onSave() {
    setBusyAction("save");
    setError(false);
    setResult(null);
    try {
      if (!simulate) await saveIntegrationKey(sourceId, key);
      setResult({ ok: true, message: "SAVED" });
      pulseConfirmed();
    } catch {
      setError(true);
    } finally {
      setBusyAction(null);
    }
  }

  async function onToggle() {
    if (simulate) return;
    const next = !currentEnabled;
    setOptimisticEnabled(next);
    setBusyAction("toggle");
    setError(false);
    try {
      await toggleSource(sourceId, next);
      pulseConfirmed();
    } catch {
      setOptimisticEnabled(null);
      setError(true);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="integration-setup">
      {!canConfigure && showPermissionNote ? (
        <p className="src-dim" role="note">
          {t("ต้องมีสิทธิ์จัดการแหล่งข่าวในพื้นที่ทำงานนี้")}
        </p>
      ) : null}

      {mode === "none" || mode === "browser" ? (
        <div className="setup-controls">
          <button
            type="button"
            role="switch"
            aria-checked={currentEnabled}
            aria-label={`${t("เปิดใช้งาน")} ${sourceId}`}
            className={`${currentEnabled ? "btn btn-primary setup-switch" : "btn btn-ghost setup-switch"}${
              confirmedPulse ? " is-confirmed" : ""
            }`}
            disabled={simulate || !canConfigure || !operational || busy}
            onClick={onToggle}
          >
            {busyAction === "toggle" ? (
              <>
                <Spinner />
                {t("กำลังดำเนินการ…")}
              </>
            ) : (
              t(currentEnabled ? "เปิดใช้งานแล้ว" : "เปิดใช้งาน")
            )}
          </button>
        </div>
      ) : null}
      {mode !== "none" ? (
        <div className="setup-open">
          <button
            type="button"
            className="btn btn-ghost setup-open-toggle"
            aria-label={`${t("ตั้งค่าช่องทาง")} ${sourceId}`}
            disabled={!operational}
            aria-expanded={setupOpen}
            aria-controls={`setup-panel-${sourceId}`}
            onClick={() => setSetupOpen((open) => !open)}
          >
            {setupOpen ? t("ซ่อนการตั้งค่า") : t("ตั้งค่าช่องทาง")}
          </button>
          <div className="setup-panel" id={`setup-panel-${sourceId}`} hidden={!setupOpen}>
            {help ? (
              <div className="setup-how">
                <button
                  type="button"
                  className="btn btn-ghost setup-how-toggle"
                  aria-expanded={howOpen}
                  aria-controls={`setup-how-${sourceId}`}
                  onClick={() => setHowOpen((open) => !open)}
                >
                  {t(howOpen ? "ซ่อนวิธีตั้งค่า" : "วิธีตั้งค่า")} ({help.steps.length})
                </button>
                <div className="setup-how-body" id={`setup-how-${sourceId}`} hidden={!howOpen}>
                  <ol>
                    {help.steps.map((step) => (
                      <li key={step}>{t(step)}</li>
                    ))}
                  </ol>
                  <a
                    href={simulate ? undefined : help.providerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("เปิดเว็บ provider")}
                  </a>
                </div>
              </div>
            ) : null}
            {mode === "api" || mode === "format" ? (
              <div className="setup-controls">
                <label htmlFor={`key-${sourceId}`}>{t("คีย์ API")}</label>
                <input
                  id={`key-${sourceId}`}
                  type="password"
                  value={key}
                  onChange={(event) => {
                    setKey(event.target.value);
                    setError(false);
                  }}
                  disabled={simulate || !canConfigure || busy}
                  autoComplete="off"
                  placeholder={setting.keyHint ? `•••• ${setting.keyHint}` : undefined}
                />
                {setting.keyHint ? (
                  <span className="src-dim">
                    {t("บันทึกแล้ว")}: {setting.keyHint}
                  </span>
                ) : null}
                <div className="setup-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!canConfigure || !operational || busy || !key.trim()}
                    onClick={onTest}
                  >
                    {busyAction === "test" ? (
                      <>
                        <Spinner />
                        {t("กำลังทดสอบ…")}
                      </>
                    ) : (
                      t("ทดสอบการเชื่อมต่อ")
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!canConfigure || !operational || busy || !key.trim()}
                    onClick={onSave}
                  >
                    {busyAction === "save" ? (
                      <>
                        <Spinner />
                        {t("กำลังบันทึก…")}
                      </>
                    ) : (
                      t("บันทึก")
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            {mode === "browser" ? (
              <div className="setup-controls">
                <div className="setup-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!canConfigure || !operational || busy || Boolean(requestId)}
                    onClick={startRequest}
                  >
                    {busyAction === "browser" ? <Spinner /> : null}
                    {t("เปิด browser เพื่อเข้าสู่ระบบ")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!canConfigure || !operational || busy || Boolean(requestId)}
                    onClick={startRequest}
                  >
                    {t("เข้าสู่ระบบอีกครั้งเพื่อทดสอบ session")}
                  </button>
                </div>
                <p className="src-dim setup-hint">
                  {t("การทดสอบ session จะเปิด browser ให้เข้าสู่ระบบอีกครั้ง")}
                </p>
                {request ? (
                  <p
                    className={`setup-result setup-result-${request.status === "failed" ? "bad" : "ok"}`}
                    role="status"
                  >
                    {request.resultMessage
                      ? resultCopy(request.resultMessage, t)
                      : t("กำลังรอ worker")}
                  </p>
                ) : requestId ? (
                  <p className="setup-result setup-result-info" role="status">
                    {t("กำลังรอ worker")}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {result ? (
        <p
          className={`setup-result setup-result-${resultTone(result.message, result.ok)}`}
          role="status"
        >
          {resultCopy(result.message, t)}
        </p>
      ) : null}

      {error ? (
        <p className="setup-result setup-result-bad" role="alert">
          {t("เกิดข้อผิดพลาด กรุณาลองใหม่")}
        </p>
      ) : null}

      <ProcessDialog
        open={browserDialogOpen}
        phase={browserPhase}
        allowHideWhileWorking
        title={t("กำลังเข้าสู่ระบบผ่าน browser…")}
        workingTitle={t("กำลังเข้าสู่ระบบผ่าน browser…")}
        workingSubtitle={
          request?.status === "running"
            ? t("กำลังเปิด browser — เข้าสู่ระบบให้เสร็จแล้วปิดหน้าต่าง")
            : t("กำลังรอ worker")
        }
        errorText={browserError}
        onClose={() => setBrowserDialogOpen(false)}
        onRetry={startRequest}
      />
    </div>
  );
}
