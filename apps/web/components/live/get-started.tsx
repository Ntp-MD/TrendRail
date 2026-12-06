"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/components/i18n/language-provider";
import {
  START_ACTIONS,
  START_HREFS,
  START_STEPS,
  type StartProgress,
  type StartStepKey,
  showsChecklist,
} from "@/lib/get-started-core";

const STEP_LABELS: Record<StartStepKey, string> = {
  items: "เก็บข้อมูลชุดแรก",
  profile: "กรอก Business profile",
  conclusion: "สร้างสรุป AI",
};

/** Authored tick, same 24px stroke geometry as the sidebar/nav icons. */
function DoneTick() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

/**
 * One checklist, two surfaces: the Overview card shows live progress, the sidebar
 * dialog is the same list without a progress read. Every row keeps its action link,
 * including completed ones, so a finished step still navigates to its section.
 * Reuses .onboarding-steps / .onboarding-num checklist list styles across both surfaces.
 */
function StepList({ progress, onNavigate }: { progress?: StartProgress; onNavigate?: () => void }) {
  const t = useT();
  return (
    <ol className="onboarding-steps has-action">
      {START_STEPS.map((key, index) => {
        const done = progress?.done[key] === true;
        return (
          <li key={key} className={done ? "is-done" : undefined}>
            <span className={done ? "onboarding-num is-done" : "onboarding-num"} aria-hidden="true">
              {done ? <DoneTick /> : index + 1}
            </span>
            <span className="start-label">
              {t(STEP_LABELS[key])}
              {done ? <span className="visually-hidden"> {t("เสร็จแล้ว")}</span> : null}
            </span>
            <Link className="start-go" href={START_HREFS[key]} onClick={onNavigate}>
              {t(START_ACTIONS[key])}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Overview card: live progress, hidden once everything is done. */
export function GetStartedCard({ progress }: { progress: StartProgress }) {
  const t = useT();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || !showsChecklist(progress)) return null;

  return (
    <div className="card start-card">
      <div className="card-head">
        <h3>
          {t("เริ่มใช้งาน")}{" "}
          <span className="chart-note start-count">
            {progress.completed}/{progress.total}
          </span>
        </h3>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDismissed(true)}>
          {t("ซ่อน")}
        </button>
      </div>
      <p className="chart-note chart-note-wrap">
        {t("ทำครบทุกข้อแล้ว AI จะรู้จักธุรกิจคุณและให้ผลลัพธ์ที่ตรงจุดขึ้น")}
      </p>
      <details className="compact-disclosure start-details">
        <summary>
          {t("ดูขั้นตอน")} · {progress.completed}/{progress.total}
        </summary>
        <StepList progress={progress} />
      </details>
    </div>
  );
}

/** Sidebar entry: opens the checklist as a dialog (portal keeps it above the shell). */
export function GetStartedButton({ progress }: { progress: StartProgress }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous && previous !== document.body && previous.isConnected) previous.focus();
    };
  }, [close, open]);

  return (
    <>
      <button
        className="btn btn-ghost ver-btn"
        type="button"
        ref={triggerRef}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t("เริ่มใช้งาน")}
      </button>
      {open &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-close; the dialog has its own close button
          <div className="loading-overlay" role="presentation" onClick={() => close(true)}>
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: only stops backdrop click bubbling; not an action */}
            <div
              className="loading-card notes-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="get-started-title"
              ref={dialogRef}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="notes-head">
                <div>
                  <div className="loading-title" id="get-started-title">
                    {t("เริ่มใช้งาน")}{" "}
                    <span className="chart-note start-count">
                      {progress.completed}/{progress.total}
                    </span>
                  </div>
                  <div className="loading-sub">
                    {t("ทำครบทุกข้อแล้ว AI จะรู้จักธุรกิจคุณและให้ผลลัพธ์ที่ตรงจุดขึ้น")}
                  </div>
                </div>
                <button
                  className="btn btn-ghost notes-close"
                  type="button"
                  aria-label={t("ปิด")}
                  ref={closeRef}
                  onClick={() => close(true)}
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
              <StepList progress={progress} onNavigate={() => close(true)} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
