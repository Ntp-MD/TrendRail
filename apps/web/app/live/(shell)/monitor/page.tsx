import Link from "next/link";
import { CompetitorUrlPilot } from "@/components/live/competitor-url-pilot";
import { ThaiMarketPilot } from "@/components/live/thai-market-pilot";
import { readCompetitorUrlTargets } from "@/lib/data/competitor-url-pilot";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { getLang } from "@/lib/i18n-server";
import { dailyCompetitorChecksAvailable, isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

const COMPETITOR_SETUP_HREF = "/live/settings?section=brain#workspace-competitors";

function MonitorPanel({
  title,
  body,
  href,
  action,
}: {
  title: string;
  body: string;
  href: string;
  action: string;
}) {
  return (
    <section className="card card-section" aria-labelledby="monitor-panel-title">
      <h3 id="monitor-panel-title">{title}</h3>
      <p>{body}</p>
      <div className="action-row">
        <Link className="btn btn-primary" href={href}>
          {action}
        </Link>
      </div>
    </section>
  );
}

export default async function MonitorPage() {
  const [lang, writable, workspaceContext] = await Promise.all([
    getLang(),
    isWritable(),
    getWorkspaceContext(),
  ]);
  const th = lang === "th";
  const label = (thai: string, english: string) => (th ? thai : english);
  const workspaceId = await activeWorkspaceId().catch(() => null);

  if (!workspaceId) {
    return (
      <section className="page active" id="page-monitor">
        <h2 className="visually-hidden">{label("ติดตามราคา", "Price watch")}</h2>
        <MonitorPanel
          title={label("ยังไม่มีพื้นที่ทำงานที่ใช้งานได้", "No active workspace")}
          body={label(
            "บัญชีนี้ยังไม่มีพื้นที่ทำงานที่ใช้งานได้ ตั้งค่าหรือเลือกพื้นที่ทำงานก่อน แล้วกลับมาที่หน้านี้",
            "This account has no active workspace yet. Set up or choose a workspace, then return here.",
          )}
          href="/live"
          action={label("กลับไปหน้าภาพรวม", "Back to Overview")}
        />
      </section>
    );
  }

  // Same gates as Overview: collect.run drives the workflow; items.manage edits competitors.
  const canInWorkspace = (permission: "collect.run" | "items.manage") =>
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        permission,
        workspaceContext.workspace?.isOwner ?? false,
      ));
  const canRun = canInWorkspace("collect.run");
  const canManageCompetitors = canInWorkspace("items.manage");
  // Dev-only manual pilot: shown for this workspace even before competitors are
  // confirmed or saved targets fail to load. On mount it reads the last saved
  // check only, with no live source requests; a fresh scan runs manually.
  const thaiMarketPilot =
    process.env.NODE_ENV === "development" && canRun ? (
      <ThaiMarketPilot
        key={`thai-market-pilot:${workspaceId}`}
        workspaceId={workspaceId}
        th={th}
        canRun={canRun}
      />
    ) : null;

  const [competitorsResult, targets] = await Promise.all([
    readCompetitorsResult(),
    readCompetitorUrlTargets(workspaceId).catch(() => null),
  ]);

  if (competitorsResult.status === "error" || targets === null) {
    return (
      <section className="page active" id="page-monitor">
        <h2 className="visually-hidden">{label("ติดตามราคา", "Price watch")}</h2>
        {thaiMarketPilot}
        <MonitorPanel
          title={label("โหลดข้อมูลติดตามราคาไม่สำเร็จ", "Could not load price watch data")}
          body={label(
            "ระบบอ่านรายชื่อคู่แข่งหรือรายการที่ติดตามในพื้นที่ทำงานนี้ไม่ได้ในขณะนี้ ลองอีกครั้ง",
            "The competitor list or saved price targets could not be read right now. Try again.",
          )}
          href="/live/monitor"
          action={label("ลองอีกครั้ง", "Try again")}
        />
      </section>
    );
  }

  const confirmedCompetitors =
    competitorsResult.status === "ok"
      ? competitorsResult.value.filter(
          (record) => record.confirmed && record.workspaceId === workspaceId,
        )
      : [];

  if (!confirmedCompetitors.length) {
    return (
      <section className="page active" id="page-monitor">
        <h2 className="visually-hidden">{label("ติดตามราคา", "Price watch")}</h2>
        {thaiMarketPilot}
        <MonitorPanel
          title={label("ยังไม่มีคู่แข่งที่ยืนยันแล้ว", "No confirmed competitor yet")}
          body={
            canManageCompetitors
              ? label(
                  "เพิ่มหรือยืนยันคู่แข่งในสมอง AI ก่อน แล้วกลับมาที่นี่",
                  "Add or confirm a competitor in AI Brain, then return here.",
                )
              : label(
                  "ขอให้เจ้าของหรือบรรณาธิการพื้นที่ทำงานเพิ่มและยืนยันคู่แข่งก่อน แล้วกลับมาที่นี่",
                  "Ask a workspace owner or editor to add and confirm a competitor, then return here.",
                )
          }
          href={COMPETITOR_SETUP_HREF}
          action={
            canManageCompetitors
              ? label("ไปที่รายชื่อคู่แข่ง", "Open competitor setup")
              : label("ดูการตั้งค่าคู่แข่ง", "View competitor setup")
          }
        />
      </section>
    );
  }

  // Checks and schedule toggles require a confirmed competitor, so drop targets without one.
  const confirmedIds = new Set(confirmedCompetitors.map((record) => record.id));
  const savedTargets = targets.filter((target) => confirmedIds.has(target.competitorId));

  return (
    <section className="page active" id="page-monitor">
      <h2 className="visually-hidden">{label("ติดตามราคา", "Price watch")}</h2>
      {thaiMarketPilot}
      <CompetitorUrlPilot
        key={`competitor-url-pilot:${workspaceId}`}
        workspaceId={workspaceId}
        competitors={confirmedCompetitors.map(({ id, name }) => ({ id, name }))}
        targets={savedTargets}
        canRun={canRun}
        scheduleAvailable={dailyCompetitorChecksAvailable()}
        th={th}
      />
    </section>
  );
}
