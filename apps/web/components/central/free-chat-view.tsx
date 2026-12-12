"use client";

import { cn } from "cn";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { AnswerMarkdown, isAbstentionProse } from "@/components/chat/answer-markdown";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { consumeChatSseStream } from "@/lib/chat/sse-client";

type ReceiptTier = "high_consensus" | "corroborated" | "emerging" | "no_data";

type ReceiptSource = {
  title: string;
  url: string;
  source_domain?: string;
  source_tier?: number | null;
  published_at?: string | null;
};

type ConsensusReceipt = {
  confidenceTier: ReceiptTier;
  verifiedSourceCount: number;
  label: string;
  sources: ReceiptSource[];
};

type CalendarHint = {
  date: string;
  kind: string;
  labelTh: string;
  labelEn: string;
};

type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  receipt?: ConsensusReceipt;
  calendarHints?: CalendarHint[];
  sourcePrompt?: string;
  streaming?: boolean;
};

type ChatApiSuccess = {
  ok: true;
  reply: string;
  receipt: ConsensusReceipt;
  calendarHints?: CalendarHint[];
  latencyMs?: number;
  signInHandoffUrl?: string;
};

const STARTER_CHIPS: readonly string[] = [
  "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?",
  "แบรนด์ไทยกำลังทำโฆษณาวิดีโอสั้นอย่างไร?",
  "ผู้บริโภคไทยสนใจเรื่องอะไรในสัปดาห์นี้?",
  "ช่วงเทศกาลและวันสำคัญไหนที่น่าทำแคมเปญเดือนนี้?",
];

const SHORT_TIER_LABELS: Record<ReceiptTier, string> = {
  high_consensus: "ฉันทามติสูง",
  corroborated: "หลายแหล่งยืนยัน",
  emerging: "สัญญาณเริ่มต้น",
  no_data: "ไม่มีข้อมูล",
};

function badgeVariantFor(tier: ReceiptTier): "default" | "secondary" | "outline" {
  if (tier === "high_consensus") return "default";
  if (tier === "corroborated") return "secondary";
  return "outline";
}

/**
 * The Badge already shows the short tier label, so drop a leading duplicate
 * of it (plus its separator, e.g. `ฉันทามติสูง — `) from the receipt label and
 * keep only the remaining explanation, e.g. `ยืนยันโดยหลายแหล่งอิสระ`.
 */
function receiptLabelWithoutDuplicateTierPrefix(label: string, tier: ReceiptTier): string {
  const trimmed = label.trim();
  const shortLabel = SHORT_TIER_LABELS[tier];
  if (!trimmed.startsWith(shortLabel)) return trimmed;
  const remainder = trimmed.slice(shortLabel.length).replace(/^\s*[—–\-:·•]\s*/, "");
  return remainder && remainder !== trimmed.slice(shortLabel.length) ? remainder : trimmed;
}

function hasSingleDomain(sources: readonly ReceiptSource[]): boolean {
  const domains = new Set(
    sources.map((s) => (s.source_domain ?? "").trim().toLowerCase()).filter(Boolean),
  );
  return domains.size === 1;
}

