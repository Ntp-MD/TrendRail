"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n/language-provider";
import { resolveSettingsSection } from "@/lib/settings-section";
import { LockedAnalysisLink } from "./locked-analysis-link";
import { QueueBadge, useShowMonitor } from "./queue-activity";
import { useDashboardPath } from "./use-dashboard-path";

type NavItem = { href: string; label: string };

const RESEARCH: NavItem[] = [
  { href: "/live/analysis", label: "พื้นที่ทำงานวิเคราะห์" },
  { href: "/live/items", label: "รายการทั้งหมด" },
  { href: "/live/terms", label: "คำยอดนิยม" },
  { href: "/live/ideas", label: "ไอเดียคอนเทนต์" },
  { href: "/live/plan", label: "แผนคอนเทนต์" },
];

const MONITOR: NavItem = { href: "/live/monitor", label: "ติดตามราคา" };

const ADS: NavItem = { href: "/live/ads", label: "โฆษณา" };
const ARCHIVE: NavItem = { href: "/live/archive", label: "คลังเก็บ" };
const TRASH: NavItem = { href: "/live/trash", label: "ถังขยะ" };
const SETTINGS: NavItem = { href: "/live/settings", label: "ตั้งค่า" };
const PROFILES: NavItem = { href: "/live/settings?section=profiles", label: "โปรไฟล์คำค้น" };
const SOURCES: NavItem = { href: "/live/sources", label: "การเชื่อมต่อข้อมูล" };
const JOBS: NavItem = { href: "/live/settings?section=jobs", label: "คิวงาน" };

const RESEARCH_PANEL_ID = "mobile-research-panel";
const COLLECTION_PANEL_ID = "mobile-collection-panel";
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

export function MobileNav({
  writable = true,
  collectionEntry = "sources",
  showMonitor: showMonitorProp = false,
  lockAnalysis = false,
}: {
  writable?: boolean;
  collectionEntry?: "profiles" | "sources";
  showMonitor?: boolean;
  lockAnalysis?: boolean;
}) {
  const contextShowMonitor = useShowMonitor();
  const showMonitor = showMonitorProp || contextShowMonitor;
  const t = useT();
  const lang = useLang();
  const path = useDashboardPath();
  const search = useSearchParams();
  const [open, setOpen] = useState<"research" | "collection" | "more" | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const researchRef = useRef<HTMLButtonElement>(null);
  const collectionRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const route = `${path}?${search.toString()}`;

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
  }, [route]);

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

  const researchItems = showMonitor ? [RESEARCH[0]!, MONITOR, ...RESEARCH.slice(1)] : RESEARCH;
  const researchActive = researchItems.some((item) => active(path, item.href));
  // Section-only changes decide whether Collection or Settings owns the active state.
  const resolvedSection =
    path === "/live/settings"
      ? resolveSettingsSection(search.get("section"), {
          passwordSet: search.get("passwordSet"),
          passwordError: search.get("passwordError"),
          workspaceInvite: search.get("workspaceInvite"),
          accountInvite: search.get("accountInvite"),
          workspaceError: search.get("workspaceError"),
          workspaceArchived: search.get("workspaceArchived"),
          workspaceRestored: search.get("workspaceRestored"),
          shareLink: search.get("shareLink"),
          collect: search.get("collect"),
          cancel: search.get("cancel"),
          error: search.get("error"),
        })
      : null;
  const collectionSectionActive =
    path === "/live/settings" && (resolvedSection === "profiles" || resolvedSection === "jobs");
  const collectionActive = active(path, "/live/sources") || collectionSectionActive;
  const settingsActive = path === "/live/settings" && !collectionSectionActive;
  const moreActive =
    [ADS, ARCHIVE, TRASH].some((item) => active(path, item.href)) || (writable && settingsActive);
  // Put the existing entry destination first without hiding the other collection pages.
  const collectionItems = writable
    ? collectionEntry === "profiles"
      ? [PROFILES, SOURCES, JOBS]
      : [SOURCES, PROFILES, JOBS]
    : [SOURCES];
  const collectionCurrent = (href: string): boolean =>
    href === SOURCES.href
      ? active(path, SOURCES.href)
      : path === "/live/settings" && resolvedSection === href.split("section=")[1];

  const close = (returnFocus: boolean) => {
    const trigger =
      open === "research" ? researchRef : open === "collection" ? collectionRef : moreRef;
    setOpen(null);
    if (returnFocus) trigger.current?.focus();
  };

  return (
    <nav
      className="mobile-nav"
      aria-label="Mobile"
      ref={navRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null);
      }}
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
        onClick={() => setOpen(null)}
      >
        {t("ภาพรวม")}
      </Link>
      <button
        type="button"
        ref={researchRef}
        className={researchActive ? "active" : undefined}
        aria-expanded={open === "research"}
        aria-controls={open === "research" ? RESEARCH_PANEL_ID : undefined}
        onClick={() => setOpen(open === "research" ? null : "research")}
      >
        {t("ค้นคว้า")}
        <Chevron />
      </button>
      {open === "research" ? (
        <div className="mobile-nav-panel" id={RESEARCH_PANEL_ID}>
          {researchItems.map((item) =>
            lockAnalysis && item.href === "/live/analysis" ? (
              <LockedAnalysisLink
                key={item.href}
                label={t(item.label)}
                title={
                  lang === "th"
                    ? t(item.label) + " — ล็อกอยู่ อัปเกรดเพื่อปลดล็อก"
                    : t(item.label) + " — locked, upgrade to unlock"
                }
              />
            ) : (
              <Link
                key={item.href}
                href={item.href === MONITOR.href ? item.href : withScope(item.href)}
                className={active(path, item.href) ? "active" : undefined}
                aria-current={active(path, item.href) ? "page" : undefined}
                onClick={() => close(true)}
              >
                {t(item.label)}
              </Link>
            ),
          )}
        </div>
      ) : null}
      <button
        type="button"
        ref={collectionRef}
        data-queue-target={writable || undefined}
        className={collectionActive ? "active" : undefined}
        aria-expanded={open === "collection"}
        aria-controls={open === "collection" ? COLLECTION_PANEL_ID : undefined}
        onClick={() => setOpen(open === "collection" ? null : "collection")}
      >
        {t("คอลเลกชัน")}
        {writable && <QueueBadge />}
        <Chevron />
      </button>
      {open === "collection" ? (
        <div className="mobile-nav-panel" id={COLLECTION_PANEL_ID}>
          {collectionItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={collectionCurrent(item.href) ? "active" : undefined}
              aria-current={collectionCurrent(item.href) ? "page" : undefined}
              onClick={() => close(true)}
            >
              {t(item.label)}
              {item === JOBS && <QueueBadge />}
            </Link>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        ref={moreRef}
        className={moreActive ? "active" : undefined}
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
            onClick={() => close(true)}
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
              onClick={() => close(true)}
            >
              {t(item.label)}
            </Link>
          ))}
          {writable ? (
            <>
              <hr className="divider" />
              <Link
                href={SETTINGS.href}
                className={settingsActive ? "active" : undefined}
                aria-current={settingsActive ? "page" : undefined}
                onClick={() => close(true)}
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
