"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { restoreItems } from "@/app/live/(shell)/items/actions";
import { useT } from "@/components/i18n/language-provider";
import { TOAST_COOKIE, type Toast } from "@/lib/toast-core";

const SHOW_MS = 4200;

/** Renders one server-action flash message, then clears the one-shot cookie. */
export function ToastHost({ toast }: { toast: Toast | null }) {
  const [current, setCurrent] = useState<Toast | null>(toast);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, startTransition] = useTransition();
  const t = useT();

  const clearCookie = useCallback(() => {
    document.cookie = `${TOAST_COOKIE}=; Max-Age=0; path=/`;
  }, []);

  const dismiss = useCallback(() => {
    setCurrent(null);
    clearCookie();
  }, [clearCookie]);

  const undo = useCallback(() => {
    const ids = current?.action?.ids;
    if (!ids?.length) return;
    startTransition(async () => {
      await restoreItems(ids);
      dismiss();
    });
  }, [current, dismiss]);

  useEffect(() => {
    setCurrent(toast);
    if (!toast) return;
    clearCookie();
    timer.current = setTimeout(() => setCurrent(null), SHOW_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [toast, clearCookie]);

  if (!current) return null;

  return (
    <div className={`toast toast-${current.kind}`} role="status" aria-live="polite">
      <span className="toast-icon" aria-hidden="true">
        {current.kind === "success" ? "✓" : current.kind === "error" ? "!" : "i"}
      </span>
      <span className="toast-message">{t(current.message)}</span>
      {current.action ? (
        <button
          className="toast-action"
          type="button"
          onClick={undo}
          disabled={pending}
          aria-label={t(current.action.label)}
        >
          {pending ? "…" : current.action.label}
        </button>
      ) : null}
      <button className="toast-close" type="button" onClick={dismiss} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
