import Link from "next/link";
import { tr } from "@/lib/i18n";
import { type SettingsSection, settingsSectionHref } from "@/lib/settings-section";

const LINKS: { section: SettingsSection; label: string }[] = [
  { section: "account", label: "บัญชี" },
  { section: "workspace", label: "Workspace" },
  { section: "share", label: "แชร์ให้ลูกค้า" },
  { section: "data", label: "ข้อมูล" },
  { section: "business", label: "Business profile" },
  { section: "brain", label: "สมอง AI" },
];

export function SettingsLinks({
  activeSection,
  lang,
  onNavigate,
}: {
  activeSection: SettingsSection | null;
  lang: "th" | "en";
  onNavigate?: () => void;
}) {
  return (
    <div className="settings-links">
      <Link
        href="/live/settings?section=all"
        className={`nav-sub-link${activeSection === null ? " active" : ""}`}
        aria-current={activeSection === null ? "page" : undefined}
        onClick={() => onNavigate?.()}
      >
        {tr(lang, "ทั้งหมด")}
      </Link>
      {LINKS.map((item) => {
        const current = activeSection === item.section;
        return (
          <Link
            key={item.section}
            href={settingsSectionHref(item.section)}
            className={`nav-sub-link${current ? " active" : ""}`}
            aria-current={current ? "page" : undefined}
            onClick={() => onNavigate?.()}
          >
            {tr(lang, item.label)}
          </Link>
        );
      })}
    </div>
  );
}
