"use client";

import { useEffect, useRef, useState } from "react";

import {
  requestOpenBrowser,
  requestTestConnection,
  saveIntegrationKey,
  toggleSource,
} from "@/app/live/(shell)/sources/actions";
import { useT } from "@/components/i18n/language-provider";
import type { IntegrationSettingView } from "@/lib/integrations/settings";
import type { SetupHelp } from "@/lib/integrations/source-help";

type RequestSnapshot = { status: string; resultMessage: string | null };
type TestResult = { ok: boolean; message: string };

const KEY_MIN = 16;
const POLL_MS = 2_500;

/** Short English literals from the action are rendered as Thai source copy through `t`. */
const RESULT_COPY: Record<string, string> = {
  "Connection successful": "เชื่อมต่อสำเร็จ",
  "Key too short — minimum 16 characters": "คีย์สั้นเกินไป — ต้องมีอย่างน้อย 16 ตัวอักษร",
  "Key format accepted — awaiting collector": "รูปแบบคีย์ใช้ได้ — รอ collector",
  "No test endpoint configured for this source": "ไม่มี endpoint สำหรับทดสอบแหล่งนี้",
  "Connection check failed": "ตรวจสอบการเชื่อมต่อไม่สำเร็จ",
  "No connection test for this source": "ไม่มีการทดสอบการเชื่อมต่อสำหรับแหล่งนี้",
};

/** Translate an action result; unknown text falls back to the server message verbatim. */
function resultCopy(message: string, t: (thai: string) => string): string {
  if (message === "SAVED") return t("บันทึกแล้ว");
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
  return message;
}

function resultTone(message: string, ok: boolean): string {
  if (message.includes("awaiting collector")) return "info";
  return ok ? "ok" : "bad";
}

/** Fixture result for mockup: no network, but the same branches the real action has. */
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
 * `simulate` keeps the mockup on fixtures, and `pollRequest` is a scoped server
 * action that reads one browser-login request by id.
 */
export function IntegrationSetup({
  sourceId,
  setting,
  help,
  canConfigure = true,
  simulate = false,
  pollRequest,
}: {
  sourceId: string;
  setting: IntegrationSettingView;
  help: SetupHelp | null;
  canConfigure?: boolean;
  simulate?: boolean;
  pollRequest?: (requestId: string) => Promise<RequestSnapshot | null>;
}) {
  const t = useT();
  const mode = help?.mode ?? "none";

  const [howOpen, setHowOpen] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [request, setRequest] = useState<RequestSnapshot | null>(null);
  const [enabled, setEnabled] = useState(setting.enabled);
  const simTick = useRef(0);

  // Poll a browser-login request by id until the worker reports a terminal status.
  useEffect(() => {
    const id: string = requestId ?? "";
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      let snapshot: RequestSnapshot | null;
      if (simulate) {
        simTick.current += 1;
        snapshot =
          simTick.current < 2
            ? { status: "running", resultMessage: null }
            : { status: "done", resultMessage: "Browser session saved for this source." };
      } else if (pollRequest) {
        try {
          snapshot = await pollRequest(id);
        } catch {
          snapshot = null;
        }
      } else {
        snapshot = null;
      }
      if (cancelled) return;
      setRequest(snapshot);
      if (snapshot && (snapshot.status === "done" || snapshot.status === "failed")) {
        setRequestId(null);
        return;
      }
      timer = setTimeout(() => void poll(), simulate ? 900 : POLL_MS);
    }

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [requestId, simulate, pollRequest]);

  function startRequest() {
    setBusy(true);
    setError(false);
    setRequest(null);
    simTick.current = 0;
    void (async () => {
      try {
        const id = simulate ? "sim-req" : await requestOpenBrowser(sourceId);
        setRequestId(id);
      } catch {
        setError(true);
      } finally {
        setBusy(false);
      }
    })();
  }

  async function onTest() {
    setBusy(true);
    setError(false);
    setResult(null);
    try {
      const value = simulate ? simulateTest(mode, key) : await requestTestConnection(sourceId, key);
      setResult(value);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    setBusy(true);
    setError(false);
    setResult(null);
    try {
      if (!simulate) await saveIntegrationKey(sourceId, key);
      setResult({ ok: true, message: "SAVED" });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onToggle() {
    const next = !enabled;
    setEnabled(next);
    setError(false);
    try {
      if (!simulate) await toggleSource(sourceId, next);
    } catch {
      setEnabled(!next);
      setError(true);
    }
  }

  return (
    <div className="integration-setup">
      {!canConfigure ? (
        <p className="src-dim" role="note">
          {t("ต้องเปิดใช้งาน workspace ก่อนตั้งค่าแหล่งนี้")}
        </p>
      ) : null}

      {help ? (
        <div className="setup-how">
          <button
            type="button"
            className="btn btn-ghost setup-how-toggle"
            aria-expanded={howOpen}
            aria-controls={`setup-how-${sourceId}`}
            onClick={() => setHowOpen((open) => !open)}
            disabled={!canConfigure}
          >
            {t("วิธีตั้งค่า")}
          </button>
          <div className="setup-how-body" id={`setup-how-${sourceId}`} hidden={!howOpen}>
            <ol>
              {help.steps.map((step) => (
                <li key={step}>{t(step)}</li>
              ))}
            </ol>
            <a href={help.providerUrl} target="_blank" rel="noopener noreferrer">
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
            disabled={!canConfigure || busy}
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
              disabled={!canConfigure || busy || !key.trim()}
              onClick={onTest}
            >
              {t("ทดสอบการเชื่อมต่อ")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canConfigure || busy || !key.trim()}
              onClick={onSave}
            >
              {t("บันทึก")}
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
              disabled={!canConfigure || busy}
              onClick={startRequest}
            >
              {t("เปิด browser เพื่อเข้าสู่ระบบ")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!canConfigure || busy}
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
              {request.resultMessage ? resultCopy(request.resultMessage, t) : t("กำลังรอ worker")}
            </p>
          ) : requestId ? (
            <p className="setup-result setup-result-info" role="status">
              {t("กำลังรอ worker")}
            </p>
          ) : null}
        </div>
      ) : null}

      {mode === "none" ? (
        <div className="setup-controls">
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            className="btn btn-ghost setup-switch"
            disabled={!canConfigure || busy}
            onClick={onToggle}
          >
            {t("เปิดใช้งาน")}
          </button>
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
    </div>
  );
}
