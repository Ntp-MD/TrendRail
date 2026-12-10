"use client";

import { MessageSquare, MoreHorizontal, SlidersHorizontal, UserCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { Freshness } from "@/components/live/freshness";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Lang } from "@/lib/i18n";

export type ScopeRangeOption = {
  days: number;
  label: string;
  href: string;
  active: boolean;
};

type OverviewControlsProps = {
  lang: Lang;
  greeting: string;
  dateLabel: string;
  latestAt: string | null;
  workspaceName: string;
  personaReady: boolean;
  personaProducts: string;
  personaAudience: string;
  chatQuotaLabel: string;
  cronQuotaLabel: string;
  rangeOptions: ScopeRangeOption[];
  canCollect: boolean;
  activeFilterCount: number;
  collectSlot: ReactNode;
  filterSlot: ReactNode;
  exportLinksSlot?: ReactNode;
};

export function OverviewControls({
  lang,
  greeting,
  dateLabel,
  latestAt,
  workspaceName,
  personaReady,
  personaProducts,
  personaAudience,
  chatQuotaLabel,
  cronQuotaLabel,
  rangeOptions,
  canCollect,
  activeFilterCount,
  collectSlot,
  filterSlot,
  exportLinksSlot,
}: OverviewControlsProps) {
  const th = lang === "th";
  const [filterOpen, setFilterOpen] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);
  const [personaOpen, setPersonaOpen] = useState(false);
  const collectIntent = useSearchParams().get("collect");

  // Deep link from the Get Started checklist (/live?collect=1): open the existing
  // Collect sheet once, then consume the param so Escape/close stays closed and
  // Back does not reopen it. Requesting the link again re-presents collect=1, so
  // the effect runs again and reopens. Read-only viewers never get the sheet.
  useEffect(() => {
    if (collectIntent !== "1") return;
    if (canCollect) setCollectOpen(true);
    cleanCollectParam();
  }, [collectIntent, canCollect]);

  return (
    <header className="bento-header">
      <div className="bento-header-left">
        <h2 className="bento-greeting">{greeting}</h2>
        <div className="bento-header-meta">
          <span>{dateLabel}</span>
          <Freshness at={latestAt} />
        </div>
      </div>

      <div className="bento-header-actions">
        <nav className="bento-scope-pills" aria-label={th ? "ช่วงเวลาข้อมูล" : "Time scope"}>
          {rangeOptions.map((option) => (
            <Link
              key={option.days}
              href={option.href}
              className="bento-scope-pill"
              aria-current={option.active ? "page" : undefined}
              data-active={option.active ? "true" : undefined}
            >
              {option.label}
            </Link>
          ))}
        </nav>

        <Popover open={personaOpen} onOpenChange={setPersonaOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="bento-btn-pill bento-btn-outline hidden sm:inline-flex rounded-full border-[var(--bento-subtle-strong)] bg-[var(--bento-card)] text-[var(--bento-ink)] hover:bg-[var(--bento-subtle)]"
                aria-label={th ? "ข้อมูล Business Persona" : "Business Persona"}
              />
            }
          >
            <span
              className={`bento-dot ${personaReady ? "bento-dot-success" : "bento-dot-amber"}`}
              aria-hidden="true"
            />
            <span>{workspaceName}</span>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80">
            <PopoverHeader>
              <PopoverTitle className="flex items-center justify-between gap-2">
                <span>{workspaceName}</span>
                <Badge variant={personaReady ? "secondary" : "outline"}>
                  {personaReady
                    ? th
                      ? "Persona พร้อม"
                      : "Persona ready"
                    : th
                      ? "รอตั้งค่า"
                      : "Pending"}
                </Badge>
              </PopoverTitle>
              <PopoverDescription>
                {personaProducts || (th ? "ยังไม่ได้ระบุสินค้าและบริการ" : "Products not configured yet.")}
              </PopoverDescription>
            </PopoverHeader>
            {personaAudience ? (
              <p className="text-xs text-[var(--bento-muted)]">
                {th ? "กลุ่มเป้าหมาย: " : "Audience: "}
                {personaAudience}
              </p>
            ) : null}
            <Separator />
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--bento-muted)]">
              <span>{chatQuotaLabel}</span>
              <span>{cronQuotaLabel}</span>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Link
                href="/live/settings?section=business"
                className="btn btn-ghost btn-sm"
                onClick={() => setPersonaOpen(false)}
              >
                {th ? "ตั้งค่า Persona" : "Edit Persona"}
              </Link>
            </div>
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="bento-btn-pill bento-btn-outline hidden sm:inline-flex rounded-full border-[var(--bento-subtle-strong)] bg-[var(--bento-card)] text-[var(--bento-ink)] hover:bg-[var(--bento-subtle)]"
          popoverTarget="raily"
        >
          {th ? "ถาม Raily" : "Ask Raily"}
        </Button>

        <Popover open={filterOpen} onOpenChange={setFilterOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="bento-btn-icon hidden sm:inline-flex rounded-full border-[var(--bento-subtle-strong)] bg-[var(--bento-card)] text-[var(--bento-ink)] hover:bg-[var(--bento-subtle)]"
                aria-label={th ? "ตัวกรองและส่งออก" : "Filters and export"}
              />
            }
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            {activeFilterCount > 0 ? (
              <span className="bento-filter-count">{activeFilterCount}</span>
            ) : null}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 sm:w-96">
            <PopoverHeader>
              <PopoverTitle>{th ? "ตัวกรองและส่งออก" : "Filters & export"}</PopoverTitle>
              <PopoverDescription>
                {th
                  ? "กรองตามโปรไฟล์ คีย์เวิร์ด ช่วงเวลา และส่งออกข้อมูล"
                  : "Filter by profile, keyword, date range, and export."}
              </PopoverDescription>
            </PopoverHeader>
            <div className="overview-sheet-body" id="overview-filters" tabIndex={-1}>
              {filterSlot}
            </div>
            {exportLinksSlot ? (
              <>
                <Separator />
                {exportLinksSlot}
              </>
            ) : null}
          </PopoverContent>
        </Popover>

        {canCollect ? (
          <Sheet open={collectOpen} onOpenChange={setCollectOpen}>
            <SheetTrigger
              render={
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  id="bento-collect-trigger"
                  className="bento-btn-pill bento-btn-primary rounded-full bg-[var(--bento-inverted-bg)] text-[var(--bento-inverted-fg)] hover:opacity-90"
                />
              }
            >
              {th ? "เก็บข้อมูล" : "Collect"}
            </SheetTrigger>
            <SheetContent side="right" className="overview-sheet-content">
              <SheetHeader>
                <SheetTitle>{th ? "เก็บข้อมูล" : "Collect data"}</SheetTitle>
                <SheetDescription>
                  {th
                    ? "เลือกคำค้นและแหล่งข่าวเพื่อเก็บข้อมูลชุดใหม่"
                    : "Choose keywords and sources to collect a fresh batch."}
                </SheetDescription>
              </SheetHeader>
              <div className="overview-sheet-body" id="overview-collect" tabIndex={-1}>
                {collectSlot}
              </div>
            </SheetContent>
          </Sheet>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="bento-btn-icon inline-flex sm:hidden size-11 rounded-full border-[var(--bento-subtle-strong)] bg-[var(--bento-card)] text-[var(--bento-ink)] hover:bg-[var(--bento-subtle)]"
                aria-label={th ? "เมนูเพิ่มเติม" : "More actions"}
              />
            }
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                const panel = document.getElementById("raily") as HTMLElement | null;
                panel?.showPopover?.();
              }}
            >
              <MessageSquare className="size-4" aria-hidden="true" />
              <span>{th ? "ถาม Raily" : "Ask Raily"}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setFilterOpen(true)}>
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              <span>
                {th ? "ตัวกรองและส่งออก" : "Filters & export"}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setPersonaOpen(true)}>
              <UserCheck className="size-4" aria-hidden="true" />
              <span>{workspaceName}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

/** Remove only the collect intent param, preserving other params and the hash (as in use-job-progress). */
function cleanCollectParam() {
  const current = new URLSearchParams(window.location.search);
  if (current.get("collect") !== "1") return;
  current.delete("collect");
  const query = current.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
  );
}
