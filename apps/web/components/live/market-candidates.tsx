"use client";

import { useActionState } from "react";

import type { MarketCandidate } from "@/lib/analysis/market-candidates";
import { decideMarketCandidate } from "@/lib/analysis/market-decision";
import { formatDate } from "@/lib/format-date";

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
      <h4>{candidate.name}</h4>
      <small>
        {label("สินค้า", "Offer")} · {candidate.target.offer}
        {" · "}
        {label("ลูกค้า", "Buyers")} · {candidate.target.buyers}
        {" · "}
        {label("พื้นที่ที่หลักฐานระบุ", "Area shown in evidence")} ·{" "}
        {candidate.localArea
          ? th
            ? candidate.localArea.th
            : candidate.localArea.en
          : candidate.target.market}
      </small>
      {candidate.excerpt || candidate.corroboration ? (
        <details className="compact-disclosure">
          <summary>{label("อ่านข้อความจากต้นทาง", "Read the source excerpt")}</summary>
          {candidate.excerpt ? <blockquote>{candidate.excerpt}</blockquote> : null}
          {candidate.corroboration ? (
            <div className="stack">
              <p>
                <a href={candidate.corroboration.url}>{candidate.corroboration.title}</a>
                {" · "}
                {label("ตรวจเมื่อ", "Checked")}{" "}
                {formatDate(candidate.corroboration.observedAt, th ? "th" : "en")}
              </p>
              <blockquote>{candidate.corroboration.body}</blockquote>
            </div>
          ) : null}
        </details>
      ) : null}
      <p>
        <a href={candidate.url}>{candidate.title}</a>
        {candidate.checkedAt ? (
          <small>
            {" "}
            · {label("ตรวจเมื่อ", "Checked")} {formatDate(candidate.checkedAt, th ? "th" : "en")}
          </small>
        ) : null}
      </p>
      <form action={run} className="action-row">
        <input type="hidden" name="finding_id" value={candidate.findingId} />
        <button
          className="btn btn-primary"
          type="submit"
          name="decision"
          value="confirmed"
          disabled={pending}
        >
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
      {pending ? (
        <p role="status">{label("กำลังบันทึกคำตัดสิน…", "Saving decision…")}</p>
      ) : state === "failed" ? (
        <p role="status">{label("บันทึกคำตัดสินไม่ได้", "Could not save the decision.")}</p>
      ) : state === "saved" ? (
        <p role="status">{label("บันทึกแล้ว", "Saved.")}</p>
      ) : null}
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
      <p>
        {th
          ? "ตรวจหลักฐานก่อนกดยืนยันเพื่อติดตาม"
          : "Review the evidence before confirming a competitor to track."}
      </p>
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
