"use client";

import {
  Check,
  ExternalLink,
  Lightbulb,
  MoreHorizontal,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import {
  BentoCollectionActivity,
  type BentoDayBucket,
} from "@/components/live/collection-activity";
import {
  LeadStudio,
  type LeadStudioProps,
  type LeadTasksRenderContext,
} from "@/components/live/lead-studio";
import {
  type BentoCalendarDay,
  BentoCalendarTile,
  type BentoNewsRow,
  BentoNewsTableTile,
  BentoSignalTile,
} from "@/components/live/overview-workbench";
import { RailyBrainDrawer } from "@/components/live/raily-brain-drawer";
import { RailyProactiveStrip } from "@/components/live/raily-proactive-strip";
import { BentoWorldPulse } from "@/components/live/world-pulse-tile";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { WorldPulseSnapshot } from "@/lib/data/overview-pulse-core";
import type { Lang } from "@/lib/i18n";
import { decodeHtmlText, isSafeQuickLinkUrl, type TodoPriority } from "@/lib/lead/contracts";
import type { ProactiveTrigger } from "@/lib/rail/jarvis-brain-core";

const HORIZON_COPY: Record<
  "now" | "this_week" | "watch",
  { th: string; en: string; pill: string }
> = {
  now: { th: "ทำตอนนี้", en: "Now", pill: "pill pill-green lead-sug-badge" },
  this_week: { th: "สัปดาห์นี้", en: "This week", pill: "pill pill-yellow lead-sug-badge" },
  watch: { th: "จับตาต่อ", en: "Watch", pill: "pill pill-gray lead-sug-badge" },
};

const PRIORITY_COPY: Record<TodoPriority, { th: string; en: string; dot: string; pill: string }> = {
  high: { th: "สูง", en: "High", dot: "bento-dot-orange", pill: "pill pill-red" },
  medium: { th: "กลาง", en: "Medium", dot: "bento-dot-amber", pill: "pill pill-yellow" },
  low: { th: "ต่ำ", en: "Low", dot: "bento-dot-muted", pill: "pill pill-gray" },
};

function EvidenceLinks({ urls, lang }: { urls?: string[]; lang: Lang }) {
  const sources = [...new Set(urls?.filter(isSafeQuickLinkUrl))];
  if (!sources.length) return null;
  return (
    <div className="action-row">
      {sources.map((url, index) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm"
        >
          {lang === "th" ? "หลักฐาน" : "Source"} {index + 1} · {new URL(url).hostname}
        </a>
      ))}
    </div>
  );
}

function BentoTaskCheckbox({
  checked,
  disabled,
  label,
  mounted,
  onToggle,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  mounted: boolean;
  onToggle: (nextChecked: boolean) => void;
}) {
  if (mounted) {
    return (
      <Checkbox
        checked={checked}
        disabled={disabled}
        aria-label={label}
        className="bento-task-check mt-0.5 border-current/40 data-checked:border-[var(--bento-orange)] data-checked:bg-[var(--bento-orange)] data-checked:text-white"
        onCheckedChange={(next) => onToggle(Boolean(next))}
      />
    );
  }
  return (
    <button
      type="button"
      aria-pressed={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onToggle(!checked)}
      className="bento-task-check-fallback"
    >
      {checked ? <Check className="size-3" aria-hidden="true" /> : null}
    </button>
  );
}

