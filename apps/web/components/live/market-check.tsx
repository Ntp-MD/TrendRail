"use client";

import { useActionState, useEffect, useState } from "react";

import type { BusinessProfile } from "@/lib/ai/contracts";
import { checkMarketSources } from "@/lib/analysis/check-market";
import type { MarketCandidate } from "@/lib/analysis/market-candidates";
import { type MarketQuestion, marketTopicParts } from "@/lib/analysis/market-plan";
import type { MarketBriefResult } from "@/lib/data/market-brief-runs";
import { FIRST_MARKET_CHECK_ID } from "@/lib/get-started-core";
import { MarketBriefPanel } from "./market-brief-panel";
import { MarketCandidates } from "./market-candidates";

function newRequestKey(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `run-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function failedResult(
  profile: BusinessProfile | null,
  plannedQuestions: MarketQuestion[],
): MarketBriefResult {
  return {
    version: 2,
    status: "failed",
    name: profile?.business_name || profile?.products || "",
    scopeKey: "",
    checkedAt: new Date().toISOString(),
    plan: { questions: plannedQuestions, gaps: [] },
    questions: [],
    attempts: [],
    findings: [],
    gaps: ["run-failed"],
  };
}

export function MarketCheck({
  workspace,
  profile,
  latest,
  plannedQuestions,
  candidates,
  canRun,
  canDecide,
  scopeChanged,
  targetComplete,
  webEnabled,
  th,
}: {
  workspace: string;
  profile: BusinessProfile | null;
  latest: (MarketBriefResult & { publicTopic?: string }) | null;
  plannedQuestions: MarketQuestion[];
  candidates: MarketCandidate[];
  canRun: boolean;
  canDecide: boolean;
  scopeChanged: boolean;
  targetComplete: boolean;
  webEnabled: boolean;
  th: boolean;
}) {
  const label = (thai: string, english: string) => (th ? thai : english);
  const hasProfile = Boolean(profile?.products && profile?.audience && profile?.market);
  const [fields, setFields] = useState(() => {
    const [offer, buyers, market, website] = latest?.publicTopic
      ? marketTopicParts(latest.publicTopic)
      : [];
    return {
      topic: hasProfile ? (latest?.publicTopic ?? "") : (offer ?? profile?.products ?? ""),
      buyers: buyers ?? profile?.audience ?? "",
      market: market ?? profile?.market ?? "",
      website: website ?? "",
    };
  });
  const [requestKey, setRequestKey] = useState("");
  useEffect(() => {
    setRequestKey(newRequestKey());
  }, []);
  const [result, run, pending] = useActionState<MarketBriefResult | null, FormData>(
    async (_previous, form) => {
      try {
        const topic = String(form.get("topic") ?? "").trim();
        const buyers = String(form.get("buyers") ?? "").trim();
        const market = String(form.get("market") ?? "").trim();
        const website = String(form.get("website") ?? "").trim();
        return await checkMarketSources(
          workspace,
          website
            ? [topic, buyers, market, website].join(" | ")
            : buyers || market
              ? [topic, buyers, market].join(" | ")
              : topic,
          String(form.get("request_key") ?? ""),
        );
      } catch {
        return failedResult(profile, plannedQuestions);
      }
    },
    latest,
  );
  useEffect(() => {
    if (!pending && result && result.status !== "running") {
      setRequestKey(newRequestKey());
    }
  }, [pending, result]);
  const running = result?.status === "running";
  const summary = profile ? (
    <div className="stack">
      {profile.products ? (
        <p>
          <strong>{label("สินค้า/บริการ", "Products")}:</strong> {profile.products}
        </p>
      ) : null}
      {profile.audience ? (
        <p>
          <strong>{label("ลูกค้าเป้าหมาย", "Customers")}:</strong> {profile.audience}
        </p>
      ) : null}
      {profile.market ? (
        <p>
          <strong>{label("ตลาด/พื้นที่", "Market")}:</strong> {profile.market}
        </p>
      ) : null}
      {profile.goals ? (
        <p>
          <strong>{label("เป้าหมาย", "Goals")}:</strong> {profile.goals}
        </p>
      ) : null}
    </div>
  ) : null;

  const actionCard = canRun ? (
    <section className="card stack" id={FIRST_MARKET_CHECK_ID} tabIndex={-1}>
      <h3>{label("ตรวจตลาด", "Check the market")}</h3>
      {summary}
      <form action={run} className="stack">
        <input type="hidden" name="request_key" value={requestKey} readOnly />
        <label className="field-stack">
          {hasProfile
            ? label("หัวข้อโฟกัส (ไม่บังคับ)", "Focus (optional)")
            : label("คุณขายอะไร", "What do you sell?")}
          <input
            name="topic"
            value={fields.topic}
            onChange={(event) => setFields({ ...fields, topic: event.target.value })}
            maxLength={hasProfile ? 256 : 64}
            required={!hasProfile}
            placeholder={
              hasProfile
                ? label(
                    "เว้นว่างเพื่อใช้ข้อมูลธุรกิจที่บันทึกไว้",
                    "Leave blank to use your saved business profile",
                  )
                : label("เช่น บรรจุภัณฑ์แบบเติม", "e.g. refillable packaging")
            }
          />
        </label>
        {!hasProfile ? (
          <>
            <label className="field-stack">
              {label("ลูกค้าเป้าหมาย", "Target customers")}
              <input
                name="buyers"
                value={fields.buyers}
                maxLength={64}
                onChange={(event) => setFields({ ...fields, buyers: event.target.value })}
                placeholder={label("เช่น โรงแรม", "e.g. hotels")}
              />
            </label>
            <label className="field-stack">
              {label("พื้นที่ที่ขาย", "Sales area")}
              <input
                name="market"
                value={fields.market}
                maxLength={64}
                onChange={(event) => setFields({ ...fields, market: event.target.value })}
                placeholder={label("เช่น สีลม", "e.g. Silom")}
              />
            </label>
            <label className="field-stack">
              {label("เว็บของคุณ (ถ้ามี)", "Your website (optional)")}
              <input
                name="website"
                value={fields.website}
                maxLength={54}
                onChange={(event) => setFields({ ...fields, website: event.target.value })}
                placeholder="example.com"
              />
            </label>
            <p className="chart-note">
              {label(
                "ระบุทั้งสามช่องถ้าต้องการให้ช่วยหาคู่แข่ง",
                "Fill in all three fields to look for possible competitors.",
              )}
            </p>
          </>
        ) : null}
        <p className="chart-note">
          {label(
            "ใช้เฉพาะข้อมูลที่ส่งไปค้นบนเว็บสาธารณะได้",
            "Use details you are comfortable sending to public search sources.",
          )}
        </p>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={pending || !requestKey || running}
        >
          {pending
            ? label("กำลังตรวจสอบ", "Checking…")
            : running
              ? label("กำลังตรวจอยู่แล้ว", "A check is already running")
              : scopeChanged
                ? label("สร้างรายงานใหม่", "Create a new brief")
                : result
                  ? label("ตรวจอัปเดต", "Check for updates")
                  : label("สร้างรายงานตลาด", "Create market brief")}
        </button>
      </form>
      {result?.status === "disabled" ? (
        <p>
          <a href="/live/sources">{label("ดูแหล่งค้นที่เปิดใช้ได้", "View available search sources")}</a>
        </p>
      ) : null}
    </section>
  ) : null;

  const panel = (
    <MarketBriefPanel
      result={result}
      plannedQuestions={plannedQuestions}
      scopeChanged={scopeChanged}
      th={th}
    />
  );

  return (
    <>
      {result ? (
        <>
          {panel}
          {actionCard}
        </>
      ) : (
        <>
          {actionCard}
          {panel}
        </>
      )}
      {canDecide &&
      !scopeChanged &&
      latest?.checkedAt === result?.checkedAt &&
      (result?.status === "found" || result?.status === "empty") ? (
        candidates.length ? (
          <MarketCandidates workspace={workspace} candidates={candidates} th={th} />
        ) : (
          <p className="chart-note">
            {!webEnabled
              ? label(
                  "เปิดแหล่งค้นเว็บเพื่อหาคู่แข่ง",
                  "Enable a web search source to look for competitors.",
                )
              : !targetComplete
                ? label(
                    "ระบุสิ่งที่ขาย ลูกค้า และพื้นที่เพื่อให้ช่วยหาคู่แข่ง",
                    "Specify what you sell, your buyers, and your sales area to look for competitors.",
                  )
                : label(
                    "ยังไม่มีคู่แข่งให้ยืนยันจากหลักฐานรอบนี้",
                    "There are no competitors to confirm from this check.",
                  )}
          </p>
        )
      ) : null}
    </>
  );
}
