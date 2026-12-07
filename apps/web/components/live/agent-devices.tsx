import Link from "next/link";

import {
  revokeAgentDevice,
  setAgentDevicePaused,
} from "@/app/live/(shell)/settings/device-actions";
import { T } from "@/components/i18n/language-provider";
import { ConfirmForm } from "@/components/live/confirm-form";
import { SubmitButton } from "@/components/submit-button";
import type { AgentDevice } from "@/lib/agent/devices";
import { type DevicePhase, devicePhase } from "@/lib/data/jobs";
import { sourceLabel } from "@/lib/data/sources";
import { type Lang, tr, trTemplate } from "@/lib/i18n";

const PHASE_LABEL: Record<DevicePhase, string> = {
  revoked: "เพิกถอนแล้ว",
  paused: "หยุดชั่วคราว",
  online: "ออนไลน์",
  offline: "ออฟไลน์",
};

const PHASE_PILL: Record<DevicePhase, string> = {
  revoked: "pill-red",
  paused: "pill-yellow",
  online: "pill-green",
  offline: "pill-gray",
};

const READINESS_LABEL: Record<string, string> = {
  ready: "พร้อมใช้งาน",
  login_required: "ต้องเข้าสู่ระบบใหม่",
  challenge: "ต้องยืนยันจากแหล่งข่าว",
  unsupported: "ไม่รองรับบนอุปกรณ์นี้",
  unknown: "ยังไม่ทราบสถานะ",
};

const READINESS_PILL: Record<string, string> = {
  ready: "pill-green",
  login_required: "pill-yellow",
  challenge: "pill-yellow",
  unsupported: "pill-red",
  unknown: "pill-gray",
};

/**
 * Sanitized reason copy. Only known server reason codes are translated; anything else
 * falls back to a generic sentence instead of echoing the raw code.
 */
const REASON_LABEL: Record<string, string> = {
  session_expired: "เซสชันหมดอายุ",
  login_required: "ต้องเข้าสู่ระบบที่หน้าเว็บของแหล่งข่าว",
  login_wall: "ต้องเข้าสู่ระบบที่หน้าเว็บของแหล่งข่าว",
  challenge_detected: "แหล่งข่าวแสดงหน้าตรวจสอบ",
  unsupported_page: "หน้าเว็บของแหล่งข่าวเปลี่ยนไป",
  not_checked: "ยังไม่ได้ตรวจสอบ",
};

const PAIR_HELP = "ติดตั้งแอป TrendRail Agent บนคอมพิวเตอร์ แล้วกรอกรหัสจับคู่ 8 หลักเพื่อเชื่อมอุปกรณ์";

const DEVICE_AGENT_DISABLED_COPY = "การเก็บผ่านอุปกรณ์ถูกปิดไว้ชั่วคราว";