function BentoTasksCard({
  ctx,
  lang,
  mounted,
}: {
  ctx: LeadTasksRenderContext;
  lang: Lang;
  mounted: boolean;
}) {
  const th = lang === "th";
  const [tasksModalOpen, setTasksModalOpen] = useState(false);
  const { todos, brief, canWrite, todoError, confirmedTodoId, toggleTodo } = ctx;
  const doneCount = todos.filter((item) => item.status === "done").length;
  const totalTodos = todos.length;
  const ringR = 16;
  const ringCirc = Number((2 * Math.PI * ringR).toFixed(2));
  const ringRatio = totalTodos > 0 ? doneCount / totalTodos : 0;
  const ringOffset = Number((ringCirc * (1 - ringRatio)).toFixed(2));
  const topTodos = todos.slice(0, 2);
  const topSuggestion = brief?.suggestions?.[0] ?? null;
  const topSuggestionUrls = (topSuggestion?.relatedUrls ?? []).filter(isSafeQuickLinkUrl);

  return (
    <section
      className="bento-tile bento-tile-inverted bento-span-3 bento-row-1 bento-tile-c"
      aria-labelledby="bento-tasks-title"
    >
      <div className="bento-tile-head">
        <div>
          <h3 id="bento-tasks-title" className="bento-tile-title">
            {th ? "ต้องทำวันนี้" : "Tasks today"}
          </h3>
          <p className="bento-inverted-muted">
            {th ? `เสร็จแล้ว ${doneCount}/${totalTodos}` : `${doneCount}/${totalTodos} done`}
          </p>
        </div>

        <div className="bento-ring-wrap" aria-hidden="true">
          <svg
            className="bento-ring-svg"
            viewBox="0 0 40 40"
            width="40"
            height="40"
            aria-hidden="true"
          >
            <circle className="bento-ring-track" cx="20" cy="20" r={ringR} />
            <circle
              className="bento-ring-progress"
              cx="20"
              cy="20"
              r={ringR}
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
            />
          </svg>
          <span className="bento-ring-text">
            {doneCount}/{totalTodos}
          </span>
        </div>
      </div>

      {todoError ? (
        <p className="notice notice-error text-xs" role="alert">
          {todoError}
        </p>
      ) : null}

      <div className="bento-task-list">
        {topTodos.length === 0 ? (
          <p className="bento-inverted-muted">
            {th ? "ยังไม่มีงานค้าง สั่ง Raily เพิ่มให้ได้" : "No tasks yet. Ask Raily to add one."}
          </p>
        ) : (
          topTodos.map((todo) => {
            const isDone = todo.status === "done";
            const isDismissed = todo.status === "dismissed";
            const pMeta = PRIORITY_COPY[todo.priority];
            const firstEvidence = (todo.evidenceUrls ?? []).find(isSafeQuickLinkUrl);
            return (
              <div
                key={todo.id}
                className={`bento-task-row${isDone || isDismissed ? " is-done" : ""}${
                  confirmedTodoId === todo.id ? " is-confirmed" : ""
                }`}
              >
                <BentoTaskCheckbox
                  checked={isDone}
                  disabled={!canWrite}
                  mounted={mounted}
                  label={decodeHtmlText(todo.title)}
                  onToggle={(nextChecked) =>
                    void toggleTodo(todo.id, nextChecked ? "done" : "pending")
                  }
                />
                <span className={`bento-dot mt-1.5 ${pMeta.dot}`} aria-hidden="true" />
                <div className="bento-task-copy">
                  <span className="bento-task-title">{decodeHtmlText(todo.title)}</span>
                  {firstEvidence ? (
                    <a
                      href={firstEvidence}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bento-task-source"
                    >
                      {new URL(firstEvidence).hostname}
                    </a>
                  ) : null}
                </div>
                {canWrite ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="bento-inverted-icon-btn max-lg:size-11 rounded-full"
                          aria-label={th ? "ตัวเลือกงาน" : "Task actions"}
                        />
                      }
                    >
                      <MoreHorizontal className="size-3.5" aria-hidden="true" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => void toggleTodo(todo.id, isDone ? "pending" : "done")}
                      >
                        {isDone ? (
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Check className="size-3.5" aria-hidden="true" />
                        )}
                        <span>{isDone ? (th ? "ทำต่อ" : "Reopen") : th ? "เสร็จแล้ว" : "Done"}</span>
                      </DropdownMenuItem>
                      {!isDismissed ? (
                        <DropdownMenuItem onClick={() => void toggleTodo(todo.id, "dismissed")}>
                          <SkipForward className="size-3.5" aria-hidden="true" />
                          <span>{th ? "ข้าม" : "Skip"}</span>
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div className="bento-task-footer">
        {topSuggestion ? (
          <div className="bento-suggestion-line">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      className="bento-suggestion-trigger"
                      onClick={() => setTasksModalOpen(true)}
                    />
                  }
                >
                  <Lightbulb className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{decodeHtmlText(topSuggestion.title)}</span>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs">
                  {decodeHtmlText(topSuggestion.rationale)}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            {topSuggestionUrls[0] ? (
              <a
                href={topSuggestionUrls[0]}
                target="_blank"
                rel="noopener noreferrer"
                className="bento-inverted-link"
                aria-label={th ? "หลักฐานคำแนะนำ Raily" : "Raily suggestion source"}
              >
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}

        <Dialog open={tasksModalOpen} onOpenChange={setTasksModalOpen}>
          <DialogTrigger
            render={
              <button type="button" className="bento-task-all-btn">
                {th ? `ดูทั้งหมด (${totalTodos})` : `View all (${totalTodos})`}
              </button>
            }
          />
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {th ? "รายการงานและคำแนะนำจาก Raily" : "Tasks & Raily suggestions"}
              </DialogTitle>
              <DialogDescription>
                {th
                  ? `เสร็จแล้ว ${doneCount} จาก ${totalTodos} รายการ`
                  : `${doneCount} of ${totalTodos} completed`}
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto overscroll-contain pr-1">
              <div className="flex flex-col gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {th ? "รายการงาน" : "To-dos"}
                </h4>
                {todos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {th ? "ยังไม่มีรายการงาน" : "No tasks yet."}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {todos.map((todo) => {
                      const pBadge = PRIORITY_COPY[todo.priority];
                      return (
                        <li
                          key={todo.id}
                          className="flex flex-col gap-2 rounded-xl border border-border p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <BentoTaskCheckbox
                                checked={todo.status === "done"}
                                disabled={!canWrite}
                                mounted={mounted}
                                label={decodeHtmlText(todo.title)}
                                onToggle={(nextChecked) =>
                                  void toggleTodo(todo.id, nextChecked ? "done" : "pending")
                                }
                              />
                              <div className="flex flex-col gap-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={pBadge.pill}>{th ? pBadge.th : pBadge.en}</span>
                                  <strong className="text-sm">{decodeHtmlText(todo.title)}</strong>
                                </div>
                                {todo.rationale ? (
                                  <p className="text-xs text-muted-foreground">
                                    {decodeHtmlText(todo.rationale)}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                            {canWrite && todo.status !== "dismissed" ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={() => void toggleTodo(todo.id, "dismissed")}
                              >
                                {th ? "ข้าม" : "Skip"}
                              </Button>
                            ) : null}
                          </div>
                          <EvidenceLinks urls={todo.evidenceUrls} lang={lang} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {brief?.suggestions?.length ? (
                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {th ? "คำแนะนำจาก Raily" : "Raily suggestions"}
                  </h4>
                  <ul className="flex flex-col gap-2">
                    {brief.suggestions.slice(0, 3).map((sug) => {
                      const badge = HORIZON_COPY[sug.horizon];
                      return (
                        <li
                          key={sug.id}
                          className="flex flex-col gap-1.5 rounded-xl border border-border p-3"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={badge.pill}>{th ? badge.th : badge.en}</span>
                            <strong className="text-sm">{decodeHtmlText(sug.title)}</strong>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {decodeHtmlText(sug.rationale)}
                          </p>
                          <EvidenceLinks urls={sug.relatedUrls} lang={lang} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  );
}

export type OverviewBentoProps = Omit<LeadStudioProps, "renderTasksTile" | "renderLowerTiles"> & {
  activityDays: BentoDayBucket[];
  calendarData: {
    monthLabel: string;
    leadingBlanks: number;
    days: BentoCalendarDay[];
  };
  newsRows: BentoNewsRow[];
  keywordsSlot: ReactNode;
  videosSlot: ReactNode;
  worldPulse: WorldPulseSnapshot;
  proactiveTriggers?: ProactiveTrigger[];
  brainCounts?: { memories: number; playbooks: number };
  legacyMemory?: {
    enabled: boolean;
    memories: Array<{ id: string; kind: "summary" | "preference"; content: string; expiresAt: string }>;
    canManage: boolean;
    onEnabledChange: (form: FormData) => void | Promise<void>;
    onClear: () => Promise<void>;
  };
  canCollect: boolean;
  itemsHref: string;
  totalItems: number;
};

export function OverviewBento({
  activityDays,
  calendarData,
  newsRows,
  keywordsSlot,
  videosSlot,
  worldPulse,
  proactiveTriggers,
  brainCounts,
  legacyMemory,
  canCollect,
  itemsHref,
  totalItems,
  ...studioProps
}: OverviewBentoProps) {
  const [mounted, setMounted] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <LeadStudio
      {...studioProps}
      brainTriggerSlot={
        <RailyBrainDrawer
          lang={studioProps.lang}
          canWrite={studioProps.canWrite}
          initialCounts={brainCounts}
          legacyMemory={legacyMemory}
        />
      }
      renderProactiveSlot={({ sendChat }) =>
        proactiveTriggers && proactiveTriggers.length > 0 ? (
          <RailyProactiveStrip
            triggers={proactiveTriggers}
            lang={studioProps.lang}
            onAskRaily={(prompt) => void sendChat(prompt)}
          />
        ) : null
      }
      renderTasksTile={(ctx) => (
        <BentoTasksCard ctx={ctx} lang={studioProps.lang} mounted={mounted} />
      )}
      renderLowerTiles={(ctx) => (
        <>
          <BentoCollectionActivity
            days={activityDays}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            lang={studioProps.lang}
          />
          <BentoSignalTile
            trend={ctx.brief?.trendSeries ?? []}
            canCollect={canCollect}
            lang={studioProps.lang}
          />
          <BentoCalendarTile
            monthLabel={calendarData.monthLabel}
            leadingBlanks={calendarData.leadingBlanks}
            days={calendarData.days}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            lang={studioProps.lang}
          />
          <BentoNewsTableTile
            rows={newsRows}
            totalItems={totalItems}
            itemsHref={itemsHref}
            selectedDay={selectedDay}
            onClearDay={() => setSelectedDay(null)}
            onAskRaily={(prompt) => void ctx.sendChat(prompt)}
            lang={studioProps.lang}
          />
          {keywordsSlot}
          <BentoWorldPulse
            pulse={worldPulse}
            lang={studioProps.lang}
            onAskRaily={(prompt) => void ctx.sendChat(prompt)}
          />
          {videosSlot}
        </>
      )}
    />
  );
}
