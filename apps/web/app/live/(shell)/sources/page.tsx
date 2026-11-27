import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { IntegrationSetup } from "@/components/live/integration-setup";
import { SourceIcon } from "@/components/live/source-icon";
import { SourcesHealthTest } from "@/components/live/sources-health-test";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { getCollectorStats, getSourceStatus } from "@/lib/data/items-query";
import { getSampleMetadata } from "@/lib/data/live";
import { getSearchSources } from "@/lib/data/search-sources";
import type { ConnectionStatus } from "@/lib/data/source-connections";
import { type SourceHealthState, sourceHealth } from "@/lib/data/source-health";
import {
  type SetupKind,
  SOURCE_LABELS,
  SOURCE_PLATFORMS,
  SOURCE_ROADMAP,
  type SourcePlatform,
} from "@/lib/data/sources";
import { type Lang, tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { getSetupRequest, type IntegrationSettingView } from "@/lib/integrations/settings";
import { SETUP_HELP } from "@/lib/integrations/source-help";
import { appVariant, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

/** Compact "when" so the status line stays one short phrase. */
function relativeTime(iso: string, lang: Lang): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes} ${tr(lang, "นาที")}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} ${tr(lang, "ชม.")}`;
  return `${Math.round(hours / 24)} ${tr(lang, "วัน")}`;
}

const OWNER_LABEL: Record<SourceHealthState, string> = {
  ok: "ปกติ",
  empty: "ว่าง",
  rate_limited: "จำกัดการเรียก",
  blocked: "ถูกบล็อก",
  parsing: "ข้อมูลผิดรูปแบบ",
  error: "ผิดพลาด",
  not_run: "ยังไม่เก็บข้อมูล",
};

const PUBLIC_LABEL: Record<SourceHealthState, string> = {
  ok: "พร้อมใช้งาน",
  empty: "ไม่มีรายการใหม่",
  rate_limited: "ไม่พร้อมชั่วคราว",
  blocked: "ไม่พร้อมชั่วคราว",
  parsing: "ต้องตรวจสอบ",
  error: "ต้องตรวจสอบ",
  not_run: "ยังไม่เก็บข้อมูล",
};

const PUBLIC_DETAIL: Record<SourceHealthState, string> = {
  ok: "เก็บข้อมูลล่าสุดแล้ว",
  empty: "รอบล่าสุดไม่มีรายการใหม่",
  rate_limited: "แหล่งข่าวไม่พร้อมใช้งานชั่วคราว",
  blocked: "แหล่งข่าวไม่พร้อมใช้งานชั่วคราว",
  parsing: "ต้องตรวจสอบแหล่งข่าวนี้",
  error: "ต้องตรวจสอบแหล่งข่าวนี้",
  not_run: "ยังไม่มีข้อมูลจากแหล่งนี้",
};

/** Owner-facing detail in plain Thai; raw provider errors stay in the tooltip. */
const OWNER_DETAIL: Record<SourceHealthState, string> = {
  ok: "รอบล่าสุดเก็บข้อมูลสำเร็จ",
  empty: "รอบล่าสุดไม่มีรายการใหม่",
  rate_limited: "แหล่งข่าวจำกัดการเรียกชั่วคราว",
  blocked: "แหล่งข่าวบล็อกการเข้าถึง",
  parsing: "ข้อมูลจากแหล่งข่าวผิดรูปแบบ",
  error: "เก็บข้อมูลไม่สำเร็จ",
  not_run: "",
};

/** Semantic chip tone per health state (reuses the app's .pill palette). */
const HEALTH_TONE: Record<SourceHealthState, string> = {
  ok: "pill-green",
  empty: "pill-gray",
  rate_limited: "pill-yellow",
  blocked: "pill-red",
  parsing: "pill-yellow",
  error: "pill-red",
  not_run: "pill-gray",
};

/** Thai labels for the not-yet-wired statuses (wired rows show live health instead). */
const STATUS_LABEL: Record<string, string> = {
  planned: "วางแผนไว้",
  manual: "เก็บด้วยมือ",
  removed: "ปิดใช้งาน",
};

/** Connection state reported by the worker; separate from collection health. */
const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  connected: "เชื่อมต่อแล้ว",
  needs_setup: "ต้องตั้งค่า",
  disconnected: "ยังไม่เชื่อมต่อ",
};

const CONNECTION_TONE: Record<ConnectionStatus, string> = {
  connected: "pill-green",
  needs_setup: "pill-yellow",
  disconnected: "pill-gray",
};

/** Short setup hint when the worker has no row yet; account-vs-key detail stays in Notes. */
const SETUP_HINT: Record<SetupKind, string> = {
  none: "ไม่ต้องตั้งค่า",
  session: "ต้องใช้ session login",
  byok: "ต้องตั้งค่า",
};

const REASON_LABEL: Record<string, string> = {
  malformed: "รูปแบบไม่ถูกต้อง",
  bad_url: "ลิงก์ไม่ถูกต้อง",
  unsupported_language: "ภาษาไม่รองรับ",
  spam: "สแปม",
  out_of_window: "เก่าเกินช่วงเวลา",
  metric_invalid: "ตัวเลขไม่ถูกต้อง",
};

function reasonLabel(reason: string, lang: Lang): string {
  return tr(lang, REASON_LABEL[reason] ?? "เหตุผลอื่น");
}

/** Wired first, then sources that can be connected, then retired ones. */
const STATUS_RANK: Record<string, number> = {
  fetch: 0,
  collector: 0,
  manual: 1,
  planned: 1,
  removed: 2,
};

export default async function SourcesPage() {
  const writable = isWritable();
  const lang = await getLang();
  const preview = appVariant() === "mockup";
  const workspaceId = preview ? null : await activeWorkspaceId();
  const { statuses, settings, pickerList } = await getSearchSources(workspaceId);
  const workspace = workspaceId ? (await getWorkspaceContext()).workspace : null;
  const canConfigure =
    preview ||
    Boolean(writable && workspace && can(workspace.role, "sources.manage", workspace.isOwner));
  const settingFor = (source: (typeof SOURCE_ROADMAP)[number]): IntegrationSettingView =>
    settings.find((row) => row.sourceId === source.id) ?? {
      sourceId: source.id,
      enabled: false,
      keyHint: null,
    };

  // Inline server action: the client polls by request id only; identity and workspace are
  // resolved here and fail closed. Mockup keeps its simulated flow and never calls this.
  async function pollSetupRequest(requestId: string) {
    "use server";
    if (preview) return null;
    const user = await getVerifiedUser();
    const scope = await activeWorkspaceId();
    if (!user.id || !scope) return null;
    return getSetupRequest(scope, user.id, requestId);
  }

  // Only per-source counts are rendered here, so read the narrow all-time sample metadata
  // instead of the full summary (no body/metric payload, no term extraction).
  const [metadata, status, stats] = await Promise.all([
    getSampleMetadata(),
    getSourceStatus(),
    getCollectorStats(),
  ]);

  const sources = SOURCE_ROADMAP.map((roadmap) => {
    const count = metadata.bySource[roadmap.id] ?? 0;
    const last = status[roadmap.id];
    const stat = stats[roadmap.id];
    const wired = roadmap.status === "fetch" || roadmap.status === "collector";
    const connection = statuses[roadmap.id];
    return {
      ...roadmap,
      count,
      last,
      stat,
      wired,
      inPicker: pickerList.some((entry) => entry.key === roadmap.id),
      connection,
      health: sourceHealth(last),
      name: SOURCE_LABELS[roadmap.id] ?? roadmap.name,
    };
  });

  const enabledSources = sources
    .filter((source) => settingFor(source).enabled)
    .map((source) => source.id);

  const wiredSources = sources.filter((source) => source.wired);
  const unwiredSources = sources
    .filter((source) => !source.wired)
    .sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9));

  const byPlatform = (platform: SourcePlatform) =>
    wiredSources.filter((source) => source.platform === platform);

  return (
    <section className="page active" id="page-sources">
      <h2 className="visually-hidden">
        <T th="แหล่งข่าว" />
      </h2>
      <div className="src-summary">
        <span className="src-summary-item">
          <b>{enabledSources.length}</b>
          <T th="เปิดใช้งานแล้ว" />
        </span>
        <span className="src-summary-item">
          <b>{wiredSources.filter((source) => source.inPicker).length}</b>
          <T th="เลือกได้ในหน้าค้นหา" />
        </span>
        <span className="src-summary-item">
          <b>{wiredSources.length}</b>
          <T th="แหล่งข่าวที่พร้อมต่อใช้งาน" />
        </span>
        <SourcesHealthTest
          enabledSources={enabledSources}
          canTest={canConfigure}
          simulate={preview}
        >
          <Link className="btn btn-ghost btn-sm" href="/live#search-now">
            {tr(lang, "ไปที่ช่องค้นหา")}
          </Link>
        </SourcesHealthTest>
      </div>

      {SOURCE_PLATFORMS.map((platform) => {
        const group = byPlatform(platform.id);
        if (!group.length) return null;
        const live = group.filter((source) => source.inPicker).length;
        return (
          <div className="card src-group" key={platform.id}>
            <div className="card-head">
              <h3>{tr(lang, platform.label)}</h3>
              <span className="chart-note">
                {trTemplate(lang, "เลือกค้นหาได้ {live}/{total} แหล่ง", {
                  live: String(live),
                  total: String(group.length),
                })}
              </span>
            </div>
            <div className="tbl-scroll">
              <table>
                <caption className="visually-hidden">{tr(lang, platform.label)}</caption>
                <thead>
                  <tr>
                    <th scope="col">{tr(lang, "แหล่งข่าว")}</th>
                    <th scope="col">{tr(lang, "สถานะ")}</th>
                    <th scope="col">{tr(lang, "การเชื่อมต่อ")}</th>
                    <th scope="col">{tr(lang, "รายการ")}</th>
                    <th scope="col">{tr(lang, "ตรวจล่าสุด")}</th>
                    <th scope="col">{tr(lang, "หมายเหตุ")}</th>
                    <th scope="col">{tr(lang, "การตั้งค่า")}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.map((source) => {
                    const count = source.count;
                    const last = source.last;
                    const health = source.health;
                    const stat = source.stat;
                    const reasons = stat ? Object.entries(stat.byReason) : [];
                    const earlierOnly = !last && count > 0;
                    const label = earlierOnly
                      ? writable
                        ? tr(lang, "ไม่มีรอบใหม่")
                        : tr(lang, "มีรายการจากรอบก่อน")
                      : writable
                        ? tr(lang, OWNER_LABEL[health.state])
                        : tr(lang, PUBLIC_LABEL[health.state]);
                    const detail = earlierOnly
                      ? writable
                        ? trTemplate(lang, "มี {count} รายการจากรอบก่อน", {
                            count: count.toLocaleString("en-US"),
                          })
                        : tr(lang, "ยังไม่มีรอบเก็บข้อมูลใหม่")
                      : writable
                        ? tr(lang, OWNER_DETAIL[health.state])
                        : tr(lang, PUBLIC_DETAIL[health.state]);
                    const rawError = !earlierOnly && health.state !== "ok" ? health.detail : "";
                    const stale = writable && health.stale;
                    return (
                      <tr key={source.id}>
                        <td data-label={tr(lang, "แหล่งข่าว")}>
                          <span className="src-name">
                            <SourceIcon source={source.id} size={18} />
                            {source.name}
                          </span>
                          <small className="src-stats">
                            {tr(
                              lang,
                              source.status === "collector"
                                ? "เก็บผ่าน worker"
                                : source.inPicker
                                  ? "เลือกได้ในหน้าค้นหา"
                                  : settingFor(source).enabled
                                    ? "เชื่อมต่อก่อนค้นหา"
                                    : "ปิดในหน้าค้นหา",
                            )}
                          </small>
                        </td>
                        <td data-label={tr(lang, "สถานะ")} title={rawError || undefined}>
                          <span className={`pill ${HEALTH_TONE[health.state]}`}>{label}</span>
                        </td>
                        <td data-label={tr(lang, "การเชื่อมต่อ")}>
                          {source.connection ? (
                            <span className={`pill ${CONNECTION_TONE[source.connection]}`}>
                              {tr(lang, CONNECTION_LABEL[source.connection])}
                            </span>
                          ) : (
                            <span className="src-dim">{tr(lang, SETUP_HINT[source.setup])}</span>
                          )}
                        </td>
                        <td data-label={tr(lang, "รายการ")} className="src-dim">
                          {count.toLocaleString("en-US")}
                        </td>
                        <td data-label={tr(lang, "ตรวจล่าสุด")} className="src-dim">
                          {last ? `${relativeTime(last.at, lang)} ${tr(lang, "ที่แล้ว")}` : "—"}
                        </td>
                        <td data-label={tr(lang, "หมายเหตุ")} className="src-note">
                          {detail}
                          {stale ? ` · ${tr(lang, "ข้อมูลเก่า")}` : ""}
                          {writable && stat ? (
                            <span className="src-stats">
                              {tr(lang, "รอบล่าสุด")} · {tr(lang, "รับ")}{" "}
                              {stat.accepted.toLocaleString("en-US")} · {tr(lang, "ปัด")}{" "}
                              {stat.rejected.toLocaleString("en-US")}
                              {reasons.length
                                ? ` (${reasons
                                    .slice(0, 2)
                                    .map(
                                      ([reason, amount]) =>
                                        `${reasonLabel(reason, lang)} ${amount.toLocaleString("en-US")}`,
                                    )
                                    .join(
                                      ", ",
                                    )}${reasons.length > 2 ? ` +${reasons.length - 2}` : ""})`
                                : ""}
                            </span>
                          ) : null}
                        </td>
                        <td data-label={tr(lang, "การตั้งค่า")} className="src-setup">
                          <IntegrationSetup
                            key={workspaceId}
                            sourceId={source.id}
                            setting={settingFor(source)}
                            help={SETUP_HELP[source.id] ?? null}
                            canConfigure={canConfigure}
                            operational={source.wired}
                            simulate={preview}
                            pollRequest={preview ? undefined : pollSetupRequest}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {unwiredSources.length ? (
        <details className="card compact-disclosure src-group src-roadmap-disclosure">
          <summary>
            {trTemplate(lang, "แหล่งข่าวเพิ่มเติมที่วางแผนไว้ ({count})", {
              count: String(unwiredSources.length),
            })}
          </summary>
          <p className="chart-note chart-note-wrap">
            {tr(
              lang,
              "รายการนี้คือรายชื่อที่เคยประเมินไว้ ไม่ได้แปลว่าเปิดใช้งานแล้ว — ใช้ดูว่าช่องทางไหนต่อ pipeline ได้",
            )}
          </p>
          <div className="tbl-scroll">
            <table>
              <caption className="visually-hidden">{tr(lang, "แหล่งข่าวที่วางแผนไว้")}</caption>
              <thead>
                <tr>
                  <th scope="col">{tr(lang, "แหล่งข่าว")}</th>
                  <th scope="col">{tr(lang, "สถานะ")}</th>
                  <th scope="col">{tr(lang, "การเชื่อมต่อ")}</th>
                  <th scope="col">{tr(lang, "รายการ")}</th>
                  <th scope="col">{tr(lang, "ตรวจล่าสุด")}</th>
                  <th scope="col">{tr(lang, "หมายเหตุ")}</th>
                  <th scope="col">{tr(lang, "การตั้งค่า")}</th>
                </tr>
              </thead>
              <tbody>
                {unwiredSources.map((source) => {
                  const reqLabel =
                    source.req === "account"
                      ? tr(lang, "ต้องใช้ account")
                      : source.req === "byok"
                        ? tr(lang, "ต้องใช้ API key ของคุณ")
                        : "";
                  return (
                    <tr key={source.id}>
                      <td data-label={tr(lang, "แหล่งข่าว")}>
                        <span className="src-name">
                          <SourceIcon source={source.id} size={18} />
                          {source.name}
                        </span>
                      </td>
                      <td data-label={tr(lang, "สถานะ")}>
                        <span className="pill pill-gray">
                          {tr(lang, STATUS_LABEL[source.status] ?? source.status)}
                        </span>
                      </td>
                      <td data-label={tr(lang, "การเชื่อมต่อ")}>
                        {source.connection ? (
                          <span className={`pill ${CONNECTION_TONE[source.connection]}`}>
                            {tr(lang, CONNECTION_LABEL[source.connection])}
                          </span>
                        ) : (
                          <span className="src-dim">{tr(lang, SETUP_HINT[source.setup])}</span>
                        )}
                      </td>
                      <td data-label={tr(lang, "รายการ")} className="src-dim">
                        —
                      </td>
                      <td data-label={tr(lang, "ตรวจล่าสุด")} className="src-dim">
                        —
                      </td>
                      <td data-label={tr(lang, "หมายเหตุ")} className="src-note">
                        {source.note}
                        {reqLabel ? ` · ${reqLabel}` : ""}
                      </td>
                      <td data-label={tr(lang, "การตั้งค่า")} className="src-setup">
                        <IntegrationSetup
                          key={workspaceId}
                          sourceId={source.id}
                          setting={settingFor(source)}
                          help={SETUP_HELP[source.id] ?? null}
                          canConfigure={canConfigure}
                          operational={source.wired}
                          simulate={preview}
                          pollRequest={preview ? undefined : pollSetupRequest}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}

      <p className="chart-note chart-note-wrap">
        {tr(
          lang,
          "แหล่งที่ยังไม่เปิดใช้งาน: เมื่อเปิด ผู้ใช้แต่ละคนต้องเชื่อมต่อด้วย account หรือ API key ของตัวเอง — ระบบไม่ใช้ account เจ้าของระบบค้นหาให้",
        )}
      </p>
    </section>
  );
}
