"use client";

import { useRef, useState } from "react";
import { sourceLabel } from "@/lib/data/sources";
import { FIRST_MARKET_CHECK_ID } from "@/lib/get-started-core";
import type { Lang } from "@/lib/i18n";
import {
  MOCK_COMPETITOR_PILOT_SCENARIOS,
  MOCK_MARKET_BRIEF_RESULT,
  MOCK_OVERVIEW_WALKTHROUGH,
} from "@/lib/mock/previews";
import {
  formatBangkokTimestamp,
  formatThb,
  type MonitorObservation,
  pickBilingual,
} from "@/lib/monitor/preview-model";
import { type CheckResult, CompetitorUrlPanel } from "./competitor-url-panel";
import { MarketBriefPanel } from "./market-brief-panel";

type WalkthroughStage =
  | "interview"
  | "positioned"
  | "no-match"
  | "baseline"
  | "changed"
  | "unchanged"
  | "incomplete";

type StartMode = "link" | "description";

function observationsForStage(stage: WalkthroughStage): MonitorObservation[] {
  const { baseline, changed, unchanged, failed } = MOCK_OVERVIEW_WALKTHROUGH.observations;
  switch (stage) {
    case "baseline":
      return [baseline];
    case "changed":
      return [baseline, changed];
    case "unchanged":
      return [baseline, changed, unchanged];
    case "incomplete":
      return [baseline, changed, unchanged, failed];
    default:
      return [];
  }
}

