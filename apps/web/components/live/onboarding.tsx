"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/language-provider";

const VERSION = "v1";

function storageKey(accountId: string): string {
  return `trendrail-onboarding:${VERSION}:${accountId}`;
}

/** First-login explainer for the two core workspace actions. */
export function Onboarding({ accountId }: { accountId: string | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!accountId) return;
    try {
      if (!window.localStorage.getItem(storageKey(accountId))) setOpen(true);
    } catch {
      // Storage blocked: don't nag on every render.
    }
  }, [accountId]);

  useEffect(() => {
    if (!open) return;
    // Focus the dialog itself so assistive tech announces the heading and the box does not
    // scroll down to the primary button (which clipped the title).
    dialog.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function dismiss() {
    if (accountId) {
      try {
        window.localStorage.setItem(storageKey(accountId), "1");
      } catch {
        // Storage blocked: dismiss for this session only.
      }
    }
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="onboarding-backdrop">
      <section
        ref={dialog}
        tabIndex={-1}
        className="onboarding-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
      >
        <div className="onboarding-head">
          <span className="onboarding-eyebrow">TrendRail</span>
          <button
            className="btn btn-ghost notes-close"
            type="button"
            aria-label={t("ปิด")}
            onClick={dismiss}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <h2 id="onboarding-title">{t("ยินดีต้อนรับสู่ TrendRail")}</h2>
        <p className="onboarding-copy">{t("เริ่มต้นใช้งานใน 2 ขั้นตอน")}</p>

        <ol className="onboarding-steps">
          <li>
            <span className="onboarding-num">1</span>
            <div>
              <b>{t("สร้าง workspace")}</b>
              <p>{t("ใช้เมนู workspace ด้านบนเพื่อสลับ หรือสร้าง workspace ใหม่")}</p>
            </div>
          </li>
          <li>
            <span className="onboarding-num">2</span>
            <div>
              <b>{t("เชิญสมาชิก")}</b>
              <p>{t("ไปที่ Settings → Workspace members เพื่อสร้างลิงก์เชิญ (ต้องมี account อยู่แล้ว)")}</p>
            </div>
          </li>
        </ol>

        <p className="onboarding-note">{t("สร้าง workspace และแชร์ข้อมูลกับทีม/ลูกค้าได้จากที่เดียว")}</p>

        <div className="action-row cluster-end">
          <Link
            className="btn btn-ghost"
            href="/live/settings?section=workspace#workspace-manager"
            onClick={dismiss}
          >
            {t("ไปที่ Settings")}
          </Link>
          <button className="btn btn-primary" type="button" onClick={dismiss}>
            {t("เริ่มใช้งาน")}
          </button>
        </div>
      </section>
    </div>
  );
}
