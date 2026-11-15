"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { useT } from "@/components/i18n/language-provider";

const ITEMS = [
  { href: "/live", label: "ภาพรวม" },
  { href: "/live/items", label: "รายการ" },
  { href: "/live/terms", label: "คำยอดนิยม" },
  { href: "/live/ideas", label: "ไอเดีย" },
  { href: "/live/ads", label: "โฆษณา" },
  { href: "/live/archive", label: "คลังเก็บ" },
  { href: "/live/sources", label: "แหล่งข่าว" },
];

// Same roadmap teasers as the desktop sidebar (owner decision 2026-11-14).
const LOCKED = [{ label: "Calendar" }, { label: "Reports" }];

function LockIcon() {
  return (
    <svg
      className="lock-ico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="4" y="10.5" width="16" height="9.5" rx="2" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </svg>
  );
}

export function MobileNav({ writable = true }: { writable?: boolean }) {
  const t = useT();
  const path = usePathname();
  const search = useSearchParams();
  const navRef = useRef<HTMLElement>(null);

  const scopeParams = new URLSearchParams();
  for (const key of ["keyword", "days", "profile"]) {
    const value = search.get(key);
    if (value) scopeParams.set(key, value);
  }
  const scopeQuery = scopeParams.toString();
  const withScope = (href: string) => (scopeQuery ? `${href}?${scopeQuery}` : href);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-scroll whenever the route changes
  useEffect(() => {
    // Keep the current page visible when the strip overflows on a phone.
    navRef.current
      ?.querySelector(".active")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);

  return (
    <nav className="mobile-nav" aria-label="Mobile" ref={navRef}>
      {ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href === "/live/ads" ? item.href : withScope(item.href)}
          className={path === item.href ? "active" : undefined}
          aria-current={path === item.href ? "page" : undefined}
        >
          {t(item.label)}
        </Link>
      ))}
      {LOCKED.map((item) => (
        <span key={item.label} className="locked" aria-disabled="true" title="Coming soon">
          {item.label}
          <LockIcon />
        </span>
      ))}
      {writable ? (
        <Link
          href="/live/settings"
          className={path === "/live/settings" ? "active" : undefined}
          aria-current={path === "/live/settings" ? "page" : undefined}
        >
          {t("ตั้งค่า")}
        </Link>
      ) : null}
    </nav>
  );
}
