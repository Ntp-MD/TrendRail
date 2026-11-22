"use client";

import { usePathname } from "next/navigation";

/** The dashboard is also served at / through an internal rewrite. */
export function useDashboardPath() {
  const path = usePathname();
  return path === "/" ? "/live" : path;
}
