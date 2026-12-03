"use client";

import { type FormEvent, useId, useRef, useState } from "react";
import { formatBangkokTimestamp, formatThb } from "@/lib/monitor/preview-model";

const STATUS_LABELS = {
  running: [
    "กำลังตรวจ รอสักครู่แล้วกดดูผลอีกครั้ง",
    "A check is running. Wait a moment, then check for the result.",
  ],
  baseline: ["บันทึกราคาเริ่มต้นแล้ว", "First price recorded"],
  changed: ["ราคาของรายการเปลี่ยน", "Offer price changed"],
  unchanged: ["ราคาของรายการยังเท่าเดิม", "Offer price unchanged"],
  failed: ["ตรวจไม่สำเร็จ ลองใหม่อีกครั้ง", "Check failed. Try again."],
  ambiguous: [
    "พบหลายราคาที่ตรงกับรายการนี้ ลองระบุชื่อให้เจาะจงขึ้น",
    "Multiple prices matched. Try a more specific offer name.",
  ],
  unsupported: [
    "หน้านี้ต้องใช้ JavaScript หรือจำกัดการเข้าถึง ลองใช้หน้าสาธารณะอื่น",
    "This page requires JavaScript or restricts access. Try another public page.",
  ],
  read_failed: [
    "อ่านหน้าเว็บไม่สำเร็จ ตรวจสอบ URL แล้วลองใหม่",
    "Could not read the page. Verify the URL and try again.",
  ],
  field_not_found: [
    "ไม่พบราคาของรายการนี้ ตรวจสอบชื่อรายการหรือ URL",
    "No price found for this offer. Verify the offer name or URL.",
  ],
} as const;

type Observation = { value: number; excerpt: string; checkedAt: string; url: string };
export type CheckResult = {
  status: keyof typeof STATUS_LABELS;
  runId?: string;
  scheduled?: boolean;
  observation?: Observation | null;
  previous?: Observation | null;
};
export type PilotTarget = {
  id: string;
  competitorId: string;
  url: string;
  offerLabel: string;
  dailyCheckEnabled?: boolean;
  latest?: CheckResult | null;
};
export type SaveInput = Pick<PilotTarget, "competitorId" | "url" | "offerLabel">;

function Evidence({
  observation,
  th,
  sourceLinks,
}: {
  observation: Observation;
  th: boolean;
  sourceLinks: boolean;
}) {
  const { url, value, excerpt, checkedAt } = observation;
  return (
    <div className="stack">
      <p className="cluster">
        <strong>{formatThb(value)}</strong>
        <time dateTime={checkedAt}>{formatBangkokTimestamp(checkedAt, th ? "th" : "en")}</time>
        {sourceLinks && /^https?:\/\//i.test(url) ? (
          <a href={url} target="_blank" rel="noreferrer">
            {th ? "เปิดแหล่งข้อมูล" : "Open source page"}
          </a>
        ) : (
          <span>{url}</span>
        )}
      </p>
      {excerpt && <blockquote className="monitor-quote">{excerpt}</blockquote>}
    </div>
  );
}

