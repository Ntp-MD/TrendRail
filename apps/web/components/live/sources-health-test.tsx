"use client";

import { type ReactNode, useState } from "react";
import {
  type SourceProbeResult,
  testEnabledSources,
} from "@/app/live/(shell)/sources/probe-action";
import { useLang, useT } from "@/components/i18n/language-provider";
import { SubmitButton } from "@/components/submit-button";
import { isInlineSource, sourceLabel } from "@/lib/data/sources";
import { ProcessForm } from "./process-form";

function formatProbeSummary(result: SourceProbeResult, th: boolean): string[] {
  const parts: string[] = [];
  if (result.checked.length > 0) {
    const passed = result.checked.filter((entry) => entry.ok && entry.count > 0);
    const empty = result.checked.filter((entry) => entry.ok && entry.count === 0);
    const failed = result.checked.filter((entry) => !entry.ok);
    const readyCount = passed.length + empty.length;
    parts.push(
      th
        ? `ทดสอบแล้ว ${readyCount}/${result.checked.length} แหล่งพร้อมใช้`
        : `Tested ${readyCount}/${result.checked.length} ready`,
    );
    if (passed.length) {
      parts.push(passed.map((entry) => `${sourceLabel(entry.source)} (${entry.count})`).join(", "));
    }
    if (empty.length) {
      parts.push(
        `${th ? "ว่าง" : "Empty"}: ${empty.map((entry) => sourceLabel(entry.source)).join(", ")}`,
      );
    }
    if (failed.length) {
      const detail = failed
        .map((entry) => `${sourceLabel(entry.source)}${entry.error ? ` (${entry.error})` : ""}`)
        .join(", ");
      parts.push(`${th ? "ไม่สำเร็จ" : "Failed"}: ${detail}`);
    }
  } else {
    parts.push(th ? "ไม่มีแหล่งบนเว็บที่เปิดใช้งาน" : "No enabled web sources to test");
  }
  if (result.skipped.length > 0) {
    const names = result.skipped.map((id) => sourceLabel(id)).join(", ");
    parts.push(`${th ? "ข้าม (ต้องใช้ worker)" : "Skipped (worker-only)"}: ${names}`);
  }
  return parts;
}

/**
 * Toolbar action pair + live probe summary on `/live/sources`: runs read-only health
 * checks for enabled web sources alongside the "Go to Search Now" link.
 */
export function SourcesHealthTest({
  enabledSources,
  canTest,
  simulate = false,
  children,
}: {
  enabledSources: string[];
  canTest: boolean;
  simulate?: boolean;
  children?: ReactNode;
}) {
  const lang = useLang();
  const t = useT();
  const [result, setResult] = useState<SourceProbeResult | null>(null);

  async function runTest() {
    setResult(null);
    if (simulate) {
      const checked = enabledSources
        .filter((id) => isInlineSource(id))
        .map((source) => ({ source, ok: true, count: 5, error: null }));
      const skipped = enabledSources.filter((id) => !isInlineSource(id));
      setResult({ checked, skipped });
      return;
    }
    const next = await testEnabledSources();
    setResult(next);
  }

  const summary = result ? formatProbeSummary(result, lang === "th") : [];

  return (
    <>
      <div className="src-summary-actions">
        <ProcessForm
          action={runTest}
          className="src-summary-test-form"
          title="กำลังทดสอบแหล่งข้อมูลที่เปิดใช้งาน"
          subtitle="ตรวจสอบการเชื่อมต่อปลายทางโดยไม่บันทึกรายการ"
        >
          <SubmitButton
            className="btn btn-ghost"
            pendingTh="กำลังทดสอบแหล่งที่เปิดใช้…"
            disabled={!canTest || !enabledSources.length}
          >
            {t("ทดสอบแหล่งที่เปิดใช้")}
          </SubmitButton>
        </ProcessForm>
        {children}
      </div>
      {summary.length ? (
        <div className="src-summary-status" role="status">
          <p>{summary[0]}</p>
          {summary.length > 1 ? (
            <ul>
              {summary.slice(1).map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
