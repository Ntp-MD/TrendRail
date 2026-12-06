"use client";

import { useState } from "react";
import type { Lang } from "@/lib/i18n";

export function SidebarToggle({ lang }: { lang: Lang }) {
  const [expanded, setExpanded] = useState(true);
  const label =
    lang === "th"
      ? expanded
        ? "ซ่อนแถบข้าง"
        : "แสดงแถบข้าง"
      : expanded
        ? "Collapse sidebar"
        : "Expand sidebar";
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
      <span className="icon-swap" data-state={expanded ? "off" : "on"} aria-hidden="true">
        <svg
          className="icon-a"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M9 3v18" />
          <path d="m16 15-3-3 3-3" />
        </svg>
        <svg
          className="icon-b"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M9 3v18" />
          <path d="m14 9 3 3-3 3" />
        </svg>
      </span>
    </button>
  );
}
