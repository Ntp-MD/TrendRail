"use client";

import { useEffect, useState } from "react";

import type { ProactiveTrigger } from "@/lib/rail/jarvis-brain-core";

const DISMISS_KEY_PREFIX = "trendrail:raily-proactive-dismissed";

function dismissalKey(): string {
  return `${DISMISS_KEY_PREFIX}:${new Date().toISOString().slice(0, 10)}`;
}

function safeEvidenceUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  return /^https?:\/\/\S+$/i.test(raw.trim()) ? raw.trim() : null;
}

export type RailyProactiveStripProps = {
  triggers: readonly ProactiveTrigger[];
  lang: "th" | "en";
  onAskRaily: (prompt: string) => void;
};

export function RailyProactiveStrip({ triggers, lang, onAskRaily }: RailyProactiveStripProps) {
  const th = lang === "th";
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const [dismissedReady, setDismissedReady] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(dismissalKey());
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setDismissed(parsed.filter((item): item is string => typeof item === "string"));
        }
      }
    } catch {
      /* Private mode or malformed data: keep every trigger visible. */
    }
    setDismissedReady(true);
  }, []);

  useEffect(() => {
    if (!dismissedReady) return;
    try {
      window.localStorage.setItem(dismissalKey(), JSON.stringify(dismissed));
    } catch {
      /* Private mode: dismissing still hides the trigger for this render. */
    }
  }, [dismissed, dismissedReady]);

  function dismiss(triggerId: string) {
    setDismissed((prev) => (prev.includes(triggerId) ? prev : [...prev, triggerId]));
  }

  const visible = triggers.filter((trigger) => !dismissed.includes(trigger.id)).slice(0, 3);

  if (visible.length === 0) return null;

  return (
    <section className="bento-proactive-strip" aria-labelledby="raily-proactive-title">
      <div className="flex flex-col gap-2">
        <h2 id="raily-proactive-title" className="text-sm font-semibold">
          {th ? "สิ่งที่ Raily เห็นน่าจับตา" : "What Raily noticed"}
        </h2>
        <ul className="flex flex-col gap-2">
          {visible.map((trigger) => {
            const evidenceUrl = safeEvidenceUrl(trigger.evidenceUrl);
            const severityLabel =
              trigger.severity === "high"
                ? th
                  ? "สำคัญสูง"
                  : "High priority"
                : th
                  ? "น่าจับตา"
                  : "Worth a look";
            return (
              <li
                key={trigger.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        trigger.severity === "high"
                          ? "bento-dot bento-dot-orange"
                          : "bento-dot bento-dot-amber"
                      }
                      aria-hidden="true"
                    />
                    <span className="visually-hidden">{severityLabel}</span>
                    <h3 className="text-sm font-medium">
                      {th ? trigger.titleTh : trigger.titleEn}
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {th ? trigger.detailTh : trigger.detailEn}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onAskRaily(lang === "th" ? trigger.promptTh : trigger.promptEn)
                      }
                    >
                      {th ? "ให้ Raily จัดการ" : "Ask Raily"}
                    </button>
                    {evidenceUrl ? (
                      <a
                        href={evidenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bento-inverted-link text-xs"
                      >
                        {th ? "หลักฐาน" : "Evidence"}
                      </a>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  className="rail-icon-btn"
                  aria-label={
                    th ? `ปิดการแจ้งเตือน: ${trigger.titleTh}` : `Dismiss alert: ${trigger.titleEn}`
                  }
                  onClick={() => dismiss(trigger.id)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
