"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/components/i18n/language-provider";
import { LANG_COOKIE, type Lang } from "@/lib/i18n";

/** Persist the language and re-render the server tree with the new copy. */
export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const lang = useLang();
  const router = useRouter();
  const next: Lang = lang === "en" ? "th" : "en";

  function switchLang() {
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    router.refresh();
  }

  return (
    <button
      className={compact ? "lang-toggle lang-toggle-compact" : "lang-toggle"}
      type="button"
      onClick={switchLang}
      title={lang === "en" ? "สลับเป็นภาษาไทย" : "Switch to English"}
      aria-label={lang === "en" ? "สลับเป็นภาษาไทย" : "Switch to English"}
    >
      {lang === "en" ? "TH" : "EN"}
    </button>
  );
}
