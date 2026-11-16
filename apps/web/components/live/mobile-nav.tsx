"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/language-provider";

type NavItem = { href: string; label: string };

const RESEARCH: NavItem[] = [
  { href: "/live/items", label: "รายการทั้งหมด" },
  { href: "/live/terms", label: "คำยอดนิยม" },
  { href: "/live/ideas", label: "ไอเดียคอนเทนต์" },
];

const ADS: NavItem = { href: "/live/ads", label: "โฆษณา" };
const ARCHIVE: NavItem = { href: "/live/archive", label: "คลังเก็บ" };
const TRASH: NavItem = { href: "/live/trash", label: "ถังขยะ" };
const SETTINGS: NavItem = { href: "/live/settings", label: "ตั้งค่า" };
const COLLECTION: NavItem = { href: "/live/sources", label: "คอลเลกชัน" };

const RESEARCH_PANEL_ID = "mobile-research-panel";
const MORE_PANEL_ID = "mobile-more-panel";

function active(path: string, href: string): boolean {
  return href === "/live" ? path === "/live" : path === href || path.startsWith(`${href}/`);
}

function Chevron() {
  return (
    <svg
      className="chev"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function MobileNav({ writable = true }: { writable?: boolean }) {
  const t = useT();
  const path = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState<"research" | "more" | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const researchRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  const scopeParams = new URLSearchParams();
  for (const key of ["keyword", "days", "profile"]) {
    const value = search.get(key);
    if (value) scopeParams.set(key, value);
  }
  const scopeQuery = scopeParams.toString();
  const withScope = (href: string) => (scopeQuery ? `${href}?${scopeQuery}` : href);

  // Close a disclosure after navigating; the shell layout survives route changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally closes on every route change
  useEffect(() => {
    setOpen(null);
  }, [path]);

  // Clicking anywhere outside the bar dismisses the open disclosure.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Keep the current page visible if the bar itself has to scroll on a narrow phone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-scroll whenever the route changes
  useEffect(() => {
    const nav = navRef.current;
    if (nav && nav.scrollWidth > nav.clientWidth) {
      nav.querySelector(":scope > .active")?.scrollIntoView({ block: "nearest", inline: "center" });
    }
  }, [path]);

  const researchActive = RESEARCH.some((item) => active(path, item.href));
  const moreActive = [ADS, ARCHIVE, TRASH, ...(writable ? [SETTINGS] : [])].some((item) =>
    active(path, item.href),
  );

  const close = (returnFocus: boolean) => {
    const trigger = open === "research" ? researchRef : moreRef;
    setOpen(null);
    if (returnFocus) trigger.current?.focus();
  };

  return (
    <nav
      className="mobile-nav"
      aria-label="Mobile"
      ref={navRef}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <Link
        href={withScope("/live")}
        className={path === "/live" ? "active" : undefined}
        aria-current={path === "/live" ? "page" : undefined}
      >
        {t("ภาพรวม")}
      </Link>
      <button
        type="button"
        ref={researchRef}
        className={researchActive || open === "research" ? "active" : undefined}
        aria-expanded={open === "research"}
        aria-controls={open === "research" ? RESEARCH_PANEL_ID : undefined}
        onClick={() => setOpen(open === "research" ? null : "research")}
      >
        {t("ค้นคว้า")}
        <Chevron />
      </button>
      {open === "research" ? (
        <div className="mobile-nav-panel" id={RESEARCH_PANEL_ID}>
          {RESEARCH.map((item) => (
            <Link
              key={item.href}
              href={withScope(item.href)}
              className={active(path, item.href) ? "active" : undefined}
              aria-current={active(path, item.href) ? "page" : undefined}
            >
              {t(item.label)}
            </Link>
          ))}
        </div>
      ) : null}
      <Link
        href={COLLECTION.href}
        className={active(path, COLLECTION.href) ? "active" : undefined}
        aria-current={active(path, COLLECTION.href) ? "page" : undefined}
      >
        {t(COLLECTION.label)}
      </Link>
      <button
        type="button"
        ref={moreRef}
        className={moreActive || open === "more" ? "active" : undefined}
        aria-expanded={open === "more"}
        aria-controls={open === "more" ? MORE_PANEL_ID : undefined}
        onClick={() => setOpen(open === "more" ? null : "more")}
      >
        {t("เพิ่มเติม")}
        <Chevron />
      </button>
      {open === "more" ? (
        <div className="mobile-nav-panel" id={MORE_PANEL_ID}>
          <Link
            href={ADS.href}
            className={active(path, ADS.href) ? "active" : undefined}
            aria-current={active(path, ADS.href) ? "page" : undefined}
          >
            {t(ADS.label)}
          </Link>
          <span className="nav-label">{t("คลัง")}</span>
          {[ARCHIVE, TRASH].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={active(path, item.href) ? "active" : undefined}
              aria-current={active(path, item.href) ? "page" : undefined}
            >
              {t(item.label)}
            </Link>
          ))}
          {writable ? (
            <>
              <hr className="divider" />
              <Link
                href={SETTINGS.href}
                className={active(path, SETTINGS.href) ? "active" : undefined}
                aria-current={active(path, SETTINGS.href) ? "page" : undefined}
              >
                {t(SETTINGS.label)}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}
