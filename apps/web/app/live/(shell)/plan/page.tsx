import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { CopyButton } from "@/components/live/copy-button";
import { ProcessForm } from "@/components/live/process-form";
import { SubmitButton } from "@/components/submit-button";
import { generatePlanAction, savePlanAction } from "@/lib/ai/actions";
import { formatProvenanceLabel } from "@/lib/ai/contracts";
import { isPlanStep, type PlanDay, type PlanStep } from "@/lib/ai/provider";
import {
  getBusinessProfile,
  getPlanWithMeta,
  PLAN_DEFAULT_ID,
  planScopeKey,
} from "@/lib/ai/store";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { appVariant, isWritable } from "@/lib/variant";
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
    <p className="chart-note plan-upsell">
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
  strategy: "1. ธุรกิจของคุณ",
  pillars: "2. เสาหลักคอนเทนต์",
  calendar: "3. ปฏิทินรายสัปดาห์",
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
  const [lang, workspaceContext] = await Promise.all([getLang(), getWorkspaceContext()]);
  const writable = isWritable();
  const preview = appVariant() === "mockup";

  const canGenerate =
    writable &&
    (!workspaceContext.enabled ||
      can(
        workspaceContext.workspace?.role ?? null,
        "items.manage",
        workspaceContext.workspace?.isOwner ?? false,
      ));

  const [strategyRow, pillarsRow, calendarRow, businessProfile] = await Promise.all([
    getPlanWithMeta(planScopeKey(planId, "strategy")),
    getPlanWithMeta(planScopeKey(planId, "pillars")),
    getPlanWithMeta(planScopeKey(planId, "calendar")),
    getBusinessProfile(),
  ]);
  const strategyProvenance = formatProvenanceLabel(strategyRow.meta, lang);
  const calendarProvenance = formatProvenanceLabel(calendarRow.meta, lang);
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
  const hasConfirmedBrief =
    Boolean(businessProfile && f1.product.trim() && f1.audience.trim() && f1.goal.trim()) &&
    !sp.product &&
    !sp.audience &&
    !sp.goal;

  const interviewFields = (
    <div className="plan-field-grid">
      <label className="plan-field">
        <span className="plan-label">
          <T th="สินค้า/บริการ" />
        </span>
        <input
          type="text"
          name="product"
          defaultValue={f1.product}
          placeholder={tr(lang, "เช่น ร้านกาแฟสเปเชียลตี้ใจกลางเมือง")}
          disabled={preview}
        />
      </label>
      <label className="plan-field">
        <span className="plan-label">
          <T th="กลุ่มเป้าหมาย" />
        </span>
        <input
          type="text"
          name="audience"
          defaultValue={f1.audience}
          placeholder={tr(lang, "เช่น คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า")}
          disabled={preview}
        />
      </label>
      <label className="plan-field plan-field-wide">
        <span className="plan-label">
          <T th="เป้าหมาย" />
        </span>
        <input
          type="text"
          name="goal"
          defaultValue={f1.goal}
          placeholder={tr(lang, "เช่น เพิ่มลูกค้าประจำและยอดขายช่วงเช้า")}
          disabled={preview}
        />
      </label>
    </div>
  );

  const steps = [
    { id: "plan-f1", step: "strategy" as const, label: "ธุรกิจของคุณ", done: Boolean(strategy) },
    {
      id: "plan-f2",
      step: "pillars" as const,
      label: "เสาหลักคอนเทนต์",
      done: Boolean(pillars && approved),
    },
    {
      id: "plan-f3",
      step: "calendar" as const,
      label: "ปฏิทินรายสัปดาห์",
      done: Boolean(calendar),
    },
  ];

  return (
    <section className="page active" id="page-plan">
      <h2 className="visually-hidden">
        <T th="แผนคอนเทนต์" />
      </h2>

      <div className="workspace-index-layout">
        <nav className="plan-steps" aria-label={tr(lang, "แผนคอนเทนต์")}>
          {steps.map((entry, index) => (
            <a
              key={entry.id}
              href={`#${entry.id}`}
              className={`plan-step${entry.done ? " is-done" : ""}${
                highlight === entry.step ? " is-current" : ""
              }`}
              aria-current={highlight === entry.step ? "step" : undefined}
            >
              <span className="plan-step-num" aria-hidden="true">
                {entry.done ? "✓" : index + 1}
              </span>
              <span className="plan-step-copy">
                <b>{tr(lang, entry.label)}</b>
                <small>{entry.done ? tr(lang, "เสร็จแล้ว") : tr(lang, "รอดำเนินการ")}</small>
              </span>
            </a>
          ))}
        </nav>

        <div className="workspace-body">
          {/* F1 — business interview → AI strategy draft. */}
          <div className="card plan-card" id="plan-f1">
            <div className="card-head">
              <h3>{tr(lang, STEP_TITLE.strategy)}</h3>
              {highlight === "strategy" ? (
                <span className="chart-note">
                  <T th="อัปเดตล่าสุด" />
                </span>
              ) : null}
            </div>
            {canGenerate || preview ? (
              <ProcessForm
                action={preview ? undefined : generatePlanAction}
                className="stack"
                title="กำลังสร้างแผน AI…"
                subtitle="กำลังร่างแผนคอนเทนต์จากบรีฟที่ระบุ"
              >
                {!preview && <small>{lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}</small>}
                <input type="hidden" name="planId" value={planId} />
                <input type="hidden" name="step" value="strategy" />
                {hasConfirmedBrief ? (
                  <>
                    <div className="plan-brief-summary">
                      <p>
                        <strong>
                          <T th="สินค้า/บริการ" />:
                        </strong>{" "}
                        {f1.product}
                      </p>
                      <p>
                        <strong>
                          <T th="กลุ่มเป้าหมาย" />:
                        </strong>{" "}
                        {f1.audience}
                      </p>
                      <p>
                        <strong>
                          <T th="เป้าหมาย" />:
                        </strong>{" "}
                        {f1.goal}
                      </p>
                    </div>
                    <details className="compact-disclosure plan-brief-edit">
                      <summary>
                        <T th="ปรับข้อมูลเฉพาะแผนนี้" />
                      </summary>
                      {interviewFields}
                    </details>
                  </>
                ) : (
                  interviewFields
                )}
                <div className="plan-actions">
                  <SubmitButton disabled={preview} className="btn btn-primary" pendingTh="กำลังสร้าง…">
                    <T th={strategy ? "สร้างกลยุทธ์ใหม่" : "สร้างกลยุทธ์"} />
                  </SubmitButton>
                  {profileHref ? (
                    <Link className="btn btn-ghost btn-sm" href={profileHref}>
                      <T th="ใช้ข้อมูลจาก Business Profile" />
                    </Link>
                  ) : null}
                </div>
              </ProcessForm>
            ) : (
              <p className="chart-note">
                <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้" />
              </p>
            )}
            {strategy ? (
              <section className="card-section plan-result" aria-labelledby="strategy-result-title">
                <div className="cluster cluster-sm">
                  <h4 id="strategy-result-title">
                    <T th="กลยุทธ์ AI" />
                  </h4>
                  {strategyProvenance ? <span className="pill pill-blue">{strategyProvenance}</span> : null}
                </div>
                <p className="plan-summary">{strategy.summary}</p>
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
                <p className="chart-note plan-note">
                  <T th="AI ช่วยร่าง — ตรวจทานก่อนนำไปใช้ ไม่มีการเผยแพร่อัตโนมัติ" />
                </p>
              </section>
            ) : null}
          </div>

          {/* F2 — pillars + sample content/image prompts (text only) → edit/approve. */}
          <div className="card plan-card" id="plan-f2">
            <div className="card-head">
              <h3>{tr(lang, STEP_TITLE.pillars)}</h3>
              {highlight === "pillars" ? (
                <span className="chart-note">
                  <T th="อัปเดตล่าสุด" />
                </span>
              ) : null}
            </div>
            {canGenerate || preview ? (
              interview ? (
                <ProcessForm
                  action={preview ? undefined : generatePlanAction}
                  title="กำลังสร้างแผน AI…"
                  subtitle="กำลังร่างแผนคอนเทนต์จากบรีฟที่ระบุ"
                >
                  {!preview && <small>{lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}</small>}
                  <input type="hidden" name="planId" value={planId} />
                  <input type="hidden" name="step" value="pillars" />
                  <input type="hidden" name="product" value={interview.product} />
                  <input type="hidden" name="audience" value={interview.audience} />
                  <input type="hidden" name="goal" value={interview.goal} />
                  <SubmitButton disabled={preview} className="btn btn-ghost" pendingTh="กำลังสร้าง…">
                    <T th={pillars ? "สร้างเสาหลักใหม่" : "สร้างเสาหลัก (3-5 เสา)"} />
                  </SubmitButton>
                </ProcessForm>
              ) : (
                <p className="chart-note plan-note-inline">
                  <T th="กรอกข้อมูลธุรกิจในขั้นตอนที่ 1 แล้วสร้างกลยุทธ์ก่อน" />
                </p>
              )
            ) : (
              <p className="chart-note">
                <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้" />
              </p>
            )}
            {pillars ? (
              <form action={canGenerate ? savePlanAction : undefined} className="plan-pillars-form">
                <input type="hidden" name="planId" value={planId} />
                <input type="hidden" name="step" value="pillars" />
                {pillars.map((pillar, index) => (
                  // Pillar rows are server-rendered in fixed order, never reordered.
                  <fieldset
                    // biome-ignore lint/suspicious/noArrayIndexKey: stable server order
                    key={`${pillar.name}-${index}`}
                    className="plan-pillar"
                    disabled={!canGenerate}
                  >
                    <legend className="plan-pillar-title">
                      {trTemplate(lang, "เสาที่ {n}", { n: String(index + 1) })}
                    </legend>
                    <div className="plan-field-grid">
                      <label className="plan-field">
                        <span className="plan-label">
                          <T th="ชื่อเสาหลัก" />
                        </span>
                        <input type="text" name={`name_${index}`} defaultValue={pillar.name} />
                      </label>
                      <label className="plan-field">
                        <span className="plan-label">
                          <T th="ตัวอย่างคอนเทนต์" />
                        </span>
                        <input type="text" name={`idea_${index}`} defaultValue={pillar.idea} />
                      </label>
                      <label className="plan-field plan-field-wide">
                        <span className="plan-label">
                          <T th="คำบรรยายภาพ (ข้อความเท่านั้น)" />
                        </span>
                        <input type="text" name={`image_${index}`} defaultValue={pillar.imagePrompt} />
                      </label>
                    </div>
                  </fieldset>
                ))}
                {approved ? (
                  <p className="chart-note plan-note">
                    <T th="อนุมัติแล้ว — ไปต่อขั้นตอนที่ 3 ได้เลย" />
                  </p>
                ) : null}
                {canGenerate || preview ? (
                  <div className="plan-actions">
                    <SubmitButton
                      disabled={preview}
                      className="btn btn-ghost btn-sm"
                      pendingTh="กำลังบันทึก…"
                      name="approved"
                      value="no"
                    >
                      <T th="บันทึกแบบร่าง" />
                    </SubmitButton>
                    <SubmitButton
                      disabled={preview}
                      className="btn btn-primary btn-sm"
                      pendingTh="กำลังบันทึก…"
                      name="approved"
                      value="yes"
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
          <div className="card plan-card" id="plan-f3">
            <div className="card-head">
              <h3>{tr(lang, STEP_TITLE.calendar)}</h3>
              {highlight === "calendar" ? (
                <span className="chart-note">
                  <T th="อัปเดตล่าสุด" />
                </span>
              ) : null}
            </div>
            {!pillars || !approved ? (
              <p className="chart-note plan-note-inline">
                <T th="อนุมัติเสาหลักในขั้นตอนที่ 2 ก่อนสร้างปฏิทิน" />
              </p>
            ) : canGenerate || preview ? (
              <ProcessForm
                action={preview ? undefined : generatePlanAction}
                className="stack"
                title="กำลังสร้างแผน AI…"
                subtitle="กำลังร่างแผนคอนเทนต์จากบรีฟที่ระบุ"
              >
                {!preview && <small>{lang === "th" ? "ใช้โควตา AI ของเซิร์ฟเวอร์ 1 ครั้ง" : "Uses one server AI credit."}</small>}
                <input type="hidden" name="planId" value={planId} />
                <input type="hidden" name="step" value="calendar" />
                <input type="hidden" name="product" value={interview?.product ?? ""} />
                <input type="hidden" name="audience" value={interview?.audience ?? ""} />
                <input type="hidden" name="goal" value={interview?.goal ?? ""} />
                <SubmitButton disabled={preview} className="btn btn-primary" pendingTh="กำลังสร้าง…">
                  <T th={calendar ? "สร้างปฏิทินใหม่" : "สร้างปฏิทิน 7 วัน"} />
                </SubmitButton>
              </ProcessForm>
            ) : (
              <p className="chart-note">
                <T th="ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้" />
              </p>
            )}
            {calendar ? (
              <section className="card-section plan-result" aria-labelledby="calendar-result-title">
                <div className="card-head plan-result-head">
                  <h4 id="calendar-result-title" className="visually-hidden">
                    <T th="ปฏิทินรายสัปดาห์" />
                  </h4>
                  <span className="action-row">
                    {calendarProvenance ? <span className="pill pill-blue">{calendarProvenance}</span> : null}
                    <CopyButton text={csv} />
                    <a
                      className="btn btn-ghost btn-sm"
                      download="plan-calendar.csv"
                      href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
                    >
                      <T th="ดาวน์โหลด CSV" />
                    </a>
                  </span>
                </div>
                <ul className="plan-calendar">
                  {calendar.map((row) => (
                    <li key={`${row.day}-${row.topic}`} className="plan-day">
                      <span className="plan-day-label">
                        <b>{row.day}</b>
                        <span>{`${row.pillar} · ${row.format}`}</span>
                      </span>
                      <span className="plan-day-topic">{row.topic}</span>
                    </li>
                  ))}
                </ul>
                <p className="chart-note plan-note">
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
        </div>
      </div>
    </section>
  );
}
