import "server-only";

import { cookies } from "next/headers";

import { LANG_COOKIE, type Lang, normalizeLang } from "@/lib/i18n";

export async function getLang(): Promise<Lang> {
  const store = await cookies();
  return normalizeLang(store.get(LANG_COOKIE)?.value);
}
