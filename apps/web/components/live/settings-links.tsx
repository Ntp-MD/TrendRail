import Link from "next/link";
import type { MouseEvent } from "react";
import { tr } from "@/lib/i18n";
import { type SettingsSection, settingsSectionHref } from "@/lib/settings-section";
import { QueueBadge } from "./queue-activity";

type SettingsLinkItem = {
  href: string;
  label: string;
  section?: SettingsSection | "all";
  queue?: boolean;
};

const LINKS: SettingsLinkItem[] = [
  { href: settingsSectionHref("profiles"), label: "โปรไฟล์คำค้น", section: "profiles" },
  { href: "/live/sources", label: "การเชื่อมต่อข้อมูล" },
  { href: settingsSectionHref("jobs"), label: "คิวงาน", section: "jobs", queue: true },
  { href: settingsSectionHref("share"), label: "แชร์ให้ลูกค้า", section: "share" },
  { href: "/live/archive", label: "คลังเก็บ" },
  { href: "/live/trash", label: "ถังขยะ" },
  { href: settingsSectionHref("account"), label: "บัญชี", section: "account" },
  { href: settingsSectionHref("workspace"), label: "พื้นที่ทำงาน", section: "workspace" },
  { href: settingsSectionHref("data"), label: "ข้อมูล", section: "data" },
  { href: settingsSectionHref("brief"), label: "Morning Brief และแพ็กเกจ", section: "brief" },
];

export function SettingsLinks({
  activeSection,
  lang,
  onNavigate,
  showQueue = false,
  sourcesBadge,
  archiveBadge,
  currentPath,
}: {
  activeSection: SettingsSection | null;
  lang: "th" | "en";
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  showQueue?: boolean;
  sourcesBadge?: number;
  archiveBadge?: number;
  currentPath?: string;
}) {
  const allActive = currentPath
    ? currentPath === "/live/settings" && activeSection === null
    : activeSection === null;
  const itemActive = (item: SettingsLinkItem): boolean => {
    if (item.section === "all") return allActive;
    if (item.section) return activeSection === item.section;
    if (item.href === "/live/sources")
      return currentPath === "/live/sources" || Boolean(currentPath?.startsWith("/live/sources/"));
    if (item.href === "/live/archive")
      return currentPath === "/live/archive" || Boolean(currentPath?.startsWith("/live/archive/"));
    if (item.href === "/live/trash")
      return currentPath === "/live/trash" || Boolean(currentPath?.startsWith("/live/trash/"));
    return false;
  };
  const visibleLinks = LINKS.filter((item) => !item.queue || showQueue);
  return (
    <div className="settings-links">
      <Link
        href="/live/settings?section=all"
        className={`nav-sub-link${allActive ? " active" : ""}`}
        aria-current={allActive ? "page" : undefined}
        onClick={(event) => onNavigate?.(event)}
      >
        {tr(lang, "ทั้งหมด")}
      </Link>
      {visibleLinks.map((item) => {
        const current = itemActive(item);
        const badge =
          item.href === "/live/sources"
            ? sourcesBadge
            : item.href === "/live/archive"
              ? archiveBadge
              : undefined;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-sub-link${current ? " active" : ""}`}
            aria-current={current ? "page" : undefined}
            data-queue-target={item.queue || undefined}
            onClick={(event) => onNavigate?.(event)}
          >
            {tr(lang, item.label)}
            {item.queue ? <QueueBadge /> : null}
            {badge === undefined ? null : <span className="badge-n">{badge}</span>}
          </Link>
        );
      })}
    </div>
  );
}
