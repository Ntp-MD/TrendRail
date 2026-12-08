"use client";

import { useRouter } from "next/navigation";

import { useLang } from "@/components/i18n/language-provider";
import { LANG_COOKIE, type Lang } from "@/lib/i18n";

/** Persist the language and re-render the server tree with the new copy. */
export function LanguageToggle() {
  const lang = useLang();
  const router = useRouter();
  const next: Lang = lang === "en" ? "th" : "en";
  const label = lang === "en" ? "Switch to Thai" : "สลับเป็นภาษาอังกฤษ";

  function switchLang() {
    // biome-ignore lint/suspicious/noDocumentCookie: client-written cookie lets the server shell render the chosen language on the next request
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    router.refresh();
  }

  return (
    <button
      type="button"
      className="icon-btn lang-toggle"
      onClick={switchLang}
      title={label}
      aria-label={label}
    >
      <span aria-hidden="true">{next === "th" ? "TH" : "EN"}</span>
    </button>
  );
}
