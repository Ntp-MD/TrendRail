"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useT } from "@/components/i18n/language-provider";
import { resolveSettingsSection, type SettingsSection } from "@/lib/settings-section";
import { useDashboardPath } from "./use-dashboard-path";

const TITLES: [string, string][] = [
  ["/live/sources", "การเชื่อมต่อข้อมูล"],
  ["/live/terms", "คำยอดนิยม"],
  ["/live/items", "สัญญาณและคำยอดนิยม"],
  ["/live/monitor", "ติดตามราคา"],
  ["/live/archive", "คลังเก็บ"],
  ["/live/ads", "โฆษณา"],
  ["/live/settings", "ตั้งค่า"],
  ["/live/chat", "คุยกับ Raily"],
  ["/live/knowledge", "สมองแบรนด์"],
  ["/live/trash", "ถังขยะ"],
  ["/live", "ภาพรวมวันนี้"],
];

const SUBTITLES: [string, string][] = [
  ["/live/sources", "ตรวจสอบสถานะและตั้งค่าการเชื่อมต่อแหล่งข้อมูลทั้งหมด"],
  ["/live/terms", "คำและหัวข้อที่ถูกกล่าวถึงบ่อยที่สุดในช่วงเวลาที่เลือก"],
  ["/live/items", "สัญญาณตลาดล่าสุดและคำที่ถูกกล่าวถึงบ่อยในขอบเขตเดียวกัน"],
  ["/live/monitor", "ติดตามความเปลี่ยนแปลงของราคาเมนูและหลักฐานล่าสุด"],
  ["/live/archive", "รายการที่จัดเก็บไว้สำหรับอ้างอิงภายหลัง"],
  ["/live/ads", "รายการโฆษณาที่เก็บรวบรวมไว้ในพื้นที่ทำงาน"],
  ["/live/settings", "จัดการบัญชี พื้นที่ทำงาน โปรไฟล์คำค้น คิวงาน และสมอง AI"],
  ["/live/chat", "ถามจากตลาดกลางและเอกสารของแบรนด์ในคำตอบเดียว พร้อมแหล่งอ้างอิงที่ตรวจสอบได้"],
  ["/live/knowledge", "โปรไฟล์ธุรกิจ ไฟล์ของแบรนด์ และความจำ Raily ที่ช่วยให้คำตอบตรงแบรนด์มากขึ้น"],
  ["/live/trash", "รายการที่ลบชั่วคราว สามารถกู้คืนได้ภายใน 7 วัน"],
  ["/live", "สรุปสัญญาณตลาด งานที่ควรทำต่อ และคุยกับ Raily ในพื้นที่ทำงานเดียว"],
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
  brief: "Morning Brief และแพ็กเกจ",
  devices: "อุปกรณ์ที่จับคู่แล้ว",
};

function useResolvedRoute() {
  const path = useDashboardPath();
  const params = useSearchParams();
  const editing = /^\/live\/items\/[^/]+\/edit\/?$/.test(path);
  const base = editing
    ? "แก้ไขรายการ"
    : TITLES.find(([href]) => path === href || path.startsWith(`${href}/`))?.[1];
  const subtitle = editing
    ? undefined
    : SUBTITLES.find(([href]) => path === href || path.startsWith(`${href}/`))?.[1];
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
  return { base, subtitle, section };
}

/** Topbar breadcrumb showing TrendRail > Current section, matching Chronicle. */
export function TopbarBreadcrumb() {
  const t = useT();
  const { base, section } = useResolvedRoute();
  const currentBase = base ? t(base) : "Overview";
  return (
    <nav aria-label="Breadcrumb">
      <ol className="topbar-crumb">
        <li>
          <span className="topbar-crumb-root">TrendRail</span>
        </li>
        <li aria-hidden="true">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </li>
        <li>
          <span aria-current={base && section ? undefined : "page"}>{currentBase}</span>
        </li>
        {base && section ? (
          <>
            <li aria-hidden="true">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </li>
            <li>
              <span aria-current="page">{t(SETTINGS_SECTION_TITLES[section])}</span>
            </li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}

/** Page title + muted Chronicle subtitle above the workspace grid. */
export function PageTitle() {
  const t = useT();
  const { base, subtitle, section } = useResolvedRoute();

  const heading = base ? t(base) : "TrendRail";
  const pageTitle = base
    ? section
      ? `${t(base)} · ${t(SETTINGS_SECTION_TITLES[section])}`
      : t(base)
    : null;

  useEffect(() => {
    const title = pageTitle ? `${pageTitle} · TrendRail` : "TrendRail";

    const guardTitle = () => {
      const titles = document.head.querySelectorAll("title");
      const first = titles[0];

      if (!first) {
        document.title = title;
        return;
      }

      if (first.textContent !== title) {
        first.textContent = title;
      }

      for (const extra of Array.from(titles).slice(1)) {
        extra.remove();
      }
    };

    guardTitle();
    const observer = new MutationObserver(guardTitle);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, [pageTitle]);

  return (
    <div className="page-heading-copy">
      <h1>{heading}</h1>
      {subtitle && !section ? <p className="page-subtitle">{t(subtitle)}</p> : null}
    </div>
  );
}
