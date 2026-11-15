"use client";

import { useEffect, useState } from "react";

const STALE_MS = 48 * 60 * 60 * 1000;

function relative(at: string): string {
  const then = Date.parse(at);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes} นาทีที่แล้ว`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} ชั่วโมงที่แล้ว`;
  return `${Math.round(hours / 24)} วันที่แล้ว`;
}

/** "Updated X ago" chip; client-side so the label stays fresh without a reload. */
export function Freshness({ at }: { at: string | null }) {
  const [label, setLabel] = useState("");

  useEffect(() => {
    if (!at) return;
    const update = () => setLabel(relative(at));
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [at]);

  if (!at) return null;
  const stale = Date.now() - Date.parse(at) > STALE_MS;
  return (
    <span
      className={`freshness${stale ? " stale" : ""}`}
      title={new Date(at).toLocaleString("th-TH")}
    >
      <i aria-hidden="true" />
      อัปเดต {label}
    </span>
  );
}