export function CompetitorUrlPanel({
  competitors,
  initialTargets,
  th,
  sourceLinks = true,
  example,
  save,
  check,
  readResult,
  setDailyCheck,
  scheduleAvailable = true,
}: {
  competitors: { id: string; name: string }[];
  initialTargets: PilotTarget[];
  th: boolean;
  sourceLinks?: boolean;
  example?: Pick<SaveInput, "url" | "offerLabel">;
  save?: (input: SaveInput) => Promise<{ targetId: string }>;
  check?: (id: string, idempotencyKey: string) => Promise<CheckResult>;
  readResult?: (id: string, runId: string) => Promise<CheckResult>;
  setDailyCheck?: (id: string, enabled: boolean) => Promise<{ enabled: boolean }>;
  scheduleAvailable?: boolean;
}) {
  const id = useId();
  const label = (thai: string, english: string) => (th ? thai : english);
  const [targets, setTargets] = useState(initialTargets);
  const [selectedId, setSelectedId] = useState(initialTargets[0]?.id ?? "");
  const [pending, setPending] = useState<"save" | "check" | "schedule" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);
  const requestKeys = useRef(new Map<string, string>());
  const target = targets.find((entry) => entry.id === selectedId);
  const result = target?.latest;
  const editable = Boolean(save && check);
  const successful = result?.observation ?? result?.previous;
  const canReadRunning = Boolean(result?.runId && readResult);

  async function saveTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save || inFlight.current) return;
    const form = new FormData(event.currentTarget);
    const input = {
      competitorId: String(form.get("competitorId") ?? ""),
      url: String(form.get("url") ?? "").trim(),
      offerLabel: String(form.get("offerLabel") ?? "").trim(),
    };
    inFlight.current = true;
    setPending("save");
    setError("");
    setSaved(false);
    try {
      const { targetId } = await save(input);
      setTargets((entries) =>
        entries.some((entry) => entry.id === targetId)
          ? entries
          : [...entries, { ...input, id: targetId }],
      );
      setSelectedId(targetId);
      setSaved(true);
    } catch {
      setError(
        label(
          "บันทึกไม่สำเร็จ ตรวจสอบ URL และชื่อรายการแล้วลองใหม่",
          "Could not save. Check the URL and offer name, then try again.",
        ),
      );
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  async function checkTarget() {
    if (!target || !check || inFlight.current) return;
    inFlight.current = true;
    setPending("check");
    setError("");
    setSaved(false);
    try {
      let next: CheckResult;
      if (result?.status === "running" && result.runId && readResult) {
        next = await readResult(target.id, result.runId);
      } else {
        const key = requestKeys.current.get(target.id) ?? crypto.randomUUID();
        requestKeys.current.set(target.id, key);
        next = await check(target.id, key);
      }
      if (next.status !== "running") requestKeys.current.delete(target.id);
      setTargets((entries) =>
        entries.map((entry) =>
          entry.id === target.id
            ? {
                ...entry,
                latest: {
                  ...next,
                  previous: next.previous ?? (next.observation ? null : successful),
                },
              }
            : entry,
        ),
      );
    } catch {
      setError(
        label(
          "ไม่ได้รับผลตรวจ กดลองอีกครั้งเพื่อดูผลเดิม",
          "Could not get the result. Retry to recover the same check.",
        ),
      );
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  async function toggleDailyCheck() {
    if (!target || !setDailyCheck || inFlight.current) return;
    inFlight.current = true;
    setPending("schedule");
    setError("");
    try {
      const { enabled } = await setDailyCheck(target.id, !target.dailyCheckEnabled);
      setTargets((entries) =>
        entries.map((entry) =>
          entry.id === target.id ? { ...entry, dailyCheckEnabled: enabled } : entry,
        ),
      );
    } catch {
      setError(label("บันทึกการตรวจอัตโนมัติไม่สำเร็จ", "Could not save automatic check settings."));
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  return (
    <section className="card card-section stack" aria-labelledby={id}>
      <h3 id={id}>{label("เช็กราคาคู่แข่งจาก URL", "Check a competitor price by URL")}</h3>
      {!editable && (
        <p>
          {label(
            "ดูผลตรวจได้ บทบาทนี้บันทึก URL หรือเริ่มตรวจไม่ได้",
            "You can view results. Your role cannot save URLs or start checks.",
          )}
        </p>
      )}
      {targets.length > 0 && (
        <label className="field-stack">
          <span className="field-label">{label("รายการที่ติดตาม", "Tracked offer")}</span>
          <select
            value={selectedId}
            disabled={Boolean(pending)}
            onChange={(event) => {
              setSelectedId(event.currentTarget.value);
              setError("");
              setSaved(false);
            }}
          >
            {targets.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {competitors.find((competitor) => competitor.id === entry.competitorId)?.name} ·{" "}
                {entry.offerLabel}
              </option>
            ))}
            {editable && <option value="">{label("เพิ่มรายการ", "Add an offer")}</option>}
          </select>
        </label>
      )}
      {editable && !target && (
        <form className="stack" onSubmit={saveTarget}>
          <p>
            {label(
              "เริ่มจากหนึ่งรายการที่ต้องการติดตาม ใช้หน้าที่แสดงชื่อและราคา",
              "Start with one offer you want to track. Use a page that shows its name and price.",
            )}
          </p>
          <fieldset className="fieldset-stack" disabled={Boolean(pending)}>
            <label className="field-stack">
              <span className="field-label">{label("คู่แข่งที่ยืนยันแล้ว", "Confirmed competitor")}</span>
              <select name="competitorId" required>
                {competitors.map((competitor) => (
                  <option key={competitor.id} value={competitor.id}>
                    {competitor.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-stack">
              <span className="field-label">
                {label("URL หน้าสาธารณะที่แสดงราคา", "Public page URL with the price")}
              </span>
              <input name="url" type="url" defaultValue={example?.url} required />
            </label>
            <label className="field-stack">
              <span className="field-label">
                {label("ชื่อรายการตามที่แสดงบนหน้า", "Offer name as shown on the page")}
              </span>
              <input
                name="offerLabel"
                type="text"
                maxLength={120}
                defaultValue={example?.offerLabel}
                required
              />
            </label>
            <div className="action-row">
              <button type="submit" className="btn btn-primary">
                {pending === "save"
                  ? label("กำลังบันทึก…", "Saving…")
                  : label("บันทึกรายการ", "Save offer")}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      <p role="status" className={error ? "notice" : undefined}>
        {error ||
          (pending === "check" && label("กำลังเปิดหน้าราคาเพื่อเช็กผล", "Reading the price page")) ||
          (result && STATUS_LABELS[result.status][th ? 0 : 1]) ||
          (saved && label("บันทึกรายการแล้ว", "Offer saved")) ||
          (target &&
            (editable
              ? label("กดเช็กตอนนี้เพื่อบันทึกราคาแรก", "Choose Check now to record the first price.")
              : label("ยังไม่มีผลตรวจ", "No check result yet"))) ||
          (!editable && label("ยังไม่มีรายการที่ติดตาม", "No tracked offers yet")) ||
          null}
      </p>
      {result?.scheduled && <p>{label("ตรวจอัตโนมัติ", "Automatic check")}</p>}
      {successful && (
        <div className="stack">
          <h4>
            {result?.observation
              ? label("ราคาที่พบ", "Price found")
              : label("ราคาล่าสุดที่อ่านได้", "Last successfully read price")}
          </h4>
          <Evidence observation={successful} th={th} sourceLinks={sourceLinks} />
        </div>
      )}
      {result?.status === "changed" && result.previous && (
        <div className="stack">
          <h4>{label("ราคาก่อนหน้า", "Previous price")}</h4>
          <Evidence observation={result.previous} th={th} sourceLinks={sourceLinks} />
        </div>
      )}
      {target && editable && (
        <div className="action-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(pending) || (result?.status === "running" && !canReadRunning)}
            onClick={checkTarget}
          >
            {pending === "check"
              ? label("กำลังเช็ก…", "Checking…")
              : result?.status === "running"
                ? label("ดูผลตรวจ", "Get check result")
                : label("เช็กตอนนี้", "Check now")}
          </button>
          {setDailyCheck && (target.dailyCheckEnabled || (scheduleAvailable && successful)) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={Boolean(pending)}
              onClick={toggleDailyCheck}
            >
              {target.dailyCheckEnabled
                ? label("พักตรวจอัตโนมัติ", "Pause automatic checks")
                : label("เปิดตรวจอัตโนมัติ", "Enable automatic checks")}
            </button>
          )}
        </div>
      )}
      {target && target.dailyCheckEnabled !== undefined && (
        <p role="status">
          {target.dailyCheckEnabled
            ? label(
                "เปิดตรวจอัตโนมัติ คิวเริ่ม 09:00–10:00 น. เวลาไทย ตรวจได้รวม 4 รายการต่อวันทุก workspace",
                "Automatic checks on. The queue starts 09:00–10:00 Bangkok time and covers four offers per day across all workspaces.",
              )
            : label("ปิดตรวจอัตโนมัติ", "Automatic checks off")}
        </p>
      )}
      {target && !scheduleAvailable && (
        <p>{label("ระบบพักการตรวจอัตโนมัติอยู่", "Automatic checks are currently paused.")}</p>
      )}
    </section>
  );
}
