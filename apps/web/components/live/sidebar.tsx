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
import { QueueBadge, useShowMonitor } from "./queue-activity";
import { SettingsLinks } from "./settings-links";
import { useDashboardPath } from "./use-dashboard-path";

const LazyPatchNotes = dynamic(() => import("./patch-notes").then((m) => m.PatchNotes), {
  ssr: false,
});

type NavItem = { href: string; label: string; icon: ReactNode };

/** Primary entry plus the Research group; these keep the keyword/day scope. */
const OVERVIEW: NavItem = {
  href: "/live",
  label: "ภาพรวม",
  icon: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />,
};

const RESEARCH: NavItem[] = [
  {
    href: "/live/items",
    label: "รายการทั้งหมด",
    icon: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  },
  {
    href: "/live/terms",
    label: "คำยอดนิยม",
    icon: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z" />,
  },
];

const MONITOR: NavItem = {
  href: "/live/monitor",
  label: "ติดตามราคา",
  icon: <path d="M3 17l6-6 4 4 8-8M14 7h7v7" />,
};

/** Ads stays top-level and workspace-wide. */
const ADS: NavItem = {
  href: "/live/ads",
  label: "โฆษณา",
  icon: <path d="M3 11l18-5-5 18-2.5-7.5L3 11z" />,
};

/** Workspace knowledge stays top-level and workspace-wide, like Ads. */
const KNOWLEDGE: NavItem = {
  href: "/live/knowledge",
  label: "ความรู้ Workspace",
  icon: <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />,
};

/** Collection keeps its three local destinations; each is a real focused URL. */
const COLLECTION: NavItem[] = [
  {
    href: "/live/settings?section=profiles",
    label: "โปรไฟล์คำค้น",
    icon: (
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    ),
  },
  {
    href: "/live/sources",
    label: "การเชื่อมต่อข้อมูล",
    icon: <path d="M4 7h16M4 7v13h16V7M4 7l2-4h12l2 4" />,
  },
  {
    href: "/live/settings?section=jobs",
    label: "คิวงาน",
    icon: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v4l3 2" />,
  },
];

const LIBRARY: NavItem[] = [
  {
    href: "/live/archive",
    label: "คลังเก็บ",
    icon: <path d="M3 4h18v5H3zM5 9v10h14V9M10 13h4" />,
  },
  {
    href: "/live/trash",
    label: "ถังขยะ",
    icon: (
      <path d="M3 6h18M8 6V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1M6 6l1 14h10l1-14M10 11v5M14 11v5" />
    ),
  },
];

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
      data-queue-target={item.href === "/live/settings?section=jobs" || undefined}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {item.icon}
      </svg>
      {t(item.label)}
      {item.href === "/live/settings?section=jobs" && <QueueBadge />}
      {badge === undefined ? null : <span className="badge-n">{badge}</span>}
    </Link>
  );
}

export function Sidebar({
  counts,
  writable = true,
  showMonitor: showMonitorProp = false,
  canViewQueue,
}: {
  counts: CountsRead;
  writable?: boolean;
  showMonitor?: boolean;
  canViewQueue?: boolean;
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
  // Keep the research scope when moving between Overview, Items, Terms and Ideas.
  const scopeParams = new URLSearchParams();
  for (const key of ["keyword", "days", "profile"]) {
    const value = search.get(key);
    if (value) scopeParams.set(key, value);
  }
  const scopeQuery = scopeParams.toString();
  // Section-only changes must move the Collection nav, not just the pathname.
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
  const [settingsOpen, setSettingsOpen] = useState(path === "/live/settings");
  const [notesLoaded, setNotesLoaded] = useState(false);
  useEffect(() => {
    setSettingsOpen(path === "/live/settings");
  }, [path]);

  const collectionCurrent = (href: string): boolean => {
    if (href === "/live/sources") return active(path, "/live/sources");
    const target = href.split("section=")[1];
    return path === "/live/settings" && resolvedSection === target;
  };
  return (
    <aside className="sidebar" id="workspace-sidebar">
      <div className="logo">
        <BrandLogo />
      </div>
      <nav className="nav" aria-label={lang === "th" ? "เมนูหลัก" : "Main navigation"}>
        <NavLink item={OVERVIEW} current={active(path, OVERVIEW.href)} query={scopeQuery} />
        {writable && (
          <>
            <div className="stack stack-xs">
              <span className="nav-label">{t("ค้นคว้า")}</span>
              {RESEARCH.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  current={active(path, item.href)}
                  badge={item.href === "/live/items" ? countsValue?.items : undefined}
                  query={scopeQuery}
                />
              ))}
              {showMonitor && <NavLink item={MONITOR} current={active(path, MONITOR.href)} />}
            </div>
            <div className="stack stack-xs">
              <span className="nav-label">{t("คอลเลกชัน")}</span>
              {COLLECTION.filter((item) =>
                item.href === "/live/settings?section=jobs" ? showQueue : true,
              ).map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  current={collectionCurrent(item.href)}
                  badge={item.href === "/live/sources" ? countsValue?.sources : undefined}
                />
              ))}
            </div>
            <NavLink item={ADS} current={active(path, ADS.href)} badge={countsValue?.ads} />
            <NavLink item={KNOWLEDGE} current={active(path, KNOWLEDGE.href)} />
            <div className="stack stack-xs">
              <span className="nav-label">{t("คลัง")}</span>
              {LIBRARY.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  current={active(path, item.href)}
                  badge={item.href === "/live/archive" ? countsValue?.archive : undefined}
                />
              ))}
            </div>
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
                  <SettingsLinks activeSection={resolvedSection} lang={lang} />
                </div>
              ) : null}
            </div>
          </>
        )}
      </nav>
      <footer className="sidebar-footer">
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
