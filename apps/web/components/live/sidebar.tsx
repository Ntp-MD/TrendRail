"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { useLang, useT } from "@/components/i18n/language-provider";
import type { CountsRead } from "@/lib/data/counts";
import { RELEASE_DATE, RELEASE_VERSION } from "@/lib/release";
import { resolveSettingsSection } from "@/lib/settings-section";
import { useShowMonitor } from "./queue-activity";
import { SettingsLinks } from "./settings-links";
import { useDashboardPath } from "./use-dashboard-path";

const LazyPatchNotes = dynamic(() => import("./patch-notes").then((m) => m.PatchNotes), {
  ssr: false,
});

type NavItem = { href: string; label: string; icon: ReactNode };

/** 4+1 top level: today overview, Raily chat, market disclosure, Brand Brain, settings disclosure. */
const OVERVIEW: NavItem = {
  href: "/live",
  label: "ภาพรวมวันนี้",
  icon: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />,
};

const CHAT: NavItem = {
  href: "/live/chat",
  label: "คุยกับ Raily",
  icon: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z" />,
};

const MARKET_ITEMS: NavItem = {
  href: "/live/items",
  label: "สัญญาณและคำยอดนิยม",
  icon: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
};

const MONITOR: NavItem = {
  href: "/live/monitor",
  label: "ติดตามราคา",
  icon: <path d="M3 17l6-6 4 4 8-8M14 7h7v7" />,
};

const ADS: NavItem = {
  href: "/live/ads",
  label: "โฆษณา",
  icon: <path d="M3 11l18-5-5 18-2.5-7.5L3 11z" />,
};

const KNOWLEDGE: NavItem = {
  href: "/live/knowledge",
  label: "สมองแบรนด์",
  icon: <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />,
};

const MARKET_ICON: ReactNode = (
  <>
    <path d="M3 17l6-6 4 4 8-8" />
    <path d="M14 7h7v7" />
  </>
);

const SETTINGS: NavItem = {
  href: "/live/settings",
  label: "ตั้งค่า",
  icon: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87 2 2 0 1 1-2.83 2.83 1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56 2 2 0 1 1-4 0 1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.87.34 2 2 0 1 1-2.83-2.83 1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.87 2 2 0 1 1 2.83-2.83 1.7 1.7 0 0 0 1.87.34 1.7 1.7 0 0 0 1.03-1.56 2 2 0 1 1 4 0 1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34 2 2 0 1 1 2.83 2.83 1.7 1.7 0 0 0-.34 1.87 1.7 1.7 0 0 0 1.56 1.03 2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.56 1.03z" />
    </>
  ),
};

const MARKET_PATHS = ["/live/items", "/live/terms", "/live/monitor", "/live/ads"];

function isMarketPath(path: string): boolean {
  return MARKET_PATHS.some((href) => path === href || path.startsWith(`${href}/`));
}

function active(path: string, href: string): boolean {
  return href === "/live" ? path === "/live" : path === href || path.startsWith(`${href}/`);
}

