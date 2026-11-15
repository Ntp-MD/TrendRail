"use client";

import { useEffect, useState } from "react";

export type SlimItem = {
  id?: string | number | null;
  title: string;
  url: string;
  source: string;
  sourceLabel: string;
  created_at?: string | null;
};

const prefix = "trendrail-seen:";

/** "New since last visit" uses a local timestamp per scope; no server state needed. */
export function NewSinceVisit({ items, scopeKey }: { items: SlimItem[]; scopeKey: string }) {
  const key = `${prefix}${scopeKey}`;
  const [seenAt, setSeenAt] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const saved = Number(localStorage.getItem(key));
    setSeenAt(Number.isFinite(saved) && saved > 0 ? saved : null);
    setMounted(true);
  }, [key]);

  if (!mounted) {
    return <div className="card new-since skeleton-card" aria-busy="true" />;
  }

  const fresh = seenAt
    ? items.filter((item) => (Date.parse(item.created_at || "") || 0) > seenAt)
    : items.slice(0, 20);
  const shown = fresh.slice(0, 6);

  function markSeen() {
    const now = Date.now();
    localStorage.setItem(key, String(now));
    setSeenAt(now);
  }

  return (
    <div className="card new-since">
      <div className="new-since-head">
        <div>
          <h3>ใหม่ตั้งแต่ครั้งก่อน</h3>
          <span className="chart-note">
            {seenAt
              ? `${fresh.length} รายการใหม่ตั้งแต่ ${new Date(seenAt).toLocaleString("th-TH")}`
              : `ครั้งแรกในขอบเขตนี้ — แสดง ${shown.length} รายการล่าสุด`}
          </span>
        </div>
        <button className="btn btn-ghost" type="button" onClick={markSeen}>
          อัปเดตว่าอ่านแล้ว
        </button>
      </div>
      {shown.length ? (
        <ul className="latest-list">
          {shown.map((item) => (
            <li key={item.id ?? item.url}>
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                {item.title}
              </a>
              <span>
                {item.sourceLabel}
                {item.created_at
                  ? ` · ${new Date(item.created_at).toLocaleDateString("th-TH", {
                      day: "2-digit",
                      month: "short",
                    })}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">ยังไม่มีรายการใหม่ในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา</div>
      )}
    </div>
  );
}
