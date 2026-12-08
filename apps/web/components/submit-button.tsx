"use client";

import type { CSSProperties, ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { useT } from "@/components/i18n/language-provider";

/**
 * Submit button with a built-in pending state for server-action forms.
 *
 * Drop it anywhere inside a `<form action={serverAction}>` (works from server
 * components too — only this button is a client component). While the form's
 * server action is in flight it disables the button, shows a spinner and
 * swaps the label for a pending message, so a slow sign-in / save / create
 * never looks like a dead click and can't be double-submitted.
 *
 * The pending message is a Thai source key passed through the i18n layer, so it
 * matches the rest of the UI in both languages.
 */
export function SubmitButton({
  children,
  className = "btn btn-primary",
  pendingTh = "กำลังดำเนินการ…",
  disabled,
  title,
  formAction,
  name,
  value,
  style,
}: {
  children: ReactNode;
  className?: string;
  /** Thai source key shown (translated) while the action is pending. */
  pendingTh?: string;
  disabled?: boolean;
  title?: string;
  formAction?: (formData: FormData) => void | Promise<void>;
  name?: string;
  value?: string | number;
  style?: CSSProperties;
}) {
  const t = useT();
  const { pending } = useFormStatus();
  const busy = pending;

  return (
    <button
      type="submit"
      className={className}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      title={title}
      formAction={formAction}
      name={name}
      value={value}
      style={style}
    >
      <span className="btn-submit-stack">
        <span className={busy ? "btn-submit-idle is-hidden" : "btn-submit-idle"}>{children}</span>
        {busy ? (
          <span className="btn-submit-busy">
            <Spinner />
            {t(pendingTh)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** Inline currentColor spinner; sized to sit inline with button text. */
export function Spinner() {
  return (
    <svg
      className="btn-spin"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="42"
        strokeDashoffset="14"
      />
    </svg>
  );
}
