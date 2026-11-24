import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { CopyButton } from "@/components/live/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { generatePlanAction, savePlanAction } from "@/lib/ai/actions";
import { isPlanStep, type PlanDay, type PlanStep } from "@/lib/ai/provider";
import { getBusinessProfile, getPlan, PLAN_DEFAULT_ID, planScopeKey } from "@/lib/ai/store";
import { isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { can } from "@/lib/workspaces/permissions";
import { f1Defaults, profileResetHref } from "./f1";

export const dynamic = "force-dynamic";

/**
 * Upsell hook behind a constant flag (OFF by default): the sales copy needs
 * owner approval, so this stays neutral placeholder text — no link, no claims.
 */
const PLAN_UPSELL_ENABLED = false;

function UpsellNote() {
  if (PLAN_UPSELL_ENABLED) return null;
  return (
    <p className="chart-note" style={{ margin: "8px 0 0" }}>
      <T th="อยากให้ทีมช่วยต่อยอดแผนนี้ — ติดต่อทีมงานของคุณ" />
    </p>
  );
}

function calendarCsv(days: PlanDay[]): string {
  const cell = (value: string) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  return [
    "วัน,เสาหลัก,รูปแบบ,หัวข้อ",
    ...days.map((row) => [row.day, row.pillar, row.format, row.topic].map(cell).join(",")),
  ].join("\n");
}

const STEP_TITLE: Record<PlanStep, string> = {
  strategy: "F1 · ธุรกิจของคุณ",
  pillars: "F2 · เสาหลักคอนเทนต์",
  calendar: "F3 · ปฏิทินรายสัปดาห์",
};

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{
    plan?: string;
    step?: string;
    product?: string;
    audience?: string;
    goal?: string;
  }>;
}) {
  const sp = await searchParams;
  const planId = (sp.plan ?? "").trim() || PLAN_DEFAULT_ID;
  const highlight = sp.step && isPlanStep(sp.step) ? sp.step : null;
  const workspaceContext = await getWorkspaceContext();
  const writable = isWritable();

  // Generation is editor and above (items.manage). Mockup/legacy-owner mode has
  // no workspace gate, so the buttons stay enabled there (fixtures offline).
  const canGenerate =
    !workspaceContext.enabled ||
    can(
      workspaceContext.workspace?.role ?? null,
      "items.manage",
      workspaceContext.workspace?.isOwner ?? false,
    );

  const [strategyRow, pillarsRow, calendarRow, businessProfile] = await Promise.all([
    getPlan(planScopeKey(planId, "strategy")),
    getPlan(planScopeKey(planId, "pillars")),
    getPlan(planScopeKey(planId, "calendar")),
    getBusinessProfile(),
  ]);
  const interview = strategyRow.plan?.input ?? pillarsRow.plan?.input ?? calendarRow.plan?.input;
  // F1 prefill: explicit reset-link values → stored interview → saved profile → blank.
  // Display defaults only — F1 generation never writes the profile (Settings save does).
  const f1 = f1Defaults({
    override: { product: sp.product, audience: sp.audience, goal: sp.goal },
    interview,
    profile: businessProfile,
  });
  const profileHref = businessProfile ? profileResetHref(planId, businessProfile) : null;
  const strategy = strategyRow.plan?.strategy ?? null;
  const pillars = pillarsRow.plan?.pillars ?? null;
  const approved = pillarsRow.plan?.approved === true;
  const calendar = calendarRow.plan?.calendar ?? null;
  const csv = calendar ? calendarCsv(calendar) : "";

  const interviewFields = (
    <>
      <label style={{ display: "block", marginBottom: 8 }}>
        <span className="chart-note">
          <T th="สินค้า/บริการ" />
        </span>
        <input
          type="text"
          name="product"
          defaultValue={f1.product}
          placeholder="เช่น ร้านกาแฟสเปเชียลตี้ใจกลางเมือง"
          style={{ display: "block", width: "100%", marginTop: 4 }}
        />
      </label>
      <label style={{ display: "block", marginBottom: 8 }}>
        <span className="chart-note">
          <T th="กลุ่มเป้าหมาย" />
        </span>
        <input
          type="text"
          name="audience"
          defaultValue={f1.audience}
          placeholder="เช่น คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า"
          style={{ display: "block", width: "100%", marginTop: 4 }}
        />
      </label>
      <label style={{ display: "block", marginBottom: 8 }}>
        <span className="chart-note">
          <T th="เป้าหมาย" />
        </span>
        <input
          type="text"
          name="goal"
          defaultValue={f1.goal}
          placeholder="เช่น เพิ่มลูกค้าประจำและยอดขายช่วงเช้า"
          style={{ display: "block", width: "100%", marginTop: 4 }}
        />
      </label>
    </>
  );

  return (
    <section className="page active" id="page-plan">
      <h2 className="visually-hidden">
        <T th="แผนคอนเทนต์" />
      </h2>

      {/* F1 — business interview → AI strategy draft. */}
      <div className="card" id="plan-f1" style={{ marginBottom: 12 }}>
        <div className="card-head">
          <h3>
            <T th={STEP_TITLE.strategy} />
          </h3>
          {highlight === "strategy" ? (
            <span className="chart-note">
              <T th="อัปเดตล่าสุด" />
            </span>
          ) : null}
        </div>
        {canGenerate ? (
          <form action={generatePlanAction}>
            <input type="hidden" name="planId" value={planId} />
            <input type="hidden" name="step" value="strategy" />
            {interviewFields}
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <SubmitButton className="btn btn-ghost" pendingTh="กำลังสร้าง…">
                <T th={strategy ? "สร้างกลยุทธ์ใหม่" : "สร้างกลยุทธ์"} />
              </SubmitButton>
              {profileHref ? (
                <Link
                  className="btn btn-ghost"
                  href={profileHref}
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <T th="ใช้ข้อมูลจาก Business Profile" />
                </Link>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="chart-note">
            <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้" />
          </p>
        )}
        {strategy ? (
          <section className="card-section plan-result" aria-labelledby="strategy-result-title">
            <h4 id="strategy-result-title">
              <T th="กลยุทธ์ AI" />
            </h4>
            <p style={{ margin: "0 0 8px" }}>{strategy.summary}</p>
            <details className="compact-disclosure">
              <summary>
                <T th="ดูมุมเนื้อหาทั้งหมด" />
              </summary>
              <ul className="latest-list">
                {strategy.angles.map((angle) => (
                  <li key={angle}>
                    <span>{angle}</span>
                  </li>
                ))}
              </ul>
            </details>
            <p className="chart-note" style={{ margin: "8px 0 0" }}>
              <T th="AI ช่วยร่าง — ตรวจทานก่อนนำไปใช้ ไม่มีการเผยแพร่อัตโนมัติ" />
            </p>
          </section>
        ) : null}
      </div>

      {/* F2 — pillars + sample content/image prompts (text only) → edit/approve. */}
      <div className="card" id="plan-f2" style={{ marginBottom: 12 }}>
        <div className="card-head">
          <h3>
            <T th={STEP_TITLE.pillars} />
          </h3>
          {highlight === "pillars" ? (
            <span className="chart-note">
              <T th="อัปเดตล่าสุด" />
            </span>
          ) : null}
        </div>
        {canGenerate ? (
          interview ? (
            <form action={generatePlanAction} style={{ marginBottom: pillars ? 0 : 8 }}>
              <input type="hidden" name="planId" value={planId} />
              <input type="hidden" name="step" value="pillars" />
              <input type="hidden" name="product" value={interview.product} />
              <input type="hidden" name="audience" value={interview.audience} />
              <input type="hidden" name="goal" value={interview.goal} />
              <SubmitButton className="btn btn-ghost" pendingTh="กำลังสร้าง…">
                <T th={pillars ? "สร้างเสาหลักใหม่" : "สร้างเสาหลัก (3-5 เสา)"} />
              </SubmitButton>
            </form>
          ) : (
            <p className="chart-note" style={{ margin: 0 }}>
              <T th="กรอกบรีฟ F1 แล้วสร้างกลยุทธ์ก่อน" />
            </p>
          )
        ) : (
          <p className="chart-note">
            <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้" />
          </p>
        )}
        {pillars ? (
          <form action={savePlanAction} style={{ marginTop: 10 }}>
            <input type="hidden" name="planId" value={planId} />
            <input type="hidden" name="step" value="pillars" />
            {pillars.map((pillar, index) => (
              // Pillar rows are server-rendered in fixed order, never reordered.
              // biome-ignore lint/suspicious/noArrayIndexKey: stable server order
              <fieldset key={`${pillar.name}-${index}`} style={{ marginBottom: 8 }}>
                <label style={{ display: "block", marginBottom: 4 }}>
                  <span className="chart-note">{`เสาที่ ${index + 1}`}</span>
                  <input
                    type="text"
                    name={`name_${index}`}
                    defaultValue={pillar.name}
                    style={{ display: "block", width: "100%", marginTop: 4 }}
                  />
                </label>
                <label style={{ display: "block", marginBottom: 4 }}>
                  <span className="chart-note">
                    <T th="ตัวอย่างคอนเทนต์" />
                  </span>
                  <input
                    type="text"
                    name={`idea_${index}`}
                    defaultValue={pillar.idea}
                    style={{ display: "block", width: "100%", marginTop: 4 }}
                  />
                </label>
                <label style={{ display: "block" }}>
                  <span className="chart-note">
                    <T th="คำบรรยายภาพ (ข้อความเท่านั้น)" />
                  </span>
                  <input
                    type="text"
                    name={`image_${index}`}
                    defaultValue={pillar.imagePrompt}
                    style={{ display: "block", width: "100%", marginTop: 4 }}
                  />
                </label>
              </fieldset>
            ))}
            {approved ? (
              <p className="chart-note" style={{ margin: "0 0 8px" }}>
                <T th="อนุมัติแล้ว — ไปต่อ F3 ได้เลย" />
              </p>
            ) : null}
            {canGenerate ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <SubmitButton
                  className="btn btn-ghost"
                  pendingTh="กำลังบันทึก…"
                  name="approved"
                  value="no"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <T th="บันทึกแบบร่าง" />
                </SubmitButton>
                <SubmitButton
                  className="btn btn-ghost"
                  pendingTh="กำลังบันทึก…"
                  name="approved"
                  value="yes"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <T th="บันทึกและอนุมัติ" />
                </SubmitButton>
              </div>
            ) : null}
          </form>
        ) : null}
        <UpsellNote />
      </div>

      {/* F3 — weekly calendar from approved pillars → CSV export/copy. */}
      <div className="card" id="plan-f3" style={{ marginBottom: 12 }}>
        <div className="card-head">
          <h3>
            <T th={STEP_TITLE.calendar} />
          </h3>
          {highlight === "calendar" ? (
            <span className="chart-note">
              <T th="อัปเดตล่าสุด" />
            </span>
          ) : null}
        </div>
        {!pillars || !approved ? (
          <p className="chart-note" style={{ margin: 0 }}>
            <T th="อนุมัติเสาหลัก (F2) ก่อนสร้างปฏิทิน" />
          </p>
        ) : canGenerate ? (
          <form action={generatePlanAction}>
            <input type="hidden" name="planId" value={planId} />
            <input type="hidden" name="step" value="calendar" />
            <input type="hidden" name="product" value={interview?.product ?? ""} />
            <input type="hidden" name="audience" value={interview?.audience ?? ""} />
            <input type="hidden" name="goal" value={interview?.goal ?? ""} />
            <SubmitButton className="btn btn-ghost" pendingTh="กำลังสร้าง…">
              <T th={calendar ? "สร้างปฏิทินใหม่" : "สร้างปฏิทิน 7 วัน"} />
            </SubmitButton>
          </form>
        ) : (
          <p className="chart-note">
            <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้" />
          </p>
        )}
        {calendar ? (
          <section className="card-section plan-result" aria-labelledby="calendar-result-title">
            <div className="card-head">
              <h4 id="calendar-result-title">
                <T th="ปฏิทินรายสัปดาห์" />
              </h4>
              <span style={{ display: "flex", gap: 8 }}>
                <CopyButton text={csv} />
                <a
                  className="btn btn-ghost"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                  download="plan-calendar.csv"
                  href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
                >
                  <T th="ดาวน์โหลด CSV" />
                </a>
              </span>
            </div>
            <ul className="latest-list">
              {calendar.map((row) => (
                <li key={`${row.day}-${row.topic}`}>
                  <span>
                    <b>{row.day}</b>
                    {` · ${row.pillar} · ${row.format}`}
                  </span>
                  <span>{row.topic}</span>
                </li>
              ))}
            </ul>
            <p className="chart-note" style={{ margin: "8px 0 0" }}>
              <T th="AI ช่วยร่าง — ตรวจทานก่อนนำไปใช้ ไม่มีการเผยแพร่อัตโนมัติ" />
            </p>
          </section>
        ) : null}
        <UpsellNote />
      </div>

      {!writable ? (
        <p className="chart-note">
          <T th="โหมดตัวอย่าง — แผนนี้เป็นข้อมูลตัวอย่าง ไม่มีการเรียก AI จริง" />
        </p>
      ) : null}
    </section>
  );
}
