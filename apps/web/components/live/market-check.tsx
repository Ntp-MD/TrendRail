"use client";

import { useActionState, useEffect, useState } from "react";

import type { BusinessProfile } from "@/lib/ai/contracts";
import { checkMarketSources } from "@/lib/analysis/check-market";
import type { MarketCandidate } from "@/lib/analysis/market-candidates";
import type { MarketQuestion } from "@/lib/analysis/market-plan";
import type { MarketBriefResult } from "@/lib/data/market-brief-runs";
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
  th,
}: {
  workspace: string;
  profile: BusinessProfile | null;
  latest: MarketBriefResult | null;
  plannedQuestions: MarketQuestion[];
  candidates: MarketCandidate[];
  canRun: boolean;
  canDecide: boolean;
  scopeChanged: boolean;
  th: boolean;
}) {
  const label = (thai: string, english: string) => (th ? thai : english);
  const [requestKey, setRequestKey] = useState("");
  useEffect(() => {
    setRequestKey(newRequestKey());
  }, []);
  const [result, run, pending] = useActionState<MarketBriefResult | null, FormData>(
    async (_previous, form) => {
      try {
        return await checkMarketSources(
          workspace,
          String(form.get("topic") ?? ""),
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
  const hasProfile = Boolean(profile?.products || profile?.audience || profile?.market);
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
    <section className="card stack">
      <h3>{label("ตรวจตลาด", "Check the market")}</h3>
      {summary}
      <form action={run} className="stack">
        <input type="hidden" name="request_key" value={requestKey} readOnly />
        <label className="field-stack">
          {hasProfile
            ? label("หัวข้อโฟกัส (ไม่บังคับ)", "Focus (optional)")
            : label("เล่าสั้นๆ ว่าคุณขายอะไรให้ใคร", "What do you sell, and to whom?")}
          <input
            name="topic"
            maxLength={256}
            placeholder={
              hasProfile
                ? label(
                    "เว้นว่างเพื่อใช้ข้อมูลธุรกิจที่บันทึกไว้",
                    "Leave blank to use your saved business profile",
                  )
                : label(
                    "เช่น ฉันขายบรรจุภัณฑ์เติมให้โรงแรม",
                    "e.g. I supply refillable packaging to hotels",
                  )
            }
          />
        </label>
        {!hasProfile ? (
          <p>
            <a href="/live/settings?section=business">
              {label(
                "บันทึกข้อมูลธุรกิจเพื่อใช้ครั้งต่อไป",
                "Save these details in the business profile for next time",
              )}
            </a>
          </p>
        ) : null}
        <button className="btn" type="submit" disabled={pending || !requestKey || running}>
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
      {canDecide ? (
        <MarketCandidates workspace={workspace} candidates={candidates} th={th} />
      ) : null}
    </>
  );
}
