"use client";

import { useActionState } from "react";

import type { MarketCandidate } from "@/lib/analysis/market-candidates";
import { decideMarketCandidate } from "@/lib/analysis/market-decision";

function CandidateForm({
  workspace,
  candidate,
  th,
}: {
  workspace: string;
  candidate: MarketCandidate;
  th: boolean;
}) {
  const label = (thai: string, english: string) => (th ? thai : english);
  const [state, run, pending] = useActionState<string | null, FormData>(async (_previous, form) => {
    try {
      await decideMarketCandidate(
        workspace,
        String(form.get("finding_id") ?? ""),
        String(form.get("decision") ?? "") as "confirmed" | "dismissed",
      );
      return "saved";
    } catch {
      return "failed";
    }
  }, null);
  return (
    <article className="stack">
      <h4>
        <a href={candidate.url}>{candidate.name}</a>
      </h4>
      <small>
        {label("เหตุผลที่ตรง", "Overlap")}: {candidate.reason || label("ไม่ระบุ", "Not stated")}
      </small>
      <form action={run} className="action-row">
        <input type="hidden" name="finding_id" value={candidate.findingId} />
        <button className="btn" type="submit" name="decision" value="confirmed" disabled={pending}>
          {label("ยืนยันคู่แข่ง", "Confirm competitor")}
        </button>
        <button
          className="btn btn-ghost"
          type="submit"
          name="decision"
          value="dismissed"
          disabled={pending}
        >
          {label("ไม่ใช่", "Not a match")}
        </button>
      </form>
      {state === "failed" ? (
        <p role="status">{label("บันทึกคำตัดสินไม่ได้", "Could not save the decision.")}</p>
      ) : null}
      {state === "saved" ? <p role="status">{label("บันทึกแล้ว", "Saved.")}</p> : null}
    </article>
  );
}

export function MarketCandidates({
  workspace,
  candidates,
  th,
}: {
  workspace: string;
  candidates: MarketCandidate[];
  th: boolean;
}) {
  if (!candidates.length) return null;
  return (
    <section className="card stack">
      <h3>{th ? "คู่แข่งที่อาจเกี่ยวข้อง" : "Possible competitors"}</h3>
      <ul className="stack">
        {candidates.map((candidate) => (
          <li key={candidate.key}>
            <CandidateForm workspace={workspace} candidate={candidate} th={th} />
          </li>
        ))}
      </ul>
    </section>
  );
}
