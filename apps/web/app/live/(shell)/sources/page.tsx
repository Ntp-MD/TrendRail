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
import { isWritable } from "@/lib/variant";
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
  const workspaceId = await activeWorkspaceId();
  const [workspaceContext, searchSources] = await Promise.all([
    getWorkspaceContext(),
    getSearchSources(workspaceId),
  ]);
  const { statuses, settings, pickerList } = searchSources;
  const canConfigure = Boolean(
    writable &&
      workspaceId &&
      (!workspaceContext.enabled ||
        (workspaceContext.workspace &&
          can(
            workspaceContext.workspace.role,
            "sources.manage",
            workspaceContext.workspace.isOwner,
          ))),
  );
  const settingFor = (source: (typeof SOURCE_ROADMAP)[number]): IntegrationSettingView =>
    settings.find((row) => row.sourceId === source.id) ?? {
      sourceId: source.id,
      enabled: false,
      keyHint: null,
    };

  // Inline server action: the client polls by request id only; identity and workspace are
  // resolved here and fail closed.
  async function pollSetupRequest(requestId: string) {
    "use server";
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
  const pickerCount = wiredSources.filter((source) => source.inPicker).length;

  return (
    <section className="page active" id="page-sources">
      <h2 className="visually-hidden">
        <T th="แหล่งข่าว" />
      </h2>
      <div className="src-summary-wrap">
        <div className="sources-readout">
          <dl className="sources-readout-metrics">
            <div className="sources-picker-count">
              <dt>
                <T th="เลือกได้ในหน้าค้นหา" />
              </dt>
              <dd>
                <span>
                  {pickerCount} <small>/ {wiredSources.length}</small>
                </span>
                <span className="source-readiness" aria-hidden="true">
                  {wiredSources.map((source) => (
                    <i key={source.id} data-ready={source.inPicker} />
                  ))}
                </span>
              </dd>
            </div>
            <div>
              <dt>
                <T th="เปิดใช้งานแล้ว" />
              </dt>
              <dd>{enabledSources.length}</dd>
            </div>
          </dl>
          <SourcesHealthTest enabledSources={enabledSources} canTest={canConfigure}>
            <Link className="btn btn-ghost" href="/live#search-now">
              {tr(lang, "ไปที่ช่องค้นหา")}
            </Link>
          </SourcesHealthTest>
        </div>
        <nav
          className="sources-platform-index"
          aria-label={lang === "th" ? "แหล่งข่าวตามประเภท" : "Sources by platform"}
        >
          {SOURCE_PLATFORMS.map((platform) => {
            const count = byPlatform(platform.id).length;
            if (!count) return null;
            return (
              <a key={platform.id} href={`#sources-${platform.id}`}>
                {tr(lang, platform.label)} <strong>{count}</strong>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="source-directory">
        {!canConfigure ? (
          <p className="src-dim" role="note">
            {tr(lang, "ต้องมีสิทธิ์จัดการแหล่งข่าวในพื้นที่ทำงานนี้")}
          </p>
        ) : null}
        {SOURCE_PLATFORMS.map((platform) => {
          const group = byPlatform(platform.id);
          if (!group.length) return null;
          const live = group.filter((source) => source.inPicker).length;
          return (
            <section
              className="src-group sources-section"
              key={platform.id}
              id={`sources-${platform.id}`}
              aria-labelledby={`sources-heading-${platform.id}`}
            >
              <header className="sources-group-heading">
                <h3 id={`sources-heading-${platform.id}`}>{tr(lang, platform.label)}</h3>
                <span className="chart-note">
                  {trTemplate(lang, "เลือกค้นหาได้ {live}/{total} แหล่ง", {
                    live: String(live),
                    total: String(group.length),
                  })}
                </span>
                <div className="source-readiness" aria-hidden="true">
                  {group.map((source) => (
                    <i key={source.id} data-ready={source.inPicker} />
                  ))}
                </div>
              </header>
              <div className="source-register">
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
                    <article
                      className="source-register-row"
                      key={source.id}
                      aria-labelledby={`source-name-${source.id}`}
                    >
                      <header className="src-card-title">
                        <h4 className="src-name" id={`source-name-${source.id}`}>
                          <SourceIcon source={source.id} size={18} />
                          {source.name}
                        </h4>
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
                        {source.connection ? (
                          <span className={`pill ${CONNECTION_TONE[source.connection]}`}>
                            {tr(lang, CONNECTION_LABEL[source.connection])}
                          </span>
                        ) : (
                          <span className="src-dim">{tr(lang, SETUP_HINT[source.setup])}</span>
                        )}
                      </header>
                      <div className="source-row-health">
                        <div className="src-card-meta">
                          <span
                            className={`pill ${HEALTH_TONE[health.state]}`}
                            title={rawError || undefined}
                          >
                            {label}
                          </span>
                          {stale ? <span className="src-dim">{tr(lang, "ข้อมูลเก่า")}</span> : null}
                        </div>
                        {detail ? <p className="src-note">{detail}</p> : null}
                        {writable && stat ? (
                          <div className="source-run-stats src-stats">
                            <span>{tr(lang, "รอบล่าสุด")}</span>
                            <span>
                              {tr(lang, "รับ")} {stat.accepted.toLocaleString("en-US")}
                            </span>
                            <span>
                              {tr(lang, "ปัด")} {stat.rejected.toLocaleString("en-US")}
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
                          </div>
                        ) : null}
                      </div>
                      <div className="source-row-count">
                        <span>
                          <b>{count.toLocaleString("en-US")}</b> {tr(lang, "รายการ")}
                        </span>
                        {last ? (
                          <time className="src-dim tnum" dateTime={last.at}>
                            {relativeTime(last.at, lang)} {tr(lang, "ที่แล้ว")}
                          </time>
                        ) : (
                          <span className="src-dim">{tr(lang, "ยังไม่เก็บข้อมูล")}</span>
                        )}
                      </div>
                      <div className="source-row-actions">
                        <IntegrationSetup
                          key={`${workspaceId ?? "legacy"}:${source.id}`}
                          sourceId={source.id}
                          setting={settingFor(source)}
                          help={SETUP_HELP[source.id] ?? null}
                          canConfigure={canConfigure}
                          showPermissionNote={false}
                          operational={source.wired}
                          pollRequest={pollSetupRequest}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {unwiredSources.length ? (
        <details className="compact-disclosure src-group src-roadmap-disclosure">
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
          <ul className="source-roadmap-list">
            {unwiredSources.map((source) => (
              <li key={source.id}>
                <strong>{source.name}</strong>
                <span>{tr(lang, STATUS_LABEL[source.status] ?? source.status)}</span>
                <span>{source.note}</span>
              </li>
            ))}
          </ul>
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
