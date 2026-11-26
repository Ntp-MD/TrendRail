"use client";

import Link from "next/link";
import { useState } from "react";
import {
  collectProfile,
  type ProfileCollection,
} from "@/app/live/(shell)/settings/collect-profile";
import { SubmitButton } from "@/components/submit-button";
import { sourceLabel } from "@/lib/data/sources";
import type { Lang } from "@/lib/i18n";
import { ProcessForm } from "./process-form";

export function ProfileCollect({
  profileId,
  keywords,
  lang,
  sample,
}: {
  profileId: string;
  keywords: string[];
  lang: Lang;
  sample?: ProfileCollection;
}) {
  const th = lang === "th";
  const [summary, setSummary] = useState("");
  const [showItems, setShowItems] = useState(false);
  const [keyword, setKeyword] = useState("");
  async function collect() {
    let added = 0;
    let duplicates = 0;
    const issues = new Set<string>();
    const skipped = new Set<string>();
    setSummary("");
    setShowItems(false);
    const unique = new Map(keywords.map((q) => [q.trim().toLowerCase(), q]));
    for (const q of unique.values()) {
      setKeyword(q);
      if (!q.trim() || q.length > 256) {
        issues.add(th ? `คำค้นใช้ไม่ได้ (${q})` : `Unsupported keyword (${q})`);
        continue;
      }
      try {
        const result = sample ?? (await collectProfile(profileId, q));
        added += result.added;
        duplicates += result.duplicates;
        for (const id of result.skipped) skipped.add(sourceLabel(id));
        for (const id of result.failed) issues.add(`${sourceLabel(id)} (${q})`);
      } catch {
        issues.add(
          th
            ? `หยุดที่คำค้น “${q}” ตรวจสอบโปรไฟล์และสิทธิ์แล้วลองอีกครั้ง`
            : `Stopped at “${q}”. Check the profile and your access, then retry.`,
        );
        break;
      }
    }
    const counts = th
      ? `บันทึกใหม่ ${added} · ซ้ำ ${duplicates}`
      : `Saved ${added} · Duplicates ${duplicates}`;
    const notes = [counts];
    if (skipped.size)
      notes.push(`${th ? "ข้ามแหล่งที่ปิดหรือพักไว้" : "Disabled or paused"} · ${[...skipped].join(", ")}`);
    if (issues.size) notes.push(`${th ? "ไม่สำเร็จ" : "Failed"} · ${[...issues].join(", ")}`);
    setSummary(notes.join(" | "));
    setShowItems(added + duplicates > 0);
  }
  return (
    <div>
      <ProcessForm
        action={collect}
        title={th ? "กำลังเก็บข้อมูลบนเว็บ" : "Collecting on the web"}
        subtitle={keyword}
      >
        <SubmitButton
          className="mini-btn"
          pendingTh={th ? "กำลังค้นหา…" : "Searching…"}
          disabled={!keywords.length}
        >
          {th ? "เก็บข้อมูล" : "Collect"}
        </SubmitButton>
      </ProcessForm>
      <div role="status">
        {summary}{" "}
        {showItems && (
          <Link href={`/live/items?profile=${encodeURIComponent(profileId)}`}>
            {th ? "ดูรายการ" : "View items"}
          </Link>
        )}
      </div>
    </div>
  );
}
