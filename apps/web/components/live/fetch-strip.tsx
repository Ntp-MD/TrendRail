"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useActionState, useCallback, useEffect, useRef, useState } from "react";

import { enqueueFetch, type FetchFailure } from "@/app/live/actions";
import { T, useLang, useT } from "@/components/i18n/language-provider";
import { SearchPendingOverlay } from "@/components/live/search-pending-overlay";
import { type FetchSource, SOURCE_PIPELINE_NOTE, sourceLabel } from "@/lib/data/sources";
import { trTemplate } from "@/lib/i18n";
import {
  formatRecentAge,
  type RecentSearch,
  readRecentSearches,
  recordRecentSearch,
} from "@/lib/recent-searches";
import type { Profile } from "@/lib/types";

import { SourceIcon } from "./source-icon";

export function FetchStrip({
  sources,
  profiles = [],
  enabled = true,
  preview = false,
  devices = [],
  deviceAgentEnabled = false,
}: {
  sources: FetchSource[];
  profiles?: Profile[];
  enabled?: boolean;
  preview?: boolean;
  deviceAgentEnabled?: boolean;
  /** Paired devices with the assigned device's own heartbeat state, when known. */
  devices?: Array<{
    id: string;
    label: string;
    online?: boolean;
    paused?: boolean;
    revoked?: boolean;
  }>;
}) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [result, submitAction, pending] = useActionState(enqueueFetch, null);
  const failure = result && "field" in result ? result : null;
  const [submission, setSubmission] = useState<{ title: string; sources: string[] } | null>(null);
  const receiptInput = useRef<HTMLInputElement>(null);
  const openQueuedJob = useCallback(
    (id: number) => {
      setSubmission(null);
      router.push(`/live?job=${id}`, { scroll: false });
    },
    [router],
  );
  const [dismissed, setDismissed] = useState<FetchFailure | null>(null);
  const error = failure !== dismissed ? failure : null;
  const formRef = useRef<HTMLFormElement>(null);
  const [keyword, setKeyword] = useState("");
  const [profileId, setProfileId] = useState("");
  const [target, setTarget] = useState("server");
  const [mode, setMode] = useState("public");
  const [fresh, setFresh] = useState("30");
  const activeProfile =
    !keyword.trim() && profiles.find((profile) => String(profile.id ?? profile.name) === profileId);
  useEffect(() => {
    if (!failure) return;
    const form = formRef.current;
    const field =
      form?.querySelector<HTMLElement>(`[data-field="${failure.field}"]:not(:disabled)`) ??
      form?.querySelector<HTMLElement>('[data-field="executionTarget"], [data-field="submit"]');
    field?.focus();
  }, [failure]);

  function fieldProps(field: FetchFailure["field"]) {
    return {
      "data-field": field,
      "aria-invalid": error?.field === field || undefined,
      "aria-describedby": error?.field === field ? "fetch-error" : undefined,
    };
  }
  function fieldError(field: FetchFailure["field"]) {
    return error?.field === field ? (
      <p id="fetch-error" className="status err" role="alert">
        {t(error.message)}
      </p>
    ) : null;
  }
  const [sourceChoices, setSourceChoices] = useState<Record<string, boolean>>({});
  const availableSources =
    target === "device" ? sources : sources.filter((source) => source.runMode === "inline");
  const selectedCount = availableSources.filter(
    (source) => sourceChoices[source.key] ?? source.defaultChecked,
  ).length;
  const [recents, setRecents] = useState<RecentSearch[]>([]);
  useEffect(() => {
    if (!preview) setRecents(readRecentSearches());
  }, [preview]);
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? "");
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const keywordRef = useRef<HTMLInputElement>(null);
  const selectedDevice = devices.find((device) => device.id === deviceId) ?? null;

  function deviceStateLabel(device: (typeof devices)[number]): string {
    if (device.revoked) return t("เพิกถอนแล้ว");
    if (device.paused) return t("หยุดชั่วคราว");
    if (device.online === true) return t("ออนไลน์");
    if (device.online === false) return t("ออฟไลน์");
    return "";
  }

  /** Display-only state; the server still validates scope and target at submit time. */
  function deviceModeHint(): string {
    const stayAwake = t("คอมพิวเตอร์ต้องเปิดอยู่และเชื่อมต่ออินเทอร์เน็ตจนกว่าค้นหาจะเสร็จ");
    if (!devices.length) return t("ยังไม่มีอุปกรณ์ที่จับคู่ — จับคู่ก่อนหรือเลือกเซิร์ฟเวอร์");
    if (!selectedDevice) return t("เลือกอุปกรณ์ก่อนค้นหา");
    if (selectedDevice.revoked) return t("อุปกรณ์ที่เลือกถูกเพิกถอนแล้ว — เลือกเครื่องอื่น");
    if (selectedDevice.paused) {
      return `${t("อุปกรณ์ที่เลือกหยุดชั่วคราว — กดทำงานต่อใน Settings ก่อนค้นหา")} ${stayAwake}`;
    }
    if (selectedDevice.online === false) {
      return `${t("อุปกรณ์ที่เลือกออฟไลน์อยู่ — งานจะรอในคิวจนกว่าจะเปิดเครื่อง")} ${stayAwake}`;
    }
    if (selectedDevice.online === undefined) return `${t("งานจะรันบนอุปกรณ์ที่เลือก")} ${stayAwake}`;
    return `${t("อุปกรณ์ที่เลือกออนไลน์อยู่ พร้อมรับงาน")} ${stayAwake}`;
  }

  function fillRecent(keyword: string) {
    if (detailsRef.current) detailsRef.current.open = false;
    if (keywordRef.current) {
      setKeyword(keyword);
      setDismissed(failure);
      keywordRef.current.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (preview || pending) {
      event.preventDefault();
      return;
    }
    if (receiptInput.current) receiptInput.current.value = "1";
    const form = new FormData(event.currentTarget);
    setSubmission({
      title: activeProfile ? activeProfile.name : keyword.trim(),
      sources: activeProfile ? (activeProfile.sources ?? []) : form.getAll("src").map(String),
    });
    setRecents(recordRecentSearch(String(form.get("q") ?? "")));
  }

  if (!enabled && !preview) {
    return (
      <div className="status">
        <T th="โหมดอ่านอย่างเดียว — ปุ่มค้นหาและแก้ไขถูกปิดไว้" />
      </div>
    );
  }

  return (
    <div className="fetch-strip" id="search-now">
      <div className="fetch-heading">
        <h3>
          <T th="เก็บข้อมูล" />
        </h3>
        {deviceAgentEnabled ? (
          <Link className="btn btn-ghost" href="/join/device">
            <T th="เชื่อมต่อคอมพิวเตอร์" />
          </Link>
        ) : (
          <span>
            <T th="เริ่มค้นหาด้วยตนเอง" />
          </span>
        )}
      </div>
      <form
        ref={formRef}
        className="fetch-main"
        action={preview ? undefined : submitAction}
        onSubmit={handleSubmit}
        onReset={(event) => event.preventDefault()}
        onChange={() => setDismissed(failure)}
      >
        <input ref={receiptInput} type="hidden" name="receipt" defaultValue="" />
        {submission && (pending || (result && "jobId" in result)) ? (
          <SearchPendingOverlay
            title={submission.title}
            sources={submission.sources}
            jobId={!pending && result && "jobId" in result ? result.jobId : null}
            onFinish={openQueuedJob}
          />
        ) : null}
        <div className="field">
          <label htmlFor="profileSel">
            <T th="ลูกค้า / โปรไฟล์" />
          </label>
          <select
            id="profileSel"
            name="profile"
            value={profileId}
            onChange={(e) => setProfileId(e.target.value)}
          >
            <option value="">
              <T th="Keyword ใหม่" />
            </option>
            {profiles.map((profile) => (
              <option key={profile.id ?? profile.name} value={profile.id ?? profile.name}>
                {profile.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="q">
            <T th="คีย์เวิร์ด" />
          </label>
          <input
            {...fieldProps("q")}
            type="text"
            id="q"
            name="q"
            placeholder="Keyword…"
            ref={keywordRef}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          {fieldError("q")}
          {preview || recents.length === 0 ? null : (
            <details ref={detailsRef} className="recent-pop" aria-label="Recent searches">
              <summary>
                <span>
                  <T th="ค้นหาล่าสุด" />
                </span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l2.5 2" />
                </svg>
              </summary>
              <div className="recent-list">
                {recents.map((row) => (
                  <button
                    type="button"
                    key={`${row.keyword}|${row.at}`}
                    className="recent-item"
                    onClick={() => fillRecent(row.keyword)}
                  >
                    <span className="recent-kw">{row.keyword}</span>
                    <span className="recent-age">{formatRecentAge(row.at)}</span>
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
        <div className="field">
          <span className="field-label">
            <T th="แหล่งข่าว" />
          </span>
          {activeProfile ? (
            <div className="profile-source-list">
              <small>{t("ใช้แหล่งข่าวของโปรไฟล์")}</small>
              <span>{activeProfile.sources?.map(sourceLabel).join(", ") || t("ไม่ระบุ")}</span>
            </div>
          ) : (
            <details className="src-pop">
              <summary {...fieldProps("sources")}>
                <span className="inline-nowrap">
                  {trTemplate(lang, "เลือกแล้ว {count} ช่องทาง", { count: String(selectedCount) })}
                </span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              {/* biome-ignore lint/a11y/useSemanticElements: styled grouping div; fieldset would change layout */}
              <div className="src-picker" role="group" aria-label={t("เลือกช่องทาง")}>
                {availableSources.map((source) => (
                  <label className="src-option" key={source.key}>
                    <input
                      type="checkbox"
                      name="src"
                      value={source.key}
                      checked={sourceChoices[source.key] ?? source.defaultChecked}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setSourceChoices((choices) => ({ ...choices, [source.key]: checked }));
                      }}
                    />
                    <SourceIcon source={source.key} />
                    <span className="src-main">
                      <span className="src-name">{source.label}</span>
                      <span className="src-detail">{t(source.detail)}</span>
                    </span>
                  </label>
                ))}
                <p className="src-note">
                  <T
                    th={availableSources.length ? SOURCE_PIPELINE_NOTE : "ยังไม่มีแหล่งข่าวที่พร้อมค้นหา"}
                  />{" "}
                  <Link href="/live/sources">
                    <T th="จัดการแหล่งข่าว" />
                  </Link>
                </p>
              </div>
            </details>
          )}
          {fieldError("sources")}
        </div>
        <div className="field">
          <label htmlFor="fetchMode">
            <T th="โหมด" />
          </label>
          <select
            id="fetchMode"
            name="mode"
            value={target === "device" ? mode : "public"}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="public">
              <T th="เว็บสาธารณะ" />
            </option>
            {target === "device" && (
              <option value="session">
                <T th="บัญชีที่ล็อกอิน" />
              </option>
            )}
          </select>
        </div>
        {deviceAgentEnabled ? (
          <>
            <div className="field">
              <label htmlFor="executionTarget">
                <T th="ตำแหน่งที่รัน" />
              </label>
              <select
                {...fieldProps("executionTarget")}
                id="executionTarget"
                name="executionTarget"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value="server">
                  <T th="รันบนเซิร์ฟเวอร์" />
                </option>
                <option value="device">
                  <T th="รันบนอุปกรณ์ของฉัน" />
                </option>
              </select>
              {fieldError("executionTarget")}
            </div>
            <div className="field">
              <label htmlFor="deviceId">
                <T th="เลือกอุปกรณ์" />
              </label>
              <select
                {...fieldProps("deviceId")}
                id="deviceId"
                name="deviceId"
                value={deviceId}
                onChange={(event) => setDeviceId(event.target.value)}
                disabled={target !== "device" || devices.length === 0}
              >
                {devices.length === 0 ? <option value="">{t("ยังไม่มีอุปกรณ์ที่จับคู่")}</option> : null}
                {devices.map((device) => {
                  const state = deviceStateLabel(device);
                  return (
                    <option key={device.id} value={device.id}>
                      {state ? `${device.label} · ${state}` : device.label}
                    </option>
                  );
                })}
              </select>
              {fieldError("deviceId")}
            </div>
            {target === "device" ? (
              <>
                <p className="src-detail src-note" role="status" aria-live="polite">
                  {deviceModeHint()}
                </p>
                {selectedDevice?.paused ||
                selectedDevice?.revoked ||
                selectedDevice?.online === false ? (
                  <p className="src-detail src-note">
                    <Link href="/live/settings?section=devices">
                      <T th="จัดการอุปกรณ์ที่จับคู่แล้วใน Settings" />
                    </Link>
                  </p>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
        <div className="field">
          <label htmlFor="freshDays">
            <T th="ช่วงข้อมูล" />
          </label>
          <select
            id="freshDays"
            name="fresh"
            value={fresh}
            onChange={(e) => setFresh(e.target.value)}
          >
            <option value="1">
              <T th="1 วัน" />
            </option>
            <option value="3">
              <T th="3 วัน" />
            </option>
            <option value="7">
              <T th="7 วัน" />
            </option>
            <option value="15">
              <T th="15 วัน" />
            </option>
            <option value="30">
              <T th="30 วัน" />
            </option>
            <option value="0">
              <T th="ทั้งหมด" />
            </option>
          </select>
        </div>
        <button
          {...fieldProps("submit")}
          className="btn btn-ghost fetch-btn"
          type="submit"
          disabled={!enabled || pending || (!activeProfile && availableSources.length === 0)}
        >
          <T th="ค้นหาตอนนี้" />
        </button>
        {fieldError("submit")}
        {!deviceAgentEnabled && (fieldError("deviceId") || fieldError("executionTarget"))}
      </form>
      <div className="status" role="status" aria-live="polite">
        {preview ? (
          <T th="ข้อมูลตัวอย่าง — ปิดการค้นหาจริงในโหมดตัวอย่าง" />
        ) : (
          <T th="ค้นหาเพื่อเก็บข้อมูลตามคีย์เวิร์ดและช่องทางที่เลือก" />
        )}
      </div>
    </div>
  );
}
