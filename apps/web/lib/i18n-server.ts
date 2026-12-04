import "server-only";

import { DEFAULT_LANG, type Lang } from "@/lib/i18n";

export async function getLang(): Promise<Lang> {
  return DEFAULT_LANG;
}
