"use client";

import { usePathname } from "next/navigation";

const TITLES: [string, string][] = [
  ["/live/sources", "แหล่งข่าว"],
  ["/live/terms", "คำยอดนิยม"],
  ["/live/ideas", "ไอเดียคอนเทนต์"],
  ["/live/items", "รายการทั้งหมด"],
  ["/live/archive", "คลังเก็บ"],
  ["/live/ads", "โฆษณา"],
  ["/live/settings", "ตั้งค่า"],
  ["/live/trash", "ถังขยะ"],
  ["/live", "ภาพรวม"],
];

/** Page name in the topbar so the shell says where you are. */
export function PageTitle() {
  const path = usePathname();
  const title = TITLES.find(([href]) => path === href || path.startsWith(`${href}/`))?.[1];
  return <h1>{title ?? "TrendRail"}</h1>;
}
