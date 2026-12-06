import type { MarketQuestion } from "@/lib/analysis/market-plan";
import type { MarketBriefResult } from "@/lib/data/market-brief-runs";
import { sourceLabel } from "@/lib/data/sources";
import { formatDate } from "@/lib/format-date";

function label(th: boolean, thai: string, english: string): string {
  return th ? thai : english;
}

function whyLabel(why: string, th: boolean): string {
  switch (why) {
    case "same-customers":
      return label(
        th,
        "ช่วยดูว่ามีใครเสนอทางเลือกให้ลูกค้ากลุ่มเดียวกัน",
        "Shows who else serves the same customers.",
      );
    case "requested-topic":
      return label(th, "ตอบหัวข้อที่คุณขอตรวจ", "Answers the topic you asked to check.");
    case "market-direction":
      return label(
        th,
        "บอกทิศทางตลาดที่อาจกระทบยอดขาย",
        "Shows market direction that may affect sales.",
      );
    case "competitor-change":
      return label(
        th,
        "ติดตามการเปลี่ยนแปลงของคู่แข่งที่ยืนยันแล้ว",
        "Tracks a change at a confirmed competitor.",
      );
    default:
      return why;
  }
}

function gapInfo(gap: string, th: boolean): { text: string; href?: string } {
  const business = "/live/settings?section=business";
  switch (gap) {
    case "profile-incomplete":
      return {
        text: label(
          th,
          "เพิ่มสิ่งที่คุณขายและลูกค้าเป้าหมายในข้อมูลธุรกิจ",
          "Add what you sell and who buys it in the business profile.",
        ),
        href: business,
      };
    case "no-source":
      return {
        text: label(th, "ยังไม่ได้เปิดแหล่งค้นเว็บหรือข่าว", "No web or news source is enabled."),
        href: "/live/sources",
      };
    case "market-unknown":
      return {
        text: label(
          th,
          "ข้าม Google News เพราะยังไม่ระบุตลาด",
          "Google News was skipped because the market is unknown.",
        ),
        href: business,
      };
    case "market-not-thai":
      return {
        text: label(
          th,
          "ข้าม Google News TH เพราะตลาดอยู่นอกประเทศไทย",
          "Google News TH was skipped because the market is outside Thailand.",
        ),
        href: business,
      };
    case "no-competitors":
      return {
        text: label(th, "ยังไม่มีคู่แข่งที่ยืนยันแล้ว", "No confirmed competitors are tracked yet."),
        href: business,
      };
    case "competitors-unavailable":
      return {
        text: label(
          th,
          "โหลดรายชื่อคู่แข่งไม่ได้ รายงานนี้อาจพลาดการเปลี่ยนแปลงของคู่แข่ง",
          "Confirmed competitors could not be loaded, so this brief may miss their changes.",
        ),
      };
    case "no-question":
      return {
        text: label(
          th,
          "เพิ่มข้อมูลธุรกิจหรือหัวข้อที่ต้องการตรวจ",
          "Add a business profile or a focus topic to start.",
        ),
        href: business,
      };
    case "authorization-changed":
      return {
        text: label(
          th,
          "สิทธิ์เปลี่ยนระหว่างการตรวจ จึงข้ามแหล่งที่เหลือ",
          "Your permission changed during the check, so the remaining sources were skipped.",
        ),
      };
    case "budget-exhausted":
      return {
        text: label(
          th,
          "ถึงขีดจำกัดแหล่งข้อมูลก่อนตรวจครบทุกคำถาม",
          "The source limit was reached before every question was checked.",
        ),
      };
    case "run-failed":
      return {
        text: label(th, "การตรวจไม่สำเร็จ", "The check could not finish."),
      };
    case "save-failed":
      return {
        text: label(
          th,
          "บันทึกรายงานไม่ได้ ถ้าโหลดหน้าใหม่ผลลัพธ์นี้อาจหายไป",
          "This brief could not be saved; reloading may lose these findings.",
        ),
      };
    case "competitor-evidence-unavailable":
      return {
        text: label(
          th,
          "ตรวจหลักฐานคู่แข่งเพิ่มเติมไม่ได้",
          "Additional competitor evidence could not be checked.",
        ),
      };
    default:
      if (gap.startsWith("source-failed:")) {
        const source = sourceLabel(gap.slice("source-failed:".length));
        return {
          text: label(th, `ตรวจ ${source} ไม่ได้`, `Could not check ${source}.`),
        };
      }
      return { text: gap };
  }
}

function statusText(result: MarketBriefResult, th: boolean): string | null {
  switch (result.status) {
    case "no-profile":
      return label(
        th,
        "เพิ่มสิ่งที่คุณขายและลูกค้าเป้าหมายในข้อมูลธุรกิจก่อนสร้างรายงาน",
        "Add what you sell and who buys it in the business profile before creating a brief.",
      );
    case "disabled":
      return label(th, "ยังไม่ได้เปิดแหล่งค้นเว็บหรือข่าว", "No market search source is enabled.");
    case "failed":
      if (result.gaps.includes("save-failed")) {
        return label(
          th,
          "บันทึกรายงานไม่ได้ ถ้าโหลดหน้าใหม่ผลลัพธ์นี้อาจหายไป",
          "This brief could not be saved; reloading may lose these findings.",
        );
      }
      return result.findings.length
        ? label(
            th,
            "ตรวจบางแหล่งไม่ได้ ผลลัพธ์ด้านล่างจึงยังไม่ครบ",
            "Some sources could not be checked, so the findings below are partial.",
          )
        : label(th, "การตรวจไม่สำเร็จ", "The check could not finish.");
    case "empty":
      return label(
        th,
        "แหล่งที่ตรวจไม่พบข้อมูลที่ตรงกัน",
        "The sources checked returned no matching evidence.",
      );
    case "running":
      return label(th, "กำลังตรวจสอบจากแบบฟอร์มนี้อยู่แล้ว", "A check from this form is already running.");
    default:
      return null;
  }
}