export function MarketBriefPreview({ th }: { th: boolean }) {
  const lang: Lang = th ? "th" : "en";
  const label = (thai: string, english: string) => (th ? thai : english);
  const fixture = MOCK_OVERVIEW_WALKTHROUGH;

  const [stage, setStage] = useState<WalkthroughStage>("interview");
  const [startMode, setStartMode] = useState<StartMode>("link");
  const [businessInput, setBusinessInput] = useState(fixture.sampleLink);
  const [unsureSelected, setUnsureSelected] = useState(true);
  const [savedUrl, setSavedUrl] = useState(fixture.competitor.menuUrl);
  const [observations, setObservations] = useState<MonitorObservation[]>([]);

  function switchStartMode(next: StartMode) {
    setStartMode(next);
    setBusinessInput(
      next === "link" ? fixture.sampleLink : pickBilingual(fixture.sampleDescription, lang),
    );
  }

  function jumpToStage(next: WalkthroughStage) {
    setStage(next);
    setSavedUrl(fixture.competitor.menuUrl);
    setObservations(observationsForStage(next));
  }

  function confirmCompetitorUrl() {
    const trimmed = savedUrl.trim() || fixture.competitor.menuUrl;
    setSavedUrl(trimmed);
    setObservations([fixture.observations.baseline]);
    setStage("baseline");
  }

  function runSimulatedCheck() {
    if (stage === "baseline") {
      setObservations((prev) => [...prev, fixture.observations.changed]);
      setStage("changed");
      return;
    }
    if (stage === "changed" || stage === "incomplete") {
      setObservations((prev) => {
        const hasUnchanged = prev.some(
          (obs) => obs.checkId === fixture.observations.unchanged.checkId,
        );
        return hasUnchanged ? prev : [...prev, fixture.observations.unchanged];
      });
      setStage("unchanged");
    }
  }

  function simulateFailedCheck() {
    setObservations((prev) => {
      const hasFailed = prev.some((obs) => obs.checkId === fixture.observations.failed.checkId);
      return hasFailed ? prev : [...prev, fixture.observations.failed];
    });
    setStage("incomplete");
  }

  const lastSuccessfulObs =
    [...observations]
      .reverse()
      .find((obs) => obs.outcome === "observed" && typeof obs.amount === "number") ??
    fixture.observations.baseline;
  const latestObs = observations.at(-1) ?? null;

  const statusBadge = (() => {
    switch (stage) {
      case "baseline":
        return {
          tone: "pill-gray",
          text: label("ค่าฐานเริ่มต้น: THB 99", "Baseline: THB 99"),
        };
      case "changed":
        return {
          tone: "pill-red",
          text: label("พบราคาเปลี่ยน: THB 99 → THB 119", "New finding: THB 99 → THB 119"),
        };
      case "unchanged":
        return {
          tone: "pill-green",
          text: label("เช็กสมบูรณ์: ไม่มีการเปลี่ยนแปลง", "Complete check: No new finding"),
        };
      case "incomplete":
        return {
          tone: "pill-yellow",
          text: label("เช็กไม่สมบูรณ์ · คงค่า THB 119", "Incomplete check · THB 119 kept"),
        };
      default:
        return {
          tone: "pill-gray",
          text: label("ตัวอย่างออฟไลน์", "Offline walkthrough"),
        };
    }
  })();

  return (
    <section className="stack" id={FIRST_MARKET_CHECK_ID} tabIndex={-1}>
      <article
        className="card stack"
        id="overview-walkthrough"
        data-stage={stage}
        aria-labelledby="overview-walkthrough-title"
      >
        <div className="card-head">
          <h2 id="overview-walkthrough-title">
            {label(
              "ตัวอย่างเริ่มต้นและติดตามหน้าคู่แข่ง (ออฟไลน์)",
              "Overview walkthrough & known competitor check",
            )}
          </h2>
          <span className={`pill ${statusBadge.tone}`} data-walkthrough="check-status">
            {statusBadge.text}
          </span>
        </div>

        <p className="chart-note chart-note-wrap">
          {label(
            "เดโมแบบออฟไลน์ล้วน — ใช้ข้อมูลตัวอย่างจำลองในหน้าจอนี้เท่านั้น ไม่มีการดึงเว็บจริงหรือเรียก API",
            "Offline demonstration only — every action uses local fixture evidence with zero live network or API requests.",
          )}
        </p>

        <div
          className="cluster"
          role="toolbar"
          aria-label={label("เลือกสถานะตัวอย่างในหน้าภาพรวม", "Select Overview walkthrough state")}
        >
          <button
            type="button"
            className={
              stage === "interview" ||
              stage === "positioned" ||
              stage === "no-match" ||
              stage === "baseline"
                ? "btn btn-primary btn-sm"
                : "btn btn-ghost btn-sm"
            }
            aria-pressed={
              stage === "interview" ||
              stage === "positioned" ||
              stage === "no-match" ||
              stage === "baseline"
            }
            onClick={() => jumpToStage("interview")}
          >
            {label("เริ่มใช้งานครั้งแรก", "First-time start")}
          </button>
          <button
            type="button"
            className={stage === "changed" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
            aria-pressed={stage === "changed"}
            data-walkthrough="preset-changed"
            onClick={() => jumpToStage("changed")}
          >
            {label("กลับมาดู: พบราคาเปลี่ยน", "Return: new finding")}
          </button>
          <button
            type="button"
            className={stage === "unchanged" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
            aria-pressed={stage === "unchanged"}
            data-walkthrough="preset-unchanged"
            onClick={() => jumpToStage("unchanged")}
          >
            {label("กลับมาดู: ราคาคงเดิม", "Return: no change")}
          </button>
          <button
            type="button"
            className={stage === "incomplete" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
            aria-pressed={stage === "incomplete"}
            data-walkthrough="preset-incomplete"
            onClick={() => jumpToStage("incomplete")}
          >
            {label("กลับมาดู: เช็กไม่สมบูรณ์", "Return: incomplete check")}
          </button>
        </div>

        {stage === "interview" ? (
          <div className="stack">
            <fieldset className="cluster" aria-label={label("วิธีเริ่มต้น", "Starting input")}>
              <button
                type="button"
                className={startMode === "link" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
                aria-pressed={startMode === "link"}
                data-walkthrough="mode-link"
                onClick={() => switchStartMode("link")}
              >
                {label("เริ่มจากลิงก์ตัวอย่าง", "Start with sample link")}
              </button>
              <button
                type="button"
                className={
                  startMode === "description" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"
                }
                aria-pressed={startMode === "description"}
                data-walkthrough="mode-description"
                onClick={() => switchStartMode("description")}
              >
                {label("เริ่มจากคำอธิบายสั้นๆ", "Start with short description")}
              </button>
            </fieldset>

            <label className="field-stack">
              <span className="field-label">
                {startMode === "link"
                  ? label("ลิงก์ร้านหรือเมนูตัวอย่าง", "Sample business link")
                  : label("คำอธิบายธุรกิจสั้นๆ", "Short business description")}
              </span>
              <input
                type="text"
                value={businessInput}
                onChange={(event) => setBusinessInput(event.target.value)}
                aria-label={label("ข้อมูลเริ่มต้นของธุรกิจ", "Starting business input")}
              />
            </label>

            <div className="field-stack">
              <span className="field-label">
                {label(
                  "ตอนนี้รู้หรือยังว่าควรจับตาคู่แข่งรายไหน?",
                  "Do you know which competitor to watch first?",
                )}
              </span>
              <div className="action-row">
                <button
                  type="button"
                  className={unsureSelected ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
                  aria-pressed={unsureSelected}
                  data-walkthrough="unsure-choice"
                  onClick={() => setUnsureSelected(true)}
                >
                  {pickBilingual(fixture.unsureAnswer, lang)}
                </button>
              </div>
            </div>

            <div className="action-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-walkthrough="start-continue"
                onClick={() => jumpToStage("positioned")}
              >
                {label("ดูตำแหน่งตลาดและคู่แข่งแนะนำ", "See market position & suggested competitor")}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => jumpToStage("no-match")}
              >
                {label("ลองกรณีหลักฐานไม่พอ", "Try the limited-evidence case")}
              </button>
            </div>
          </div>
        ) : null}

        {stage === "no-match" ? (
          <div className="stack" aria-live="polite">
            <h3>{label("ยังไม่มีคู่แข่งให้ยืนยัน", "No competitors to confirm yet")}</h3>
            <p>
              <strong>{pickBilingual(fixture.weakEvidence.title, lang)}</strong>
            </p>
            <p>{pickBilingual(fixture.weakEvidence.reason, lang)}</p>
            <div className="action-row">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => jumpToStage("interview")}
              >
                {label("กลับไปแก้ข้อมูลค้นหา", "Edit search details")}
              </button>
            </div>
          </div>
        ) : null}

        {stage === "positioned" ? (
          <div className="stack">
            <div className="monitor-reading">
              <h3>{label("ตำแหน่งตลาดที่จัดขอบเขต", "Scoped market position")}</h3>
              <p>{pickBilingual(fixture.marketPosition, lang)}</p>
              <div className="cluster">
                {fixture.inScopeSources.map((src) => (
                  <span key={src} className="pill pill-green">
                    {label("ตรวจแล้ว", "Checked")}: {sourceLabel(src)}
                  </span>
                ))}
              </div>
              <p className="chart-note chart-note-wrap">
                {pickBilingual(fixture.excludedScopeNote, lang)}
              </p>
            </div>

            <div className="monitor-reading">
              <div className="cluster cluster-between">
                <h3>{pickBilingual(fixture.competitor.name, lang)}</h3>
                <span className="pill pill-blue">{label("รอยืนยัน", "Needs confirmation")}</span>
              </div>
              <p>{pickBilingual(fixture.competitor.reason, lang)}</p>
              <p>
                <strong>{pickBilingual(fixture.competitor.discoveryTitle, lang)}</strong>
              </p>
              <details
                className="compact-disclosure monitor-passage"
                data-walkthrough="discovery-evidence"
              >
                <summary>
                  {label("เปิดหลักฐานจำลอง (ไม่เชื่อมต่อภายนอก)", "View fixture evidence (offline)")} ·{" "}
                  {formatBangkokTimestamp(fixture.competitor.discoveryObservedAt, lang)}
                </summary>
                <blockquote className="monitor-quote">
                  {pickBilingual(fixture.competitor.discoveryExcerpt, lang)}
                </blockquote>
                <div className="monitor-meta">
                  <span>
                    {label("แหล่งที่มา", "Source")}: {sourceLabel("gnews")}
                  </span>
                  <span>
                    {label("ลิงก์ต้นทาง", "Source URL")}: <code>{fixture.competitor.menuUrl}</code>
                  </span>
                  <span>
                    {label("รหัสหลักฐาน", "Evidence ID")}:{" "}
                    <code>{fixture.competitor.discoveryEvidenceId}</code>
                  </span>
                </div>
                <div className="stack" data-walkthrough="coverage-evidence">
                  <p>
                    {label("หลักฐานพื้นที่จากอีกหน้าของร้าน", "Coverage evidence from the same business")}
                  </p>
                  <blockquote className="monitor-quote">
                    {pickBilingual(fixture.competitor.coverageExcerpt, lang)}
                  </blockquote>
                  <p>
                    <code>{fixture.competitor.coverageUrl}</code>
                  </p>
                </div>
              </details>
            </div>

            <label className="field-stack">
              <span className="field-label">
                {label(
                  "URL เมนูคู่แข่งที่จะบันทึกในตัวอย่าง",
                  "Competitor menu URL to save in this walkthrough",
                )}
              </span>
              <input
                type="text"
                value={savedUrl}
                onChange={(event) => setSavedUrl(event.target.value)}
                aria-label={label("URL เมนูคู่แข่ง", "Competitor menu URL")}
              />
            </label>

            <div className="action-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-walkthrough="confirm-url"
                onClick={confirmCompetitorUrl}
              >
                {label("ยืนยันคู่แข่งและบันทึก URL เมนู", "Confirm competitor & save menu URL")}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                data-walkthrough="reset"
                onClick={() => jumpToStage("interview")}
              >
                {label("ย้อนกลับ", "Back")}
              </button>
            </div>
          </div>
        ) : null}

        {stage === "baseline" ||
        stage === "changed" ||
        stage === "unchanged" ||
        stage === "incomplete" ? (
          <div className="stack">
            <div className="monitor-reading">
              <div className="cluster cluster-between">
                <h3>
                  {pickBilingual(fixture.competitor.name, lang)} —{" "}
                  {pickBilingual(fixture.competitor.offerName, lang)}
                </h3>
                <span className="pill pill-blue">{label("นำร่อง URL ที่รู้จัก", "Known-URL pilot")}</span>
              </div>

              <div className="monitor-price-row" data-walkthrough="last-known-price">
                {stage === "changed" ? (
                  <>
                    <span className="monitor-price-old">
                      {formatThb(fixture.observations.baseline.amount ?? 99)}
                    </span>
                    <span aria-hidden="true">→</span>
                    <span className="monitor-price-new">
                      {formatThb(fixture.observations.changed.amount ?? 119)}
                    </span>
                    <span className="pill pill-red">{label("เพิ่มขึ้น THB 20", "Up THB 20")}</span>
                  </>
                ) : (
                  <>
                    <span className="monitor-price-new">
                      {formatThb(lastSuccessfulObs.amount ?? 99)}
                    </span>
                    {stage === "incomplete" ? (
                      <span className="pill pill-yellow">
                        {label("คงค่าราคาที่สำเร็จล่าสุด", "Last successful value kept")}
                      </span>
                    ) : null}
                  </>
                )}
              </div>

              <div className="stack stack-xs">
                <div className="kv">
                  <span>{label("รายการและขนาด", "Tracked offer")}</span>
                  <span>{pickBilingual(fixture.competitor.portion, lang)}</span>
                </div>
                <div className="kv">
                  <span>{label("ลิงก์ต้นทางที่บันทึกไว้", "Saved source URL")}</span>
                  <code>{savedUrl}</code>
                </div>
                {latestObs ? (
                  <div className="kv">
                    <span>{label("เวลาตรวจรอบล่าสุด", "Latest check time")}</span>
                    <strong>{formatBangkokTimestamp(latestObs.observedAt, lang)}</strong>
                  </div>
                ) : null}
                <div className="kv">
                  <span>{label("อ่านราคาล่าสุดที่สำเร็จ", "Last successful reading")}</span>
                  <strong>
                    {formatThb(lastSuccessfulObs.amount ?? 99)} ·{" "}
                    {formatBangkokTimestamp(lastSuccessfulObs.observedAt, lang)}
                  </strong>
                </div>
              </div>

              {stage === "baseline" ? (
                <p className="notice" role="status">
                  {label(
                    'บันทึกค่าฐานเริ่มต้นที่ THB 99 เรียบร้อยแล้ว กด "เช็กตอนนี้" เพื่อจำลองการตรวจรอบแรกบน URL ที่บันทึกไว้',
                    "Baseline established at THB 99. Select Check now to run the first simulated check on this saved URL.",
                  )}
                </p>
              ) : null}

              {stage === "changed" ? (
                <div className="stack stack-xs">
                  <p className="notice" role="status">
                    {label(
                      "พบ 1 ประเด็นใหม่: เมนูเดียวกันปรับราคาจาก THB 99 เป็น THB 119 (+THB 20) บนหน้าเมนูที่บันทึกไว้ (ข้ามข้อความแก้ประกาศวันหยุดที่ไม่เกี่ยวข้อง)",
                      "1 new finding: the same lunch offer changed from THB 99 to THB 119 (+THB 20) on the saved menu URL (unrelated footer edit ignored).",
                    )}
                  </p>
                  <p className="notice notice-ok">
                    {pickBilingual(fixture.suggestedNextAction, lang)}
                  </p>
                </div>
              ) : null}

              {stage === "unchanged" ? (
                <p className="notice notice-ok" role="status">
                  {label(
                    "การตรวจรอบนี้เสร็จสมบูรณ์ — ราคาคงเดิมที่ THB 119 ไม่พบประเด็นเปลี่ยนแปลงใหม่",
                    "Complete check — price remained THB 119 with no material change and no new finding.",
                  )}
                </p>
              ) : null}

              {stage === "incomplete" ? (
                <p className="notice" role="status">
                  {label(
                    "การตรวจรอบนี้ไม่สมบูรณ์ — อ่านตัวเลขราคาจากหน้าเมนูไม่สำเร็จ จึงยังคงค่า THB 119 จากรอบที่สำเร็จล่าสุดไว้",
                    "Incomplete check — could not read a numeric THB price from the menu page, so the last successful THB 119 reading remains visible.",
                  )}
                </p>
              ) : null}

              <details
                className="compact-disclosure monitor-passage"
                data-walkthrough="evidence-disclosure"
              >
                <summary>
                  {label(
                    `เปิดข้อความต้นทางและวันที่หลักฐาน (${observations.length} รอบเช็ก)`,
                    `View dated source excerpts & evidence (${observations.length} checks)`,
                  )}
                </summary>
                <div className="stack stack-sm">
                  {observations.map((obs) => {
                    const priceText =
                      obs.outcome === "read_failed" || obs.amount === null
                        ? label("อ่านราคาไม่สำเร็จ (เช็กไม่สมบูรณ์)", "Read failed (incomplete check)")
                        : formatThb(obs.amount);
                    const whenText = formatBangkokTimestamp(obs.observedAt, lang);
                    return (
                      <article className="monitor-reading" key={obs.checkId}>
                        <div className="cluster cluster-between">
                          <strong>{priceText}</strong>
                          <span className="chart-note">{whenText}</span>
                        </div>
                        <blockquote className="monitor-quote">
                          {pickBilingual(obs.quote, lang)}
                        </blockquote>
                        {obs.note ? (
                          <p className="chart-note chart-note-wrap">
                            {pickBilingual(obs.note, lang)}
                          </p>
                        ) : null}
                        <div className="monitor-meta">
                          <span>
                            {label("ลิงก์ต้นทาง", "Source URL")}: <code>{savedUrl}</code>
                          </span>
                          <span>
                            {label("รหัสหลักฐาน", "Evidence ID")}: <code>{obs.evidenceId}</code>
                          </span>
                          <span>
                            {label("รหัสรอบเช็ก", "Check ID")}: <code>{obs.checkId}</code>
                          </span>
                          <span>
                            {label("วันที่ตรวจ", "Checked at")}: {whenText}
                          </span>
                          <span>
                            {label("ขนาดที่เปรียบเทียบ", "Portion")}: {pickBilingual(obs.portion, lang)}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </details>

              <div className="action-row">
                {stage === "baseline" || stage === "changed" || stage === "incomplete" ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    data-walkthrough="check-now"
                    onClick={runSimulatedCheck}
                  >
                    {label("เช็กตอนนี้", "Check now")}
                  </button>
                ) : null}
                {stage === "changed" || stage === "unchanged" ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    data-walkthrough="simulate-failure"
                    onClick={simulateFailedCheck}
                  >
                    {label("จำลองเช็กไม่สำเร็จ", "Simulate failed check")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  data-walkthrough="reset"
                  onClick={() => jumpToStage("interview")}
                >
                  {label("เริ่มตัวอย่างใหม่", "Reset walkthrough")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </article>

      <h2>{label("รายงานตลาดตัวอย่าง", "Sample market briefs")}</h2>
      <MarketBriefPanel
        result={MOCK_MARKET_BRIEF_RESULT}
        plannedQuestions={MOCK_MARKET_BRIEF_RESULT.plan.questions}
        th={th}
      />
      <div className="card stack">
        <h3>{label("สถานะตัวอย่างเพิ่มเติม", "More sample states")}</h3>
        <details className="stack">
          <summary>
            {label("โรงแรมไหนกำลังหาบรรจุภัณฑ์แบบเติม?", "Which hotel is looking for refill packaging?")}
          </summary>
          <p>
            {label(
              "โรงแรมเบย์รับตัวอย่างขวดรีฟิลถึง 15 ธันวาคม ผู้ขายควรตรวจขนาดก่อนส่งตัวอย่าง",
              "Bay Hotel accepts refill bottle samples until 15 December. Check the required size before sending a sample.",
            )}
          </p>
          <details>
            <summary>
              {label(
                "ดูประกาศจัดซื้อจำลอง · 28 พ.ย. 2026",
                "Read sample procurement notice · 28 Nov 2026",
              )}
            </summary>
            <blockquote>
              {label(
                "เปิดรับตัวอย่างขวดรีฟิลขนาด 500 มล. ถึงวันที่ 15 ธันวาคม ยังไม่กำหนดจำนวนสั่งซื้อ",
                "Submit a 500 ml refill bottle sample by 15 December. Order volume has yet to be determined.",
              )}
            </blockquote>
          </details>
        </details>
        <details className="stack">
          <summary>
            {label(
              "ร้านชื่อคล้ายกันให้บริการในพื้นที่เราหรือเปล่า?",
              "Does the similarly named service cover our area?",
            )}
          </summary>
          <p>
            {label(
              "ประกาศของสาขาเชียงใหม่ระบุว่ารับนัดเฉพาะในเมือง ยังไม่มีหลักฐานว่าให้บริการที่อโศก",
              "The Chiang Mai branch takes city appointments only. Coverage in Asok is unconfirmed.",
            )}
          </p>
          <details>
            <summary>
              {label("ดูพื้นที่ให้บริการจำลอง · 27 พ.ย. 2026", "Read sample service area · 27 Nov 2026")}
            </summary>
            <blockquote>
              {label(
                "สาขาเชียงใหม่ รับนัดเฉพาะเขตอำเภอเมืองเชียงใหม่",
                "Chiang Mai branch. Appointments available in Mueang Chiang Mai district only.",
              )}
            </blockquote>
          </details>
        </details>
        <details className="stack">
          <summary>{label("ยังไม่มีข้อมูลธุรกิจ", "No business profile yet")}</summary>
          <p>
            {label(
              "ใส่สิ่งที่ขายและลูกค้าเป้าหมายสั้นๆ แล้วสร้างรายงานแรกได้ทันที",
              "Add a short description of what you sell and who buys it, then create the first brief.",
            )}
          </p>
        </details>
        <details className="stack">
          <summary>{label("แหล่งข่าวใช้งานไม่ได้", "A news source is unavailable")}</summary>
          <p>
            {label(
              "ตรวจ Google News ไม่ได้ จึงรายงานเฉพาะแหล่งที่ตรวจสำเร็จ",
              "Google News could not be checked, so the brief reports only the sources that succeeded.",
            )}
          </p>
        </details>
        <details className="stack">
          <summary>{label("กลับมาดูอีกครั้ง", "Return visit")}</summary>
          <p>
            {label(
              "ไม่พบการเปลี่ยนแปลงใหม่จากแหล่งที่ตรวจ",
              "No new change found in the sources checked.",
            )}
          </p>
        </details>
      </div>
      <CompetitorPilotPreview key={lang} th={th} />
    </section>
  );
}

function CompetitorPilotPreview({ th }: { th: boolean }) {
  const [scenario, setScenario] =
    useState<(typeof MOCK_COMPETITOR_PILOT_SCENARIOS)[number][0]>("start");
  const checkStep = useRef(0);
  const lang = th ? "th" : "en";
  const fixture = MOCK_OVERVIEW_WALKTHROUGH;
  const { competitor, observations } = fixture;

  function evidence(observation: MonitorObservation) {
    if (observation.amount === null) throw new Error("Pilot fixture requires a price");
    return {
      value: observation.amount,
      excerpt: pickBilingual(observation.quote, lang),
      checkedAt: observation.observedAt,
      url: observation.sourceUrl,
    };
  }

  const results = {
    baseline: { status: "baseline", observation: evidence(observations.baseline) },
    changed: {
      status: "changed",
      observation: evidence(observations.changed),
      previous: evidence(observations.baseline),
    },
    unchanged: {
      status: "unchanged",
      scheduled: true,
      observation: evidence(observations.unchanged),
    },
    read_failed: { status: "read_failed", previous: evidence(observations.unchanged) },
    unsupported: { status: "unsupported", previous: evidence(observations.unchanged) },
    running: {
      status: "running",
      runId: "mock-running",
      previous: evidence(observations.unchanged),
    },
  } satisfies Record<string, CheckResult>;
  const targetId = "mock-overview-target";
  const target = {
    id: targetId,
    competitorId: competitor.id,
    url: competitor.menuUrl,
    offerLabel: pickBilingual(competitor.offerName, lang),
    dailyCheckEnabled: scenario === "unchanged",
  };
  const latest =
    scenario === "start" ? null : results[scenario === "viewer" ? "changed" : scenario];
  const viewer = scenario === "viewer";

  return (
    <section
      className="stack"
      aria-label={th ? "ตัวอย่างเช็กราคาคู่แข่ง" : "Competitor price check preview"}
    >
      <label className="field-stack">
        <span className="field-label">
          {th ? "สถานะตัวอย่างการเช็กราคา" : "Price check preview state"}
        </span>
        <select
          value={scenario}
          onChange={(event) => {
            const next = MOCK_COMPETITOR_PILOT_SCENARIOS.find(
              ([value]) => value === event.currentTarget.value,
            );
            if (next) {
              checkStep.current = 0;
              setScenario(next[0]);
            }
          }}
        >
          {MOCK_COMPETITOR_PILOT_SCENARIOS.map(([value, thai, english]) => (
            <option key={value} value={value}>
              {th ? thai : english}
            </option>
          ))}
        </select>
      </label>
      <CompetitorUrlPanel
        key={scenario}
        competitors={[{ id: competitor.id, name: pickBilingual(competitor.name, lang) }]}
        initialTargets={latest ? [{ ...target, latest }] : []}
        th={th}
        sourceLinks={false}
        example={target}
        save={viewer ? undefined : async () => ({ targetId })}
        check={
          viewer
            ? undefined
            : async () => {
                const sequence =
                  scenario === "start"
                    ? [results.baseline, results.changed, results.unchanged, results.read_failed]
                    : [results[scenario], results.unchanged];
                const step = Math.min(checkStep.current++, sequence.length - 1);
                return sequence[step] ?? results.unchanged;
              }
        }
        readResult={viewer ? undefined : async () => results.unchanged}
        setDailyCheck={viewer ? undefined : async (_id, enabled) => ({ enabled })}
      />
    </section>
  );
}
