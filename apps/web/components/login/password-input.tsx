"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/language-provider";

/** Password field with an accessible show/hide toggle (login form). */
export function PasswordInput({
  id = "login-password",
  disabled = false,
}: {
  id?: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const t = useT();
  const toggleLabel = visible ? t("ซ่อนรหัสผ่าน") : t("แสดงรหัสผ่าน");

  return (
    <span className="password-field">
      <input
        id={id}
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        placeholder={t("ป้อนรหัสผ่านของคุณ")}
        disabled={disabled}
        required
      />
      <button
        className="password-toggle"
        type="button"
        disabled={disabled}
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.5 0-10-7-10-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
            <path d="M1 1l22 22" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </span>
  );
}