function formatWhen(iso: string | null, lang: Lang): string {
  if (!iso) return tr(lang, "ไม่เคยเห็นออนไลน์");
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return tr(lang, "ไม่ทราบเวลา");
  return parsed.toLocaleString(lang === "th" ? "th-TH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function reasonOf(reasonCode: string, lang: Lang): string {
  if (!reasonCode) return tr(lang, "ยังไม่ได้ตรวจสอบ");
  return tr(lang, REASON_LABEL[reasonCode] ?? "ยังไม่ได้ตรวจสอบ");
}

/**
 * Server-rendered device list: state, last seen, app version, per-device source readiness,
 * and pause/resume + revoke actions. The actions are server actions exported from the
 * settings route, so this client component never receives function props across the RSC
 * boundary; the server re-checks the verified session before writing.
 */
export function AgentDevices({
  devices,
  lang,
  enabled = true,
}: {
  devices: AgentDevice[];
  lang: Lang;
  enabled?: boolean;
}) {
  const now = Date.now();

  return (
    <section className="card agent-devices" id="devices" aria-label={tr(lang, "อุปกรณ์ที่จับคู่แล้ว")}>
      <div className="card-head">
        <h2>
          <T th="อุปกรณ์ที่จับคู่แล้ว" />
        </h2>
        <span className="chart-note">
          {devices.length} {tr(lang, "เครื่อง")}
        </span>
      </div>

      {!enabled ? (
        <p className="src-detail src-note">{tr(lang, DEVICE_AGENT_DISABLED_COPY)}</p>
      ) : null}

      {devices.length === 0 ? (
        <div className="empty">
          <p>
            <T th="ยังไม่ได้จับคู่อุปกรณ์" />
          </p>
          <p className="account-note">{tr(lang, PAIR_HELP)}</p>
          <p className="account-note">
            <Link href="/join/device">{tr(lang, "จับคู่อุปกรณ์ใหม่")}</Link>
          </p>
        </div>
      ) : (
        <div className="agent-device-list">
          {devices.map((device) => {
            const phase = devicePhase(device, now);
            return (
              <article
                className="set-row agent-device"
                key={device.id}
                data-phase={phase}
                aria-labelledby={`device-label-${device.id}`}
              >
                <header className="t">
                  <h3 id={`device-label-${device.id}`}>{device.label}</h3>
                  <span className={`pill ${PHASE_PILL[phase]}`}>
                    {tr(lang, PHASE_LABEL[phase])}
                  </span>
                  <dl className="settings-device-meta">
                    <div>
                      <dt>{tr(lang, "เห็นล่าสุด")}</dt>
                      <dd>{formatWhen(device.lastSeenAt, lang)}</dd>
                    </div>
                    <div>
                      <dt>{tr(lang, "เวอร์ชันแอป")}</dt>
                      <dd>{device.appVersion || tr(lang, "ไม่ทราบเวอร์ชัน")}</dd>
                    </div>
                  </dl>
                </header>

                <div className="agent-device-sources">
                  <span className="account-label">{tr(lang, "ความพร้อมของแหล่งข่าว")}</span>
                  {device.sources.length ? (
                    <ul className="queue-source-list">
                      {device.sources.map((source) => {
                        const readiness = READINESS_LABEL[source.state] ? source.state : "unknown";
                        return (
                          <li className="queue-source" key={source.source}>
                            <span className="queue-source-name">{sourceLabel(source.source)}</span>
                            <span className={`pill ${READINESS_PILL[readiness]}`}>
                              {tr(lang, READINESS_LABEL[readiness])}
                            </span>
                            <span className="queue-source-time">
                              {reasonOf(source.reasonCode, lang)}
                            </span>
                            {source.verifiedAt ? (
                              <span className="queue-source-time">
                                {trTemplate(lang, "ตรวจสอบล่าสุด {time}", {
                                  time: formatWhen(source.verifiedAt, lang),
                                })}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <span className="src-detail src-note">
                      {tr(lang, "ยังไม่มีข้อมูลความพร้อมของแหล่งข่าว")}
                    </span>
                  )}
                </div>

                {device.revoked ? (
                  enabled ? (
                    <p className="src-detail src-note">
                      {tr(lang, "อุปกรณ์นี้ถูกเพิกถอนแล้ว — จับคู่ใหม่เพื่อใช้งาน")}
                    </p>
                  ) : null
                ) : (
                  <div className="row-actions">
                    {enabled ? (
                      <form action={setAgentDevicePaused}>
                        <input type="hidden" name="id" value={device.id} />
                        <input type="hidden" name="paused" value={device.paused ? "0" : "1"} />
                        <SubmitButton className="mini-btn" pendingTh="กำลังดำเนินการ…">
                          {device.paused ? tr(lang, "ทำงานต่อ") : tr(lang, "หยุดรับงานชั่วคราว")}
                        </SubmitButton>
                      </form>
                    ) : null}
                    <ConfirmForm
                      action={revokeAgentDevice}
                      title={tr(lang, "เพิกถอนอุปกรณ์")}
                      message={tr(lang, "อุปกรณ์นี้จะหยุดรับงานทันทีและต้องจับคู่ใหม่หากต้องการใช้งานอีกครั้ง")}
                      confirmLabel={tr(lang, "เพิกถอน")}
                    >
                      <input type="hidden" name="id" value={device.id} />
                      <button className="mini-btn danger" type="submit">
                        {tr(lang, "เพิกถอน")}
                      </button>
                    </ConfirmForm>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {enabled && devices.length ? (
        <p className="src-detail src-note">
          {tr(lang, PAIR_HELP)} <Link href="/join/device">{tr(lang, "จับคู่อุปกรณ์ใหม่")}</Link>
        </p>
      ) : null}

      <p className="src-detail src-note">
        {tr(lang, "คอมพิวเตอร์ต้องเปิดอยู่และเชื่อมต่ออินเทอร์เน็ตจนกว่าค้นหาจะเสร็จ")}
      </p>
    </section>
  );
}