function displayShortTierLabel(receipt: ConsensusReceipt): string {
  if (receipt.confidenceTier === "high_consensus" && hasSingleDomain(receipt.sources)) {
    return "ข้อมูลอ้างอิงทางการ";
  }
  return SHORT_TIER_LABELS[receipt.confidenceTier];
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function FreeChatView() {
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [quotaPrompt, setQuotaPrompt] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const idCounterRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);

  const nextId = (role: ChatTurn["role"]) => {
    idCounterRef.current += 1;
    return `${role}-${idCounterRef.current}`;
  };

  const scrollToLatest = () => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    nearBottomRef.current = true;
    setShowJumpToLatest(false);
  };

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !nearBottomRef.current) return;
    element.scrollTop = element.scrollHeight;
    if (messages.length > 0 || pending) setShowJumpToLatest(false);
  }, [messages, pending]);

  const handleStreamScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    nearBottomRef.current = distance < 80;
    setShowJumpToLatest(!nearBottomRef.current && messages.length > 0);
  };

  const historyTurns = (turns: readonly ChatTurn[]) =>
    turns.slice(-8).map((turn) => ({
      role: turn.role,
      content: turn.content.slice(0, 1000),
    }));

  const sendMessage = async (
    text: string,
    options: { appendUser: boolean; userId?: string; priorTurns: readonly ChatTurn[] },
  ) => {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    const userId = options.userId ?? nextId("user");
    const assistantId = nextId("assistant");
    // Echo the prompt immediately and open the assistant bubble in the same
    // frame, so streamed tokens land in a geometrically stable card.
    setMessages((previous) => [
      ...previous,
      ...(options.appendUser ? [{ id: userId, role: "user" as const, content: trimmed }] : []),
      { id: assistantId, role: "assistant" as const, content: "", streaming: true },
    ]);
    setPending(true);
    setFailure(null);
    setQuotaPrompt(null);
    const controller = new AbortController();
    abortRef.current = controller;

    const patchAssistant = (patch: Partial<ChatTurn> | ((turn: ChatTurn) => Partial<ChatTurn>)) => {
      setMessages((previous) =>
        previous.map((turn) =>
          turn.id === assistantId
            ? { ...turn, ...(typeof patch === "function" ? patch(turn) : patch) }
            : turn,
        ),
      );
    };
    const removeAssistant = () => {
      setMessages((previous) => previous.filter((turn) => turn.id !== assistantId));
    };

    try {
      const response = await fetch("/api/central/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({
          message: trimmed.slice(0, 1000),
          history: historyTurns(options.priorTurns),
          lang: "th",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Pre-stream failures (400/429/503) arrive as plain JSON.
        const data = (await response.json().catch(() => null)) as
          | (ChatApiSuccess & { code?: string })
          | null;
        removeAssistant();
        if (response.status === 429 && data?.code === "quota_exceeded") {
          setQuotaPrompt(trimmed);
        } else {
          setFailure(trimmed);
        }
        return;
      }

      const doneHolder: { data: (ChatApiSuccess & { code?: string }) | null } = { data: null };
      let streamedText = "";
      await consumeChatSseStream(response, {
        onMeta: (meta) => {
          const data = meta as {
            receipt?: ConsensusReceipt;
            calendarHints?: CalendarHint[];
          };
          patchAssistant({
            ...(data.receipt ? { receipt: data.receipt } : {}),
            ...(data.calendarHints ? { calendarHints: data.calendarHints } : {}),
          });
        },
        onDelta: (text) => {
          streamedText += text;
          patchAssistant((turn) => ({ content: `${turn.content}${text}` }));
        },
        onDone: (data) => {
          doneHolder.data = data as ChatApiSuccess & { code?: string };
        },
      });

      const finalData = doneHolder.data as (ChatApiSuccess & { code?: string }) | null;
      if (finalData?.ok && typeof finalData.reply === "string") {
        patchAssistant((turn) => ({
          content: finalData.reply,
          receipt: finalData.receipt ?? turn.receipt,
          calendarHints: finalData.calendarHints ?? turn.calendarHints ?? [],
          sourcePrompt: trimmed,
          streaming: false,
        }));
      } else if (streamedText) {
        patchAssistant({ sourcePrompt: trimmed, streaming: false });
      } else {
        removeAssistant();
        setFailure(trimmed);
      }
    } catch (error) {
      if (isAbortError(error)) {
        // Stop pressed: drop the echoed prompt bubble and restore the draft.
        setMessages((previous) =>
          previous.filter((turn) => turn.id !== userId && turn.id !== assistantId),
        );
        setDraft(trimmed);
      } else {
        removeAssistant();
        setFailure(trimmed);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setPending(false);
    }
  };

  const stopPending = () => {
    abortRef.current?.abort();
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    setDraft("");
    void sendMessage(text, { appendUser: true, priorTurns: messages });
  };

  const handleChipPress = (chip: string) => {
    if (pending) return;
    void sendMessage(chip, { appendUser: true, priorTurns: messages });
  };

  const handleRetry = () => {
    if (!failure) return;
    const priorTurns = messages.filter((turn) => turn.content !== failure || turn.role !== "user");
    void sendMessage(failure, { appendUser: false, priorTurns });
  };

  const signInHref = `/login?from=free-chat${quotaPrompt ? `&prompt=${encodeURIComponent(quotaPrompt)}` : ""}`;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 p-4">
          <Link
            href="/"
            aria-label="TrendRail — หน้าแรก"
            className="inline-flex min-h-12 min-w-0 items-center"
          >
            <BrandLogo />
          </Link>
          <Link
            href="/login?from=free-chat"
            className={cn(buttonVariants({ variant: "outline" }), "min-h-12 px-4")}
          >
            เข้าสู่ Workspace
          </Link>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-6 p-4 sm:p-6">
          <section aria-labelledby="free-chat-title" className="flex flex-col gap-2">
            <h1 id="free-chat-title" className="m-0 text-2xl leading-snug font-semibold">
              ถามเทรนด์การตลาดวันนี้
            </h1>
            <p className="m-0 text-sm leading-relaxed text-muted-foreground">
              แชทฟรี ไม่ต้องเข้าสู่ระบบ ตอบจากแหล่งข่าวการตลาดที่ตรวจสอบได้เท่านั้น
              ทุกคำตอบมีใบเสร็จอ้างอิงให้กดตรวจสอบต้นฉบับได้
            </p>
          </section>

          {messages.length === 0 ? (
            <section aria-labelledby="free-chat-starters" className="flex flex-col gap-3">
              <h2 id="free-chat-starters" className="m-0 text-base leading-snug font-medium">
                ลองถามเรื่องเหล่านี้
              </h2>
              <div className="flex flex-wrap gap-2">
                {STARTER_CHIPS.map((chip) => (
                  <Button
                    key={chip}
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => handleChipPress(chip)}
                    className="min-h-12 max-w-full px-4"
                  >
                    <span className="text-left whitespace-normal [overflow-wrap:anywhere]">
                      {chip}
                    </span>
                  </Button>
                ))}
              </div>
            </section>
          ) : null}

          <section aria-label="บทสนทนา" className="flex min-h-0 flex-1 flex-col gap-2">
            <h2 className="m-0 sr-only">บทสนทนา</h2>
            <div
              ref={scrollRef}
              role="log"
              aria-live="polite"
              aria-label="ข้อความในแชท"
              onScroll={handleStreamScroll}
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain py-2"
            >
              {messages.map((turn) =>
                turn.role === "user" ? (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-2xl bg-primary px-4 py-3 text-primary-foreground sm:max-w-[75%]">
                      <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {turn.content}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div key={turn.id} className="flex justify-start">
                    <Card className="min-w-0 max-w-full sm:max-w-[88%]">
                      <CardContent className="flex flex-col gap-3">
                        {turn.streaming && !turn.content ? (
                          <div className="flex flex-col gap-3" aria-busy="true">
                            <p role="status" className="m-0 text-sm text-muted-foreground">
                              กำลังค้นหาแหล่งที่ตรวจสอบได้…
                            </p>
                            <Skeleton className="h-4 w-3/4" aria-hidden="true" />
                            <Skeleton className="h-4 w-full" aria-hidden="true" />
                            <Skeleton className="h-4 w-2/3" aria-hidden="true" />
                          </div>
                        ) : null}
                        {turn.content ? <AnswerMarkdown text={turn.content} /> : null}
                        {turn.receipt ? (
                          <div className="flex flex-col gap-3">
                            {!turn.streaming && isAbstentionProse(turn.content) ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline">ยังไม่พบข้อมูลที่ตรงคำถาม</Badge>
                                {turn.receipt.verifiedSourceCount > 0 ? (
                                  <span className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                    แหล่งข้อมูลใกล้เคียง {turn.receipt.verifiedSourceCount} แหล่ง
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant={badgeVariantFor(turn.receipt.confidenceTier)}>
                                  {displayShortTierLabel(turn.receipt)}
                                </Badge>
                                <span className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                  {receiptLabelWithoutDuplicateTierPrefix(
                                    turn.receipt.label,
                                    turn.receipt.confidenceTier,
                                  )}{" "}
                                  · {turn.receipt.verifiedSourceCount} แหล่งที่ตรวจสอบได้
                                </span>
                              </div>
                            )}
                            {turn.receipt.sources.length > 0 ? (
                              <div className="flex flex-col gap-2">
                                <h3 className="m-0 text-sm leading-snug font-medium">
                                  แหล่งอ้างอิงที่ตรวจสอบได้
                                </h3>
                                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                                  {turn.receipt.sources.map((source, sourceIndex) => (
                                    <li key={source.url} className="min-w-0">
                                      <a
                                        href={source.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex min-h-12 items-center gap-2 rounded-lg border border-border bg-background px-3 py-3 text-sm text-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                                      >
                                        <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                                          [{sourceIndex + 1}]
                                        </span>
                                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                          {source.title}
                                        </span>
                                        <span className="shrink-0 text-xs text-muted-foreground">
                                          {source.source_domain ?? ""}
                                        </span>
                                      </a>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                            {turn.calendarHints && turn.calendarHints.length > 0 ? (
                              <p className="m-0 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                                จังหวะการตลาดสัปดาห์นี้:{" "}
                                {turn.calendarHints
                                  .map((hint) => `${hint.labelTh} (${hint.date})`)
                                  .join(" · ")}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                        {turn.sourcePrompt ? (
                          <div className="flex flex-wrap gap-2">
                            <Link
                              href={`/live/chat?handoffPrompt=${encodeURIComponent(turn.sourcePrompt)}`}
                              className={cn(
                                buttonVariants({ variant: "outline", size: "sm" }),
                                "min-h-12 px-4",
                              )}
                            >
                              ต่อยอดใน Workspace ด้วยคำถามนี้
                            </Link>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  </div>
                ),
              )}
            </div>

            {showJumpToLatest ? (
              <Button
                type="button"
                variant="outline"
                onClick={scrollToLatest}
                className="min-h-12 self-start px-4"
              >
                ไปข้อความล่าสุด
              </Button>
            ) : null}
          </section>

          {quotaPrompt !== null ? (
            <Alert variant="destructive">
              <AlertTitle>ครบโควตาฟรีวันนี้แล้ว</AlertTitle>
              <AlertDescription>
                วันนี้คุณถามครบจำนวนฟรีต่อวันแล้วค่ะ เข้าสู่ระบบเพื่อถามต่อใน Workspace พร้อมคำถามล่าสุดที่ยังไม่ได้ส่ง
              </AlertDescription>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={signInHref}
                  className={cn(buttonVariants({ variant: "default" }), "min-h-12 px-4")}
                >
                  เข้าสู่ระบบเพื่อถามต่อ
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setQuotaPrompt(null)}
                  className="min-h-12 px-4"
                >
                  ปิด
                </Button>
              </div>
            </Alert>
          ) : null}

          {failure !== null ? (
            <Alert variant="destructive">
              <AlertTitle>ส่งไม่สำเร็จ</AlertTitle>
              <AlertDescription>
                เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จในขณะนี้ คำถามของคุณยังอยู่ด้านบน ลองส่งใหม่อีกครั้ง
              </AlertDescription>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRetry}
                  disabled={pending}
                  className="min-h-12 px-4"
                >
                  ลองส่งใหม่
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setFailure(null)}
                  className="min-h-12 px-4"
                >
                  ปิด
                </Button>
              </div>
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} aria-label="ส่งคำถาม" className="flex flex-col gap-2">
            <label htmlFor="free-chat-input" className="text-sm font-medium">
              พิมพ์คำถามการตลาดของคุณ
            </label>
            <div className="flex items-end gap-2">
              <Textarea
                id="free-chat-input"
                rows={2}
                maxLength={1000}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="เช่น แบรนด์ไทยกำลังทำโฆษณาวิดีโอสั้นอย่างไร?"
                aria-describedby="free-chat-hint"
                className="min-h-12 min-w-0 flex-1 resize-none"
              />
              {pending ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={stopPending}
                  className="min-h-12 px-4"
                >
                  หยุด
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={draft.trim().length === 0}
                  className="min-h-12 px-4"
                >
                  ส่ง
                </Button>
              )}
            </div>
            <p id="free-chat-hint" className="m-0 text-xs leading-relaxed text-muted-foreground">
              Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่ · ตอบจากแหล่งที่ตรวจสอบได้เท่านั้น
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}
