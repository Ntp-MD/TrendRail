import Link from "next/link";

import { tr } from "@/lib/i18n";
import {
  SETTINGS_SECTIONS,
  type SettingsSection,
  settingsSectionHref,
} from "@/lib/settings-section";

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

export function SettingsNav({
  activeSection,
  showDevices,
  lang,
}: {
  activeSection: SettingsSection | null;
  showDevices: boolean;
  lang: "th" | "en";
}) {
  const sections = SETTINGS_SECTIONS.filter((section) => showDevices || section !== "devices");
  return (
    <nav className="settings-nav" aria-label={tr(lang, "ส่วนของ Settings")}>
      <Link
        href="/live/settings"
        className={`settings-nav-link${activeSection === null ? " active" : ""}`}
        aria-current={activeSection === null ? "page" : undefined}
      >
        {tr(lang, "ทั้งหมด")}
      </Link>
      {sections.map((section) => (
        <Link
          key={section}
          href={settingsSectionHref(section)}
          className={`settings-nav-link${activeSection === section ? " active" : ""}`}
          aria-current={activeSection === section ? "page" : undefined}
        >
          {tr(lang, LABELS[section])}
        </Link>
      ))}
    </nav>
  );
}
