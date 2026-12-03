"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/language-provider";
import { FIRST_MARKET_CHECK_ID } from "@/lib/get-started-core";

const VERSION = "v1";

function storageKey(accountId: string): string {
  return `trendrail-onboarding:${VERSION}:${accountId}`;
}

export function Onboarding({ accountId, canRun }: { accountId: string | null; canRun: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLElement>(null);

  useEffect(() => {
    if (accountId !== "mockup-get-started") return;
    try {
      if (!window.localStorage.getItem(storageKey(accountId))) setOpen(true);
    } catch {
      // Storage blocked: don't nag on every render.
    }
  }, [accountId]);

  const dismiss = useCallback(() => {
    if (accountId) {
      try {
        window.localStorage.setItem(storageKey(accountId), "1");
      } catch {
        // Storage blocked: dismiss for this session only.
      }
    }
    setOpen(false);
  }, [accountId]);

  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    const previous = document.activeElement;
    modal.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
      if (event.key !== "Tab") return;
      const controls = Array.from(modal.querySelectorAll<HTMLElement>("a[href], button"));
      const first = controls[0];
      const last = controls.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === modal)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (document.activeElement === document.body && previous instanceof HTMLElement)
        previous.focus({ preventScroll: true });
    };
  }, [dismiss, open]);

  if (!open) return null;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: decorative overlay backdrop; Escape on the dialog already dismisses
    <div
      className="onboarding-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Escape" || event.key === "Enter") dismiss();
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        className="onboarding-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
      >
        <div className="onboarding-head">
          <h2 id="onboarding-title">{t("ยินดีต้อนรับสู่ TrendRail")}</h2>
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
        <div className="onboarding-choice">
          <p className="onboarding-copy">
          {canRun
            ? t("เริ่มจากสิ่งที่คุณขาย ลูกค้าที่ต้องการ และพื้นที่ที่ขาย แล้วดูข้อมูลตลาดและคู่แข่งพร้อมหลักฐาน")
            : t("ดูข้อมูลตลาดและคู่แข่งที่ทีมของคุณติดตามจากหน้าภาพรวม")}
        </p>

        <div className="action-row cluster-end">
          <button className="btn btn-ghost" type="button" onClick={dismiss}>
            {t("ไว้ทีหลัง")}
          </button>
          <Link
            className="btn btn-primary"
            href={canRun ? `/live#${FIRST_MARKET_CHECK_ID}` : "/live"}
            onClick={dismiss}
          >
            {canRun ? t("ตรวจตลาดครั้งแรก") : t("ดูภาพรวม")}
          </Link>
        </div>
        </div>
      </section>
    </div>
  );
}
