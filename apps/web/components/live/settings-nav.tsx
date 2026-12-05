import Link from "next/link";
import type { ReactNode } from "react";

import { tr } from "@/lib/i18n";
import { type SettingsSection, settingsSectionHref } from "@/lib/settings-section";

const LABELS: Record<SettingsSection, string> = {
  account: "บัญชี",
  workspace: "Workspace",
  share: "การแชร์",
  data: "ข้อมูล",
  profiles: "โปรไฟล์คำค้น",
  jobs: "คิวงาน",
  business: "Business profile",
  brain: "สมอง AI",
  devices: "อุปกรณ์",
};

const ICONS: Record<SettingsSection, ReactNode> = {
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  workspace: <path d="M3 7h18M3 7v12h18V7M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />,
  share: (
    <>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
    </>
  ),
  data: (
    <path d="M4 6c0 1.66 3.58 3 8 3s8-1.34 8-3-3.58-3-8-3-8 1.34-8 3ZM4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
  ),
  profiles: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  jobs: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8v4l3 2" />,
  business: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4" />,
  brain: (
    <path d="M9.5 4a3.5 3.5 0 0 0-3.5 3.5c0 .7.2 1.3.5 1.9A3.5 3.5 0 0 0 5 12.5c0 1.4.8 2.6 2 3.1V17a3 3 0 0 0 5 2.2V4.5A2.5 2.5 0 0 0 9.5 4Zm5 0A2.5 2.5 0 0 0 12 4.5v14.7A3 3 0 0 0 17 17v-1.4a3.5 3.5 0 0 0 2-3.1 3.5 3.5 0 0 0-1.5-3.1c.3-.6.5-1.2.5-1.9A3.5 3.5 0 0 0 14.5 4Z" />
  ),
  devices: (
    <path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM10 17h4" />
  ),
};

const GROUPS: { label: string; sections: SettingsSection[] }[] = [
  { label: "ทั่วไป", sections: ["account", "workspace", "share", "data"] },
  { label: "คอลเลกชัน", sections: ["profiles", "jobs"] },
  { label: "AI และระบบ", sections: ["business", "brain", "devices"] },
];

export function SettingsNav({
  activeSection,
  showDevices,
  lang,
  canViewJobs = true,
}: {
  activeSection: SettingsSection | null;
  showDevices: boolean;
  lang: "th" | "en";
  canViewJobs?: boolean;
}) {
  return (
    <nav className="settings-nav" aria-label={tr(lang, "ส่วนของ Settings")}>
      <Link
        href="/live/settings?section=all"
        className={`settings-nav-link${activeSection === null ? " active" : ""}`}
        aria-current={activeSection === null ? "page" : undefined}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
        </svg>
        {tr(lang, "ทั้งหมด")}
      </Link>
      {GROUPS.map((group) => {
        const visible = group.sections.filter(
          (section) =>
            (showDevices || section !== "devices") && (canViewJobs || section !== "jobs"),
        );
        if (!visible.length) return null;
        return (
          <div className="settings-nav-group" key={group.label}>
            <span className="settings-nav-heading">{tr(lang, group.label)}</span>
            {visible.map((section) => (
              <Link
                key={section}
                href={settingsSectionHref(section)}
                className={`settings-nav-link${activeSection === section ? " active" : ""}`}
                aria-current={activeSection === section ? "page" : undefined}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  {ICONS[section]}
                </svg>
                {tr(lang, LABELS[section])}
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );
}
