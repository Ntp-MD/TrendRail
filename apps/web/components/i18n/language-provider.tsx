"use client";

import { createContext, type ReactNode, useContext } from "react";

import { type Lang, tr } from "@/lib/i18n";

const LangContext = createContext<Lang>("en");

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

/** Translate a Thai source string; safe in both server parents and client components. */
export function useT(): (thai: string) => string {
  const lang = useLang();
  return (thai: string) => tr(lang, thai);
}

/** Inline translated text without an extra wrapper element in SSR output. */
export function T({ th }: { th: string }) {
  const t = useT();
  return <>{t(th)}</>;
}
