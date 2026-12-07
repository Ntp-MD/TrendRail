"use client";

import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

type OverviewControlsProps = {
  lang: Lang;
  canCollect: boolean;
  canExport: boolean;
  activeFilterCount: number;
  csvHref: string;
  aiHref: string;
  collectSlot: ReactNode;
  filterSlot: ReactNode;
};

export function OverviewControls({
  lang,
  canCollect,
  canExport,
  activeFilterCount,
  csvHref,
  aiHref,
  collectSlot,
  filterSlot,
}: OverviewControlsProps) {
  return (
    <div className="overview-action-controls">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="overview-trigger-btn"
        popoverTarget="raily"
      >
        {lang === "th" ? "ถาม Raily" : "Ask Raily"}
      </Button>

      <Sheet>
        <SheetTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="overview-trigger-btn"
            />
          }
        >
          {lang === "th" ? "ตัวกรองและส่งออก" : "Filters & export"}
          {activeFilterCount > 0 ? (
            <Badge variant="secondary">{activeFilterCount}</Badge>
          ) : null}
        </SheetTrigger>
        <SheetContent side="right" className="overview-sheet-content">
          <SheetHeader>
            <SheetTitle>
              {lang === "th" ? "ตัวกรองและส่งออก" : "Filters & export"}
            </SheetTitle>
            <SheetDescription>
              {lang === "th"
                ? "ปรับตัวกรองและส่งออกข้อมูลตามที่เลือก"
                : "Adjust filters and export the selected data."}
            </SheetDescription>
          </SheetHeader>
          <div
            className="overview-sheet-body"
            id="overview-filters"
            tabIndex={-1}
          >
            {filterSlot}
          </div>
          {canExport ? (
            <>
              <Separator />
              <div className="overview-sheet-exports">
                <a className="btn btn-ghost btn-sm" href={csvHref}>
                  {lang === "th" ? "ส่งออก CSV" : "Export CSV"}
                </a>
                <a className="btn btn-ghost btn-sm" href={aiHref}>
                  {lang === "th" ? "ส่งออกสำหรับ AI" : "Export for AI"}
                </a>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {canCollect ? (
        <Sheet>
          <SheetTrigger
            render={
              <Button
                type="button"
                variant="default"
                size="sm"
                className="overview-trigger-btn"
              />
            }
          >
            {lang === "th" ? "เก็บข้อมูล" : "Collect now"}
          </SheetTrigger>
          <SheetContent side="right" className="overview-sheet-content">
            <SheetHeader>
              <SheetTitle>
                {lang === "th" ? "เก็บข้อมูล" : "Collect now"}
              </SheetTitle>
              <SheetDescription>
                {lang === "th"
                  ? "เลือกแหล่งข่าวและเริ่มเก็บข้อมูลสำหรับพื้นที่ทำงานนี้"
                  : "Choose sources and start collecting for this workspace."}
              </SheetDescription>
            </SheetHeader>
            <div
              className="overview-sheet-body"
              id="overview-collect"
              tabIndex={-1}
            >
              {collectSlot}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