function NavLink({
  item,
  current,
  badge,
  query,
}: {
  item: NavItem;
  current: boolean;
  badge?: number;
  query?: string;
}) {
  const t = useT();
  const [pathname, hash] = item.href.split("#", 2);
  return (
    <Link
      href={query ? `${pathname}?${query}${hash ? `#${hash}` : ""}` : item.href}
      className={current ? "active" : ""}
      aria-current={current ? "page" : undefined}
      onNavigate={
        hash === "raily" ? () => window.dispatchEvent(new Event("raily:open")) : undefined
      }
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {item.icon}
      </svg>
      {t(item.label)}
      {badge === undefined ? null : <span className="badge-n">{badge}</span>}
    </Link>
  );
}

export function Sidebar({
  counts,
  writable = true,
  showMonitor: showMonitorProp = false,
  canViewQueue,
  showAdmin = false,
}: {
  counts: CountsRead;
  writable?: boolean;
  showMonitor?: boolean;
  canViewQueue?: boolean;
  showAdmin?: boolean;
}) {
  // Successful reads render numeric badges, including exact zero. Failed or
  // unavailable reads keep every link and simply omit the badge.
  const countsValue = counts.status === "ok" ? counts.value : null;
  const contextShowMonitor = useShowMonitor();
  const showMonitor = showMonitorProp || contextShowMonitor;
  // Queue discovery follows collect.run, not deployment variant. Defaults to
  // writable so older callers and unit tests keep working.
  const showQueue = canViewQueue ?? writable;
  const t = useT();
  const lang = useLang();
  const path = useDashboardPath();
  const search = useSearchParams();
  // Keep the research scope when moving between Overview and market signals.
  const scopeParams = new URLSearchParams();
  for (const key of ["keyword", "days", "profile"]) {
    const value = search.get(key);
    if (value) scopeParams.set(key, value);
  }
  const scopeQuery = scopeParams.toString();
  // Section-only changes must move the Settings nav, not just the pathname.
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
  const [marketOpen, setMarketOpen] = useState(isMarketPath(path));
  const [settingsOpen, setSettingsOpen] = useState(path === "/live/settings");
  const [notesLoaded, setNotesLoaded] = useState(false);
  useEffect(() => {
    setMarketOpen(isMarketPath(path));
  }, [path]);
  useEffect(() => {
    setSettingsOpen(path === "/live/settings");
  }, [path]);

  return (
    <aside className="sidebar" id="workspace-sidebar">
      <div className="logo">
        <BrandLogo />
      </div>
      <nav className="nav" aria-label={lang === "th" ? "เมนูหลัก" : "Main navigation"}>
        <NavLink item={OVERVIEW} current={active(path, OVERVIEW.href)} query={scopeQuery} />
        <NavLink item={CHAT} current={active(path, CHAT.href)} />
        <div className="stack stack-xs">
          <button
            type="button"
            className="nav-settings-toggle"
            aria-expanded={marketOpen}
            aria-controls="sidebar-market-links"
            onClick={() => setMarketOpen((value) => !value)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              {MARKET_ICON}
            </svg>
            {t("ตลาดและคู่แข่ง")}
            <svg
              className="nav-chevron"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {marketOpen ? (
            <div id="sidebar-market-links" className="settings-links">
              <NavLink
                item={MARKET_ITEMS}
                current={active(path, MARKET_ITEMS.href) || path === "/live/terms"}
                badge={countsValue?.items}
                query={scopeQuery}
              />
              {showMonitor || writable ? (
                <NavLink item={MONITOR} current={active(path, MONITOR.href)} />
              ) : null}
              <NavLink item={ADS} current={active(path, ADS.href)} badge={countsValue?.ads} />
            </div>
          ) : null}
        </div>
        <NavLink item={KNOWLEDGE} current={active(path, KNOWLEDGE.href)} />
        <div className="stack stack-xs nav-settings">
          <button
            type="button"
            className="nav-settings-toggle"
            aria-expanded={settingsOpen}
            aria-controls="sidebar-settings-links"
            onClick={() => setSettingsOpen((value) => !value)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              {SETTINGS.icon}
            </svg>
            {t(SETTINGS.label)}
            <svg
              className="nav-chevron"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {settingsOpen ? (
            <div id="sidebar-settings-links">
              <SettingsLinks
                activeSection={resolvedSection}
                lang={lang}
                showQueue={showQueue}
                sourcesBadge={countsValue?.sources}
                archiveBadge={countsValue?.archive}
                currentPath={path}
              />
            </div>
          ) : null}
        </div>
      </nav>
      <footer className="sidebar-footer">
        {showAdmin === true ? (
          <Link
            className="ver-legal"
            href="/admin"
            aria-label={lang === "th" ? "คอนโซลเจ้าของ" : "Owner Console"}
          >
            {lang === "th" ? "คอนโซลเจ้าของ" : "Owner Console"}
          </Link>
        ) : null}
        <div className="sidebar-release">
          <span title={RELEASE_DATE}>
            <span className="visually-hidden">{t("เวอร์ชัน")} </span>v{RELEASE_VERSION}
          </span>
          {notesLoaded ? (
            <LazyPatchNotes initialOpen />
          ) : (
            <button
              type="button"
              className="btn btn-ghost ver-btn"
              aria-haspopup="dialog"
              onClick={() => setNotesLoaded(true)}
            >
              {t("บันทึกการอัปเดต")}
            </button>
          )}
        </div>
        <Link className="ver-legal" href="/privacy">
          {lang === "th" ? "ความเป็นส่วนตัวและคุกกี้" : "Privacy & cookies"}
        </Link>
      </footer>
    </aside>
  );
}
