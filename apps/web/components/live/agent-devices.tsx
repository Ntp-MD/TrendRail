import { T } from "@/components/i18n/language-provider";
import {
  type AgentDevice,
  type DeviceSession,
  revokeDeviceForSession,
  setDevicePausedForSession,
} from "@/lib/agent/devices";
import { type DevicePhase, devicePhase } from "@/lib/data/jobs";
import { sourceLabel } from "@/lib/data/sources";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import { MOCK_AGENT_STATES } from "@/lib/mock/agent-fixtures";

const PHASE_LABEL: Record<DevicePhase, string> = {
  revoked: "เพิกถอนแล้ว",
  paused: "หยุดชั่วคราว",
  online: "ออนไลน์",
  offline: "ออฟไลน์",
};

const PHASE_PILL: Record<DevicePhase, string> = {
  revoked: "pill pill-red",
  paused: "pill pill-yellow",
  online: "pill pill-green",
  offline: "pill pill-gray",
};

const READINESS_LABEL: Record<string, string> = {
  ready: "พร้อมใช้งาน",
  login_required: "ต้องเข้าสู่ระบบใหม่",
  challenge: "ต้องยืนยันจากแหล่งข่าว",
  unsupported: "ไม่รองรับบนอุปกรณ์นี้",
  unknown: "ยังไม่ทราบสถานะ",
};

const READINESS_PILL: Record<string, string> = {
  ready: "pill pill-green",
  login_required: "pill pill-yellow",
  challenge: "pill pill-yellow",
  unsupported: "pill pill-red",
  unknown: "pill pill-gray",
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

function formatWhen(iso: string | null, lang: Lang): string {
  if (!iso) return tr(lang, "ไม่เคยเห็นออนไลน์");
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return tr(lang, "ไม่ทราบเวลา");
  return parsed.toLocaleString(lang === "th" ? "th-TH" : "en-US", {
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
 * and pause/resume + revoke actions. Both actions re-check the verified session through the
 * session helpers, so a stale or foreign form post fails closed.
 */
export function AgentDevices({
  devices,
  session,
  lookup,
  revoke,
  setPaused,
  lang,
  preview = false,
}: {
  devices: AgentDevice[];
  session: DeviceSession;
  lookup: (deviceId: string) => Promise<AgentDevice | null>;
  revoke: (deviceId: string) => Promise<void>;
  setPaused: (deviceId: string, paused: boolean) => Promise<void>;
  lang: Lang;
  preview?: boolean;
}) {
  const now = Date.now();

  async function togglePausedDevice(formData: FormData): Promise<void> {
    "use server";
    await setDevicePausedForSession({
      session,
      lookup,
      setPaused,
      deviceId: String(formData.get("id") ?? ""),
      paused: String(formData.get("paused") ?? "") === "1",
    });
  }

  async function revokeDevice(formData: FormData): Promise<void> {
    "use server";
    await revokeDeviceForSession({
      session,
      lookup,
      revoke,
      deviceId: String(formData.get("id") ?? ""),
    });
  }

  return (
    <section className="card agent-devices" id="devices" aria-label={tr(lang, "อุปกรณ์ที่จับคู่แล้ว")}>
      <div className="card-head">
        <h3>
          <T th="อุปกรณ์ที่จับคู่แล้ว" />
        </h3>
        <span className="chart-note">
          {devices.length} {tr(lang, "เครื่อง")}
        </span>
      </div>

      {devices.length === 0 ? (
        <div className="empty">
          <p>
            <T th="ยังไม่ได้จับคู่อุปกรณ์" />
          </p>
          <p className="account-note">{tr(lang, PAIR_HELP)}</p>
          <p className="account-note">
            <a href="/join/device">{tr(lang, "จับคู่อุปกรณ์ใหม่")}</a>
          </p>
        </div>
      ) : (
        <div className="agent-device-list">
          {devices.map((device) => {
            const phase = devicePhase(device, now);
            return (
              <div className="set-row agent-device" key={device.id} data-phase={phase}>
                <div className="t">
                  <b>{device.label}</b>{" "}
                  <span className={`pill ${PHASE_PILL[phase]}`}>
                    {tr(lang, PHASE_LABEL[phase])}
                  </span>
                  <span>
                    {" · "}
                    {tr(lang, "เห็นล่าสุด")} {formatWhen(device.lastSeenAt, lang)}
                  </span>
                  {device.appVersion ? (
                    <span>
                      {" · "}
                      {tr(lang, "เวอร์ชันแอป")} {device.appVersion}
                    </span>
                  ) : (
                    <span>
                      {" · "}
                      {tr(lang, "เวอร์ชันแอป")} {tr(lang, "ไม่ทราบเวอร์ชัน")}
                    </span>
                  )}
                </div>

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
                  <p className="src-detail src-note">
                    {tr(lang, "อุปกรณ์นี้ถูกเพิกถอนแล้ว — จับคู่ใหม่เพื่อใช้งาน")}
                  </p>
                ) : (
                  <div className="row-actions">
                    <form action={preview ? undefined : togglePausedDevice}>
                      <input type="hidden" name="id" value={device.id} />
                      <input type="hidden" name="paused" value={device.paused ? "0" : "1"} />
                      <button className="mini-btn" type="submit" disabled={preview}>
                        {device.paused ? tr(lang, "ทำงานต่อ") : tr(lang, "หยุดรับงานชั่วคราว")}
                      </button>
                    </form>
                    <form action={preview ? undefined : revokeDevice}>
                      <input type="hidden" name="id" value={device.id} />
                      <button className="mini-btn danger" type="submit" disabled={preview}>
                        {tr(lang, "เพิกถอน")}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {devices.length ? (
        <p className="src-detail src-note">
          {tr(lang, PAIR_HELP)} <a href="/join/device">{tr(lang, "จับคู่อุปกรณ์ใหม่")}</a>
        </p>
      ) : null}

      {preview ? (
        <div className="agent-preview-states">
          <p className="account-label">{tr(lang, "สถานะตัวอย่าง")}</p>
          <p className="src-detail src-note">
            {tr(lang, "สถานะพรีวิวสำหรับ mockup — การจับคู่จริงทำงานในโหมด Prod")}
          </p>
          <ul className="latest-list">
            {MOCK_AGENT_STATES.map((row) => (
              <li key={row.state}>
                <b>
                  {row.device ? `${row.device} · ` : ""}
                  {tr(lang, row.label)}
                </b>
                <span>{tr(lang, row.detail)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="src-detail src-note">
        {tr(lang, "คอมพิวเตอร์ต้องเปิดอยู่และเชื่อมต่ออินเทอร์เน็ตจนกว่าค้นหาจะเสร็จ")}
      </p>
    </section>
  );
}
