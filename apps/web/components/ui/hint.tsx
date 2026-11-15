"use client";

import { useT } from "@/components/i18n/language-provider";

/** Small ? marker with a hover/focus hint, for copy that is too long inline. */
export function Hint({ text }: { text: string }) {
  const t = useT();
  const label = t(text);
  return (
    <button className="hint" type="button" aria-label={label} data-hint={label}>
      ?
    </button>
  );
}
