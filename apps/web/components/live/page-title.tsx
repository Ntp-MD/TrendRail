"use client";

import { useSearchParams } from "next/navigation";
import { useT } from "@/components/i18n/language-provider";
import { resolveSettingsSection, type SettingsSection } from "@/lib/settings-section";
import { useDashboardPath } from "./use-dashboard-path";

const TITLES: [string, string][] = [
  ["/live/sources", "การเชื่อมต่อข้อมูล"],
  ["/live/terms", "คำยอดนิยม"],
  ["/live/ideas", "ไอเดียคอนเทนต์"],
  ["/live/plan", "แผนคอนเทนต์"],
  ["/live/items", "รายการทั้งหมด"],
  ["/live/monitor", "ติดตามราคา"],
  ["/live/analysis", "พื้นที่ทำงานวิเคราะห์"],
  ["/live/archive", "คลังเก็บ"],
  ["/live/ads", "โฆษณา"],
  ["/live/settings", "ตั้งค่า"],
  ["/live/trash", "ถังขยะ"],
  ["/live", "ภาพรวม"],
];

/** Focused Settings section suffixes; resolved with the same rules as the Settings page. */
const SETTINGS_SECTION_TITLES: Record<SettingsSection, string> = {
  account: "บัญชี",
  workspace: "พื้นที่ทำงาน",
  share: "แชร์ให้ลูกค้า",
  data: "เครื่องมือข้อมูล",
  profiles: "โปรไฟล์คำค้น",
  jobs: "คิวงาน",
  business: "ข้อมูลธุรกิจ",
  brain: "สมอง AI",
  devices: "อุปกรณ์ที่จับคู่แล้ว",
};

/** Page name in the topbar so the shell says where you are. */
export function PageTitle() {
  const t = useT();
  const path = useDashboardPath();
  const params = useSearchParams();
  const base = TITLES.find(([href]) => path === href || path.startsWith(`${href}/`))?.[1];
  const section =
    path === "/live/settings"
      ? resolveSettingsSection(params.get("section"), {
          passwordSet: params.get("passwordSet"),
          passwordError: params.get("passwordError"),
          workspaceInvite: params.get("workspaceInvite"),
          accountInvite: params.get("accountInvite"),
          workspaceError: params.get("workspaceError"),
          workspaceArchived: params.get("workspaceArchived"),
          workspaceRestored: params.get("workspaceRestored"),
          shareLink: params.get("shareLink"),
          collect: params.get("collect"),
          cancel: params.get("cancel"),
          error: params.get("error"),
        })
      : null;

  if (base && section) {
    return (
      <h1>
        {t(base)} · {t(SETTINGS_SECTION_TITLES[section])}
      </h1>
    );
  }
  return <h1>{base ? t(base) : "TrendRail"}</h1>;
}
