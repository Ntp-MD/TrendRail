"use client";

import { useEffect, useState } from "react";

import { useLang, useT } from "@/components/i18n/language-provider";
import { trTemplate } from "@/lib/i18n";

/**
 * Shared with Overview's "New since last visit" card: one localStorage timestamp per scope
 * keeps both surfaces on the same visit. `scopeKey` is `<profile|all>|<keyword>|<days>`.
 */
export const SEEN_PREFIX = "trendrail-seen:";
/** Same-document broadcast so per-row badges clear when the count line marks the scope read. */
export const SEEN_EVENT = "trendrail-seen-updated";

export type FreshnessRow = { created_at?: string | null };

export function seenStorageKey(scopeKey: string): string {
  return `${SEEN_PREFIX}${scopeKey}`;
}

/** A stored timestamp; missing, zero, or garbage all mean "no previous visit". */
export function parseSeenAt(raw: string | null): number | null {
  const saved = Number(raw);
  return Number.isFinite(saved) && saved > 0 ? saved : null;
}

/** Rows collected after the last visit; a first visit (no stamp) treats every visible row as new. */
export function isNewSince(createdAt: string | null | undefined, seenAt: number | null): boolean {
  if (seenAt === null) return true;
  return (Date.parse(createdAt || "") || 0) > seenAt;
}

export function countNewSince(rows: FreshnessRow[], seenAt: number | null): number {
  return rows.filter((row) => isNewSince(row.created_at, seenAt)).length;
}

function readSeenAt(key: string): number | null {
  try {
    return parseSeenAt(localStorage.getItem(key));
  } catch {
    return null; // storage blocked (private mode); behave like a first visit
  }
}

/**
 * Count line above the All Items table. Marking the scope read stores the same timestamp
 * Overview uses and dispatches {@link SEEN_EVENT}, so row badges update without a reload.
 */
export function ItemsFreshness({ scopeKey, rows }: { scopeKey: string; rows: FreshnessRow[] }) {
  const lang = useLang();
  const t = useT();
  const key = seenStorageKey(scopeKey);
  const [seenAt, setSeenAt] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setSeenAt(readSeenAt(key));
    setMounted(true);
  }, [key]);

  const count = countNewSince(rows, seenAt);
  if (!rows.length) return null; // empty table already has its own empty state

  function markSeen() {
    const now = Date.now();
    try {
      localStorage.setItem(key, String(now));
    } catch {
      // Storage blocked: still clear the badges for this page view.
    }
    setSeenAt(now);
    window.dispatchEvent(new Event(SEEN_EVENT));
  }

  return (
    <div className="items-freshness">
      {!mounted ? (
        <span className="chart-note">&nbsp;</span>
      ) : count > 0 ? (
        <>
          <span className="chart-note">
            {trTemplate(lang, "{count} รายการใหม่ในช่วงที่แสดง", { count: String(count) })}
          </span>
          <button className="btn btn-ghost items-freshness-btn" type="button" onClick={markSeen}>
            {t("อัปเดตว่าอ่านแล้ว")}
          </button>
        </>
      ) : (
        <span className="chart-note">{t("ยังไม่มีรายการใหม่ในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา")}</span>
      )}
    </div>
  );
}

/** Per-row NEW marker; subscribes to the page's mark-as-read event so badges clear in place. */
export function FreshBadge({
  scopeKey,
  createdAt,
}: {
  scopeKey: string;
  createdAt?: string | null;
}) {
  const key = seenStorageKey(scopeKey);
  // `undefined` means not mounted yet: render nothing during SSR to avoid a hydration mismatch.
  const [seenAt, setSeenAt] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    const sync = () => setSeenAt(readSeenAt(key));
    sync();
    window.addEventListener(SEEN_EVENT, sync);
    return () => window.removeEventListener(SEEN_EVENT, sync);
  }, [key]);

  if (seenAt === undefined || !isNewSince(createdAt, seenAt)) return null;
  return <span className="pill pill-new">NEW</span>;
}