export function MarketBriefPanel({
  result,
  plannedQuestions,
  scopeChanged = false,
  th,
}: {
  result: MarketBriefResult | null;
  plannedQuestions: MarketQuestion[];
  scopeChanged?: boolean;
  th: boolean;
}) {
  const status = result ? statusText(result, th) : null;
  const questions = result ? result.plan.questions : plannedQuestions;
  const changes = new Map(
    (result?.comparison?.changes ?? []).map((change) => [change.findingId, change.kind]),
  );
  const noChange =
    result?.comparison &&
    !result.comparison.baseline &&
    result.comparison.changes.length > 0 &&
    result.comparison.changes.every((change) => change.kind === "unchanged");
  return (
    <section className="card stack" aria-live="polite">
      <div className="card-head">
        <h3>{label(th, "รายงานตลาด", "Market brief")}</h3>
        {result ? (
          <span className="chart-note">
            {label(th, "ตรวจเมื่อ", "Checked")} {formatDate(result.checkedAt, th ? "th" : "en")}
          </span>
        ) : null}
      </div>

      {scopeChanged ? (
        <p>
          {label(
            th,
            "ข้อมูลธุรกิจเปลี่ยนหลังรายงานนี้ สร้างรายงานใหม่เพื่อเทียบขอบเขตเดียวกัน",
            "Your business profile changed since this brief. Create a new brief to compare the same scope.",
          )}
        </p>
      ) : null}

      {result?.comparison?.baseline ? (
        <p>
          {label(
            th,
            "นี่คือค่าฐานเริ่มต้นสำหรับการเปรียบเทียบครั้งถัดไป",
            "This is the baseline for the next comparison.",
          )}
        </p>
      ) : null}
      {noChange ? (
        <p>
          {label(
            th,
            "ไม่พบการเปลี่ยนแปลงใหม่จากแหล่งที่ตรวจ",
            "No new change found in the sources checked.",
          )}
        </p>
      ) : null}

      {questions.length ? (
        <div className="stack">
          <h4>
            {result
              ? label(
                  th,
                  `คำถามที่ตรวจ (${questions.length})`,
                  `Questions checked (${questions.length})`,
                )
              : label(
                  th,
                  `คำถามที่จะตรวจ (${questions.length})`,
                  `Questions this brief will check (${questions.length})`,
                )}
          </h4>
          <ol className="stack">
            {questions.map((question) => (
              <li key={question.id}>{question.query}</li>
            ))}
          </ol>
        </div>
      ) : null}

      {status ? <p>{status}</p> : null}

      {result?.findings.length ? (
        <ul className="stack">
          {result.findings.map((finding) => (
            <li key={finding.id}>
              <article className="stack">
                <h4>
                  <a href={finding.url}>{finding.title}</a>
                </h4>
                {changes.get(finding.id) === "new" ? (
                  <p>
                    <span className="pill pill-new">{label(th, "ใหม่", "New")}</span>
                  </p>
                ) : changes.get(finding.id) === "updated" ? (
                  <p>
                    <span className="pill pill-blue">{label(th, "อัปเดต", "Updated")}</span>
                  </p>
                ) : null}
                {finding.body ? (
                  <p>
                    {finding.body.length > 320 ? `${finding.body.slice(0, 320)}…` : finding.body}
                  </p>
                ) : null}
                <p>
                  <strong>{label(th, "ทำไมต้องสนใจ", "Why it matters")}:</strong>{" "}
                  {whyLabel(finding.why, th)}
                </p>
                <small>
                  {sourceLabel(finding.source)} ·{" "}
                  {finding.published
                    ? `${label(th, "เผยแพร่", "Published")} ${formatDate(finding.published, th ? "th" : "en")}`
                    : `${label(th, "พบเมื่อ", "Observed")} ${formatDate(finding.observedAt, th ? "th" : "en")}`}
                  {finding.goalMatch ? ` · ${label(th, "ตรงกับเป้าหมาย", "Matches a goal")}` : ""}
                </small>
                {finding.limitation ? (
                  <small>
                    {finding.limitation === "Publication date unknown"
                      ? label(th, "ไม่ระบุวันที่", "Publication date unknown")
                      : finding.limitation}
                  </small>
                ) : null}
              </article>
            </li>
          ))}
        </ul>
      ) : null}

      {result?.gaps.length ? (
        <div className="stack">
          <h4>{label(th, "สิ่งที่ยังไม่ครบ", "Coverage gaps")}</h4>
          <ul className="stack">
            {result.gaps.map((gap) => {
              const info = gapInfo(gap, th);
              return (
                <li key={gap}>{info.href ? <a href={info.href}>{info.text}</a> : info.text}</li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {!result && !plannedQuestions.length ? (
        <p>
          {label(
            th,
            "ยังไม่มีรายงานตลาด สร้างรายงานแรกจากข้อมูลธุรกิจของคุณ",
            "No market brief yet. Create the first one from your business profile.",
          )}
        </p>
      ) : null}
    </section>
  );
}
