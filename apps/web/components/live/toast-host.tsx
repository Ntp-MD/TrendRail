"use client";

import { useCallback, useEffect, useState, useTransition } from "react";

import { restoreItems } from "@/app/live/(shell)/items/actions";
import { useLang } from "@/components/i18n/language-provider";
import { Spinner } from "@/components/submit-button";
import { tr, trToast } from "@/lib/i18n";
import { TOAST_COOKIE, type Toast } from "@/lib/toast-core";

const SHOW_MS = 4200;

/** Renders one server-action flash message, then clears the one-shot cookie. */
export function ToastHost({ toast }: { toast: Toast | null }) {
  const [current, setCurrent] = useState<Toast | null>(toast);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pending, startTransition] = useTransition();
  const lang = useLang();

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
      try {
        await restoreItems(ids);
        dismiss();
      } catch {
        // Keep the toast visible so the owner can retry.
      }
    });
  }, [current, dismiss]);

  useEffect(() => {
    setCurrent(toast);
    if (!toast) return;
    clearCookie();
  }, [toast, clearCookie]);

  useEffect(() => {
    if (!current || hovered || focused || pending) return;
    const timer = setTimeout(() => setCurrent(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [current, focused, hovered, pending]);

  if (!current) return null;

  const actionLabel = current.action ? trToast(lang, current.action.label) : "";

  return (
    <div
      className={`toast toast-${current.kind}`}
      role={current.kind === "error" ? "alert" : "status"}
      aria-live={current.kind === "error" ? "assertive" : "polite"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <span className="toast-icon" aria-hidden="true">
        {current.kind === "success" ? "✓" : current.kind === "error" ? "!" : "i"}
      </span>
      <span className="toast-message">{trToast(lang, current.message)}</span>
      {current.action ? (
        <button
          className="toast-action"
          type="button"
          onClick={undo}
          disabled={pending}
          aria-label={actionLabel}
        >
          {pending ? <Spinner /> : actionLabel}
        </button>
      ) : null}
      <button
        className="toast-close"
        type="button"
        onClick={dismiss}
        aria-label={tr(lang, "ปิด")}
      >
        ×
      </button>
    </div>
  );
}
