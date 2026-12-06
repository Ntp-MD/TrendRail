"use client";

import { useState } from "react";
import type { Lang } from "@/lib/i18n";

export function SidebarToggle({ lang }: { lang: Lang }) {
  const [expanded, setExpanded] = useState(true);
  const label = lang === "th" ? "แถบนำทางด้านข้าง" : "Sidebar";
  return (
    <button
      className="icon-btn sidebar-toggle"
      type="button"
      title={label}
      aria-label={label}
      aria-controls="workspace-sidebar"
      aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M10 4v16" />
      </svg>
    </button>
  );
}
