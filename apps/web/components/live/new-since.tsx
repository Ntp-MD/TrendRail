"use client";

import { useEffect, useState } from "react";

import { useLang, useT } from "@/components/i18n/language-provider";
import { trTemplate } from "@/lib/i18n";
import { parseSeenAt, SEEN_EVENT, seenStorageKey } from "./items-freshness";

export type SlimItem = {
  id?: string | number | null;
  title: string;
  url: string;
  source: string;
  sourceLabel: string;
  created_at?: string | null;
};

/** "New since last visit" uses a local timestamp per scope; no server state needed. */
export function NewSinceVisit({
  items,
  scopeKey,
  preview,
}: {
  items: SlimItem[];
  scopeKey: string;
  preview: boolean;
}) {
  const lang = useLang();
  const t = useT();
  const key = seenStorageKey(scopeKey);
  const [seenAt, setSeenAt] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (preview) return;
    setSeenAt(parseSeenAt(localStorage.getItem(key)));
    setMounted(true);
  }, [key, preview]);

  if (!preview && !mounted) {
    return <div className="card new-since skeleton-card" aria-busy="true" />;
  }

  const fresh = seenAt
    ? items.filter((item) => (Date.parse(item.created_at || "") || 0) > seenAt)
    : items.slice(0, 20);
  const shown = [
    ...new Map(fresh.map((item) => [item.id ?? item.url ?? item.title, item] as const)).values(),
  ].slice(0, 6);

  function markSeen() {
    const now = Date.now();
    localStorage.setItem(key, String(now));
    setSeenAt(now);
    window.dispatchEvent(new Event(SEEN_EVENT));
  }

  return (
    <details className="card new-since">
      <summary className="new-since-summary">
        <div>
          <h3>{t("ใหม่ตั้งแต่ครั้งก่อน")}</h3>
          <span className="chart-note">
            {seenAt
              ? trTemplate(lang, "{count} รายการใหม่ตั้งแต่ {date}", {
                  count: String(fresh.length),
                  date: new Date(seenAt).toLocaleString(lang === "en" ? "en-US" : "th-TH"),
                })
              : trTemplate(lang, "ครั้งแรกในขอบเขตนี้ — แสดง {count} รายการล่าสุด", {
                  count: String(shown.length),
                })}
          </span>
        </div>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="new-since-head">
        <button className="btn btn-ghost" type="button" onClick={markSeen} disabled={preview}>
          {t("อัปเดตว่าอ่านแล้ว")}
        </button>
      </div>
      {shown.length ? (
        <ul className="latest-list">
          {shown.map((item) => (
            <li key={`${item.id ?? item.url ?? item.title}`}>
              <a href={preview ? undefined : item.url} target="_blank" rel="noopener noreferrer">
                {item.title}
              </a>
              <span>
                {item.sourceLabel}
                {item.created_at
                  ? ` · ${new Date(item.created_at).toLocaleDateString(
                      lang === "en" ? "en-US" : "th-TH",
                      {
                        day: "2-digit",
                        month: "short",
                      },
                    )}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">{t("ยังไม่มีรายการใหม่ในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา")}</div>
      )}
    </details>
  );
}
