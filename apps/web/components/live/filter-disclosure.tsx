"use client";

import { type ReactNode, useEffect, useState } from "react";

import { useT } from "@/components/i18n/language-provider";

/** Items filters disclosure: open on desktop, collapsed behind a summary on phones. */
export function FilterDisclosure({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const sync = () => setOpen(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return (
    <details
      className="items-filter-disclosure"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="items-filter-summary">{t("ตัวกรอง")}</summary>
      {children}
    </details>
  );
}
