"use client";

import { cn } from "cn";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AnswerMarkdown,
  formatAnswerSeconds,
  isAbstentionProse,
  isNoEvidenceAnswer,
} from "@/components/chat/answer-markdown";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { consumeChatSseStream } from "@/lib/chat/sse-client";
import {
  buildBriefPayloadFromReply,
  buildTaskPayloadFromReply,
  extractShareKeywordsFromReply,
} from "@/lib/workspace-rag/chat-actions";
import { buildPersonaDraftFromPrompt } from "@/lib/workspace-rag/handoff";
import { normalizeThaiRegister, type ThaiRegister } from "@/lib/workspace-rag/register";

type KnowledgeDocument = {
  documentId?: string | null;
  source_name?: string;
  sourceName?: string;
  source_type?: string;
  sourceType?: string;
  source_url?: string | null;
  sourceUrl?: string | null;
  chunkCount?: number;
  chunkIndexes?: number[];
  createdAt?: string | null;
  preview?: string;
};

type CentralReceiptSource = {
  title: string;
  url: string;
  source_domain?: string;
};

type FusionReply = {
  route: "central" | "private" | "fusion";
  reply: string;
  centralReceipt?: {
    confidenceTier?: string;
    label?: string;
    verifiedSourceCount?: number;
    sources?: CentralReceiptSource[];
  };
  privateSources?: Array<{
    source_name: string;
    source_url?: string | null;
    chunk_index?: number;
    score?: number;
    content_preview?: string;
  }>;
  latencyMs?: number;
};

type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  prompt?: string;
  fusion?: FusionReply;
  streaming?: boolean;
};

const ROUTE_LABELS: Record<FusionReply["route"], string> = {
  central: "แหล่งตลาดกลาง",
  private: "เอกสาร Workspace",
  fusion: "Fusion ทั้งสองแหล่ง",
};

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function documentName(document: KnowledgeDocument): string {
  return document.sourceName ?? document.source_name ?? "เอกสารไม่มีชื่อ";
}

function documentType(document: KnowledgeDocument): string {
  return document.sourceType ?? document.source_type ?? "note";
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const step = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return btoa(binary);
}

type ReplyActionPhase = "idle" | "busy" | "done";

const PERMISSION_NOTICE =
  "ไม่มีสิทธิ์ดำเนินการนี้ใน Workspace ปัจจุบันค่ะ ตรวจสิทธิ์กับเจ้าของ Workspace แล้วลองใหม่อีกครั้ง";
const RETRY_NOTICE = "ดำเนินการไม่สำเร็จค่ะ ตรวจการเชื่อมต่อแล้วลองใหม่อีกครั้ง";

/** Concise Thai marketing starters for the first-use chat empty state. */
const CHAT_STARTER_PROMPTS: readonly string[] = [
  "เทรนด์การตลาดไทยวันนี้มีอะไรน่าสนใจบ้าง?",
  "แบรนด์ไทยกำลังทำโฆษณาวิดีโอสั้นอย่างไร?",
  "ผู้บริโภคไทยสนใจเรื่องอะไรในสัปดาห์นี้?",
  "ช่วงเทศกาลและวันสำคัญไหนที่น่าทำแคมเปญเดือนนี้?",
];

/**
 * 1-click actions for one assistant reply: create a to-do, save a Brief, or
 * mint a share link. Each action disables while busy, locks after success,
 * and reports failures with a calm inline Thai notice (never raw codes).
 */
function ReplyActions({
  prompt,
  reply,
  sources,
}: {
  prompt: string;
  reply: string;
  sources: CentralReceiptSource[];
}) {
  const [taskPhase, setTaskPhase] = useState<ReplyActionPhase>("idle");
  const [briefPhase, setBriefPhase] = useState<ReplyActionPhase>("idle");
  const [sharePhase, setSharePhase] = useState<ReplyActionPhase>("idle");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const noticeForStatus = (status: number): string =>
    status === 401 || status === 403 ? PERMISSION_NOTICE : RETRY_NOTICE;

  const postJson = async (
    url: string,
    body: unknown,
  ): Promise<{ status: number; data: { ok?: boolean; url?: string } | null }> => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      url?: string;
    } | null;
    return { status: response.status, data };
  };

  const createTask = async () => {
    if (taskPhase !== "idle") return;
    setTaskPhase("busy");
    setNotice(null);
    try {
      const { status, data } = await postJson(
        "/api/lead/todos",
        buildTaskPayloadFromReply(prompt, reply),
      );
      if (status === 200 && data?.ok) {
        setTaskPhase("done");
        return;
      }
      setTaskPhase("idle");
      setNotice(noticeForStatus(status));
    } catch {
      setTaskPhase("idle");
      setNotice(RETRY_NOTICE);
    }
  };

  const saveBrief = async () => {
    if (briefPhase !== "idle") return;
    setBriefPhase("busy");
    setNotice(null);
    try {
      const { status, data } = await postJson(
        "/api/workspace/knowledge",
        buildBriefPayloadFromReply(prompt, reply),
      );
      if (status === 200 && data?.ok) {
        setBriefPhase("done");
        return;
      }
      setBriefPhase("idle");
      setNotice(noticeForStatus(status));
    } catch {
      setBriefPhase("idle");
      setNotice(RETRY_NOTICE);
    }
  };

  const createShare = async () => {
    if (sharePhase !== "idle") return;
    setSharePhase("busy");
    setNotice(null);
    try {
      const { status, data } = await postJson("/api/workspace/share", {
        keywords: extractShareKeywordsFromReply(prompt, reply),
        answer: {
          question: prompt,
          reply,
          sources: sources
            .filter((source) => source.url.startsWith("https://"))
            .map((source) => ({
              title: source.title,
              url: source.url,
              sourceDomain: source.source_domain ?? null,
            })),
        },
      });
      if (status === 200 && data?.ok && typeof data.url === "string") {
        setShareUrl(data.url);
        setSharePhase("done");
        return;
      }
      setSharePhase("idle");
      setNotice(noticeForStatus(status));
    } catch {
      setSharePhase("idle");
      setNotice(RETRY_NOTICE);
    }
  };

  const copyShareLink = async () => {
    if (!shareUrl) return;
    const absolute =
      typeof window !== "undefined" ? `${window.location.origin}${shareUrl}` : shareUrl;
    try {
      await navigator.clipboard.writeText(absolute);
    } catch {
      const area = document.createElement("textarea");
      area.value = absolute;
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(area);
      }
    }
    setCopied(true);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 px-4"
          disabled={taskPhase !== "idle"}
          aria-busy={taskPhase === "busy"}
          onClick={() => void createTask()}
        >
          {taskPhase === "busy" ? "กำลังสร้างงาน…" : "สร้างงาน"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 px-4"
          disabled={briefPhase !== "idle"}
          aria-busy={briefPhase === "busy"}
          onClick={() => void saveBrief()}
        >
          {briefPhase === "busy" ? "กำลังบันทึก Brief…" : "บันทึกเป็น Brief"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 px-4"
          disabled={sharePhase !== "idle"}
          aria-busy={sharePhase === "busy"}
          onClick={() => void createShare()}
        >
          {sharePhase === "busy" ? "กำลังสร้างลิงก์…" : "สร้างลิงก์แชร์"}
        </Button>
      </div>
      {taskPhase === "done" ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2 text-sm leading-relaxed text-muted-foreground"
        >
          <span>สร้างงานแล้วค่ะ</span>
          <Link
            href="/live"
            className="text-primary underline-offset-4 hover:underline [overflow-wrap:anywhere]"
          >
            ดูงานที่ /live
          </Link>
        </p>
      ) : null}
      {briefPhase === "done" ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2 text-sm leading-relaxed text-muted-foreground"
        >
          <span>บันทึก Brief แล้วค่ะ</span>
          <Link
            href="/live/knowledge"
            className="text-primary underline-offset-4 hover:underline [overflow-wrap:anywhere]"
          >
            เปิด Brief ที่ /live/knowledge
          </Link>
        </p>
      ) : null}
      {sharePhase === "done" && shareUrl ? (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={shareUrl}
            className="min-w-0 text-sm text-primary underline-offset-4 hover:underline [overflow-wrap:anywhere]"
          >
            {shareUrl}
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 px-4"
            onClick={() => void copyShareLink()}
          >
            {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
          </Button>
          {copied ? (
            <span role="status" className="text-sm text-muted-foreground">
              คัดลอกแล้ว
            </span>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm leading-relaxed text-muted-foreground">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

export function KnowledgeHub({
  initialHandoffPrompt = "",
  workspaceReady = true,
  mode = "hub",
  initialTab,
  personaForm,
  memoryPanel,
}: {
  initialHandoffPrompt?: string;
  workspaceReady?: boolean;
  mode?: "hub" | "chat";
  initialTab?: "files" | "persona" | "memory";
  personaForm?: ReactNode;
  memoryPanel?: ReactNode;
}) {
  const resolvedTab = initialTab ?? (initialHandoffPrompt.trim() ? "persona" : "files");
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [documentsState, setDocumentsState] = useState<"loading" | "ready" | "error">("loading");
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState(() => (mode === "chat" ? initialHandoffPrompt.trim() : ""));
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [register, setRegister] = useState<ThaiRegister>("khrap");
  const registerParticle = register === "khrap" ? "ครับ" : "ค่ะ";
  const [reasoningEffort, setReasoningEffort] = useState<"low" | "high">("low");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [noteText, setNoteText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [ingestNotice, setIngestNotice] = useState<string | null>(null);
  const [ingestFailure, setIngestFailure] = useState<string | null>(null);

  const idCounterRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const personaDraft = useMemo(
    () => (initialHandoffPrompt.trim() ? buildPersonaDraftFromPrompt(initialHandoffPrompt) : null),
    [initialHandoffPrompt],
  );
  const draftRows = useMemo(() => {
    if (!personaDraft) return [];
    return [
      ["ชื่อธุรกิจ", personaDraft.business_name],
      ["สินค้า/บริการ", personaDraft.products],
      ["กลุ่มเป้าหมาย", personaDraft.audience],
      ["เป้าหมาย", personaDraft.goals],
      ["ตลาด", personaDraft.market ?? ""],
      ["คู่แข่ง", personaDraft.competitors ?? ""],
    ].filter(([, value]) => value && value.trim().length > 0) as Array<[string, string]>;
  }, [personaDraft]);

  const nextId = (role: ChatTurn["role"]) => {
    idCounterRef.current += 1;
    return `${role}-${idCounterRef.current}`;
  };

  const loadDocuments = useCallback(async (signal?: AbortSignal) => {
    setDocumentsState("loading");
    try {
      const response = await fetch("/api/workspace/knowledge", { signal });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        documents?: KnowledgeDocument[];
      } | null;
      if (!response.ok || !data?.ok || !Array.isArray(data.documents)) {
        throw new Error("knowledge list failed");
      }
      setDocuments(data.documents);
      setDocumentsState("ready");
    } catch (error) {
      if (!isAbortError(error)) setDocumentsState("error");
    }
  }, []);

  useEffect(() => {
    if (mode === "chat") return;
    const controller = new AbortController();
    void loadDocuments(controller.signal);
    return () => controller.abort();
  }, [loadDocuments, mode]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    const userId = nextId("user");
    const assistantId = nextId("assistant");
    // Echo the prompt immediately and open the assistant bubble in the same
    // frame, so meta/delta updates land in a geometrically stable card.
    setMessages((previous) => [
      ...previous,
      { id: userId, role: "user", content: trimmed },
      { id: assistantId, role: "assistant", content: "", streaming: true },
    ]);
    setPending(true);
    setFailure(null);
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
      const historyPayload = messages
        .filter((turn) => !turn.streaming && turn.content.trim().length > 0)
        .slice(-8)
        .map((turn) => ({ role: turn.role, content: turn.content.slice(0, 2000) }));
      const response = await fetch("/api/workspace/fusion-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({
          message: trimmed.slice(0, 1000),
          history: historyPayload,
          lang: "th",
          register,
          reasoningEffort,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        // Pre-stream failures (400/403/503) arrive as plain JSON.
        removeAssistant();
        setFailure(trimmed);
        return;
      }
      const doneHolder: { data: (FusionReply & { ok?: boolean }) | null } = { data: null };
      let streamedText = "";
      await consumeChatSseStream(response, {
        onMeta: (meta) => {
          const data = meta as {
            route?: FusionReply["route"];
            centralReceipt?: FusionReply["centralReceipt"];
            privateSources?: FusionReply["privateSources"];
          };
          if (!data.route) return;
          patchAssistant((turn) => ({
            fusion: {
              route: data.route as FusionReply["route"],
              reply: turn.content,
              centralReceipt: data.centralReceipt,
              privateSources: data.privateSources,
            },
          }));
        },
        onDelta: (text) => {
          streamedText += text;
          patchAssistant((turn) => ({ content: `${turn.content}${text}` }));
        },
        onDone: (data) => {
          doneHolder.data = data as FusionReply & { ok?: boolean };
        },
      });
      const finalData = doneHolder.data as (FusionReply & { ok?: boolean }) | null;
      if (finalData?.ok && typeof finalData.reply === "string") {
        patchAssistant({
          content: normalizeThaiRegister(finalData.reply, register),
          prompt: trimmed,
          fusion: finalData,
          streaming: false,
        });
      } else if (streamedText) {
        patchAssistant({ prompt: trimmed, streaming: false });
      } else {
        removeAssistant();
        setFailure(trimmed);
      }
    } catch (error) {
      if (isAbortError(error)) {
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

  const handleChatSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    setDraft("");
    void sendMessage(text);
  };

  const handleIngestSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ingesting) return;
    const trimmedUrl = sourceUrl.trim();
    const trimmedNote = noteText.trim();
    if (!selectedFile && !trimmedUrl && !trimmedNote) {
      setIngestFailure("กรุณาเลือกไฟล์ วาง URL หรือพิมพ์ข้อความโน้ตก่อนบันทึกค่ะ");
      return;
    }
    setIngesting(true);
    setIngestFailure(null);
    setIngestNotice(null);
    try {
      let sourceType = "note";
      let text: string | undefined;
      let fileBase64: string | undefined;
      let fileName: string | undefined;
      if (selectedFile) {
        fileName = selectedFile.name;
        const lowerName = selectedFile.name.toLowerCase();
        if (lowerName.endsWith(".pdf")) {
          sourceType = "pdf";
          fileBase64 = await fileToBase64(selectedFile);
        } else if (lowerName.endsWith(".docx")) {
          sourceType = "docx";
          fileBase64 = await fileToBase64(selectedFile);
        } else {
          sourceType = "csv";
          text = (await selectedFile.text()).slice(0, 200_000);
        }
      } else if (trimmedUrl) {
        sourceType = "url";
      }
      const name =
        sourceName.trim() ||
        fileName ||
        (trimmedUrl ? new URL(trimmedUrl).hostname : "") ||
        "โน้ต Workspace";
      const response = await fetch("/api/workspace/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType,
          sourceName: name,
          sourceUrl: trimmedUrl || undefined,
          url: trimmedUrl || undefined,
          text,
          fileBase64,
          fileName,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        chunkCount?: number;
      } | null;
      if (!response.ok || !data?.ok) {
        setIngestFailure("บันทึกเอกสารไม่สำเร็จค่ะ ตรวจชนิดไฟล์หรือ URL แล้วลองใหม่อีกครั้ง");
        return;
      }
      setIngestNotice(`บันทึกเอกสาร “${name}” แล้ว ${data.chunkCount ?? 0} ส่วนค่ะ`);
      setSourceName("");
      setSourceUrl("");
      setNoteText("");
      setSelectedFile(null);
      await loadDocuments();
    } catch {
      setIngestFailure("บันทึกเอกสารไม่สำเร็จค่ะ เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIngesting(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section aria-labelledby="knowledge-title" className="flex flex-col gap-2">
        <h2 id="knowledge-title" className="text-2xl leading-snug font-semibold text-foreground">
          {mode === "chat" ? "คุยกับ Raily แบบ Fusion" : "พื้นที่ความรู้และการถามแบบ Fusion"}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {mode === "chat"
            ? "ถาม Raily ได้ทั้งจากแหล่งตลาดที่ตรวจสอบได้ เอกสารส่วนตัวของคุณ หรือรวมทั้งสองแหล่งในคำตอบเดียว ทุกคำตอบอ้างอิงต้นฉบับให้ตรวจสอบกลับได้"
            : "อัปโหลดเอกสารของ Workspace นี้ แล้วถาม Raily ได้ทั้งจากแหล่งตลาดที่ตรวจสอบได้ เอกสารส่วนตัวของคุณ หรือรวมทั้งสองแหล่งในคำตอบเดียว ทุกคำตอบอ้างอิงต้นฉบับให้ตรวจสอบกลับได้"}
        </p>
        {!workspaceReady ? (
          <Alert>
            <AlertTitle>ยังไม่มี Workspace ที่ใช้งานอยู่</AlertTitle>
            <AlertDescription>
              คำถามตลาดจากแหล่งกลางยังตอบได้ แต่เอกสารส่วนตัวจะใช้ได้เมื่อมี Workspace ที่ใช้งานอยู่ค่ะ
            </AlertDescription>
          </Alert>
        ) : null}
      </section>

      {mode === "chat" ? (
        <section aria-labelledby="knowledge-chat-title" className="flex min-w-0 flex-col gap-3">
          <h2 id="knowledge-chat-title" className="sr-only">
            แชท Fusion และเอกสาร Workspace
          </h2>
          <Card>
            <CardHeader className="flex flex-col gap-1">
              <h3 className="text-base leading-snug font-semibold text-card-foreground">
                ถาม Raily จากตลาดและเอกสารของคุณ
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                ถามเรื่องเทรนด์ตลาด เนื้อหาในเอกสารที่อัปโหลด หรือเทียบเอกสารของคุณกับตลาดปัจจุบัน
                ระบบจะเลือกแหล่งข้อมูลให้เหมาะกับคำถามแต่ละข้อ{registerParticle}
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div
                role="log"
                aria-live="polite"
                aria-label="บทสนทนา Fusion"
                className="flex flex-col gap-4"
              >
                {messages.length === 0 && !pending ? (
                  <div className="flex flex-col gap-3">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      ยังไม่มีบทสนทนา{registerParticle} พิมพ์คำถามด้านล่างเพื่อเริ่มถามจากแหล่งที่ตรวจสอบได้
                      หรือลองเริ่มจากคำถามเหล่านี้
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {CHAT_STARTER_PROMPTS.map((prompt) => (
                        <Button
                          key={prompt}
                          type="button"
                          variant="outline"
                          onClick={() => void sendMessage(prompt)}
                          className="min-h-12 max-w-full px-4"
                        >
                          <span className="text-left whitespace-normal [overflow-wrap:anywhere]">
                            {prompt}
                          </span>
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {messages.map((turn) =>
                  turn.role === "user" ? (
                    <div key={turn.id} className="flex justify-end">
                      <div className="tr-fade-rise max-w-[88%] rounded-2xl bg-primary px-4 py-3 text-primary-foreground">
                        <p className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {turn.content}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div key={turn.id} className="flex justify-start">
                      <Card className="tr-fade-rise min-w-0 max-w-full">
                        <CardContent className="flex flex-col gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {turn.fusion ? (
                              <Badge variant="secondary">{ROUTE_LABELS[turn.fusion.route]}</Badge>
                            ) : null}
                            {turn.fusion?.centralReceipt?.label ? (
                              <span className="text-xs text-muted-foreground">
                                {!turn.streaming && isAbstentionProse(turn.content)
                                  ? "ยังไม่พบข้อมูลที่ตรงคำถาม"
                                  : turn.fusion.centralReceipt.label}
                              </span>
                            ) : null}
                            {typeof turn.fusion?.latencyMs === "number" ? (
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {formatAnswerSeconds(turn.fusion.latencyMs)}
                              </span>
                            ) : null}
                          </div>
                          {turn.streaming && !turn.content ? (
                            <div className="flex flex-col gap-3" aria-busy="true">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant={turn.fusion ? "secondary" : "default"}>
                                  {turn.fusion ? "1. พบแหล่งอ้างอิงแล้ว" : "1. กำลังสแกนสัญญาณและเอกสาร"}
                                </Badge>
                                <Badge variant={turn.fusion ? "default" : "outline"}>
                                  {reasoningEffort === "high"
                                    ? "2. วิเคราะห์เชิงลึก (~45–60 วิ)"
                                    : "2. เรียบเรียงคำตอบ"}
                                </Badge>
                              </div>
                              <p role="status" className="text-sm text-muted-foreground">
                                {turn.fusion
                                  ? reasoningEffort === "high"
                                    ? `พบแหล่งอ้างอิงแล้ว กำลังวิเคราะห์เชิงลึก (อาจใช้เวลา ~45–60 วินาที)${registerParticle}…`
                                    : `พบแหล่งอ้างอิงแล้ว กำลังเรียบเรียงคำตอบ${registerParticle}…`
                                  : reasoningEffort === "high"
                                    ? `กำลังวิเคราะห์เชิงลึก (อาจใช้เวลา ~45–60 วินาที)${registerParticle}…`
                                    : `กำลังค้นหาแหล่งตลาดและเอกสารของคุณ${registerParticle}…`}
                              </p>
                              <Skeleton className="h-4 w-3/4" aria-hidden="true" />
                              <Skeleton className="h-4 w-full" aria-hidden="true" />
                            </div>
                          ) : null}
                          {turn.content ? <AnswerMarkdown text={turn.content} /> : null}
                          {turn.fusion?.centralReceipt?.sources &&
                          turn.fusion.centralReceipt.sources.length > 0 ? (
                            <div className="flex flex-col gap-2">
                              <h4 className="text-sm leading-snug font-medium text-card-foreground">
                                แหล่งตลาดที่ตรวจสอบได้
                              </h4>
                              <ul className="flex flex-col gap-2">
                                {turn.fusion.centralReceipt.sources
                                  .filter((source) => source.url.startsWith("https://"))
                                  .map((source, sourceIndex) => (
                                    <li key={source.url} className="min-w-0">
                                      <a
                                        href={source.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="tr-surface-lift flex min-h-12 items-center gap-2 rounded-lg border border-border bg-background px-3 py-3 text-sm text-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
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
                          {turn.fusion?.privateSources && turn.fusion.privateSources.length > 0 ? (
                            <div className="flex flex-col gap-2">
                              <h4 className="text-sm leading-snug font-medium text-card-foreground">
                                เอกสารอ้างอิงใน Workspace
                              </h4>
                              <div className="flex flex-wrap gap-2">
                                {turn.fusion.privateSources.map((source) => (
                                  <Badge
                                    key={`${source.source_name}-${source.chunk_index ?? 0}-${source.content_preview ?? ""}`}
                                    variant="outline"
                                    className="h-auto max-w-full px-3 py-1.5 whitespace-normal"
                                  >
                                    <span className="[overflow-wrap:anywhere]">
                                      {source.source_name}
                                    </span>
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          ) : null}
                          {!turn.streaming &&
                          !isNoEvidenceAnswer(
                            turn.content,
                            (turn.fusion?.centralReceipt?.verifiedSourceCount ?? 0) +
                              (turn.fusion?.privateSources?.length ?? 0),
                          ) ? (
                            <ReplyActions
                              prompt={turn.prompt ?? ""}
                              reply={turn.content}
                              sources={turn.fusion?.centralReceipt?.sources ?? []}
                            />
                          ) : null}
                        </CardContent>
                      </Card>
                    </div>
                  ),
                )}
              </div>

              {failure !== null ? (
                <Alert variant="destructive">
                  <AlertTitle>ส่งคำถามไม่สำเร็จ</AlertTitle>
                  <AlertDescription>
                    เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จในขณะนี้ คำถามของคุณยังอยู่ในบทสนทนา ลองส่งใหม่อีกครั้งค่ะ
                  </AlertDescription>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-12 px-4"
                      disabled={pending}
                      onClick={() => {
                        setFailure(null);
                        void sendMessage(failure);
                      }}
                    >
                      ลองส่งใหม่
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-12 px-4"
                      onClick={() => setFailure(null)}
                    >
                      ปิด
                    </Button>
                  </div>
                </Alert>
              ) : null}

              <fieldset className="flex flex-col gap-2 border-0 p-0">
                <legend className="text-sm font-medium text-foreground">
                  หางเสียงภาษาไทยของคำตอบ
                </legend>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant={register === "khrap" ? "default" : "outline"}
                    aria-pressed={register === "khrap"}
                    className="tr-pressable min-h-12 px-4"
                    onClick={() => setRegister("khrap")}
                  >
                    ครับ
                  </Button>
                  <Button
                    type="button"
                    variant={register === "ka" ? "default" : "outline"}
                    aria-pressed={register === "ka"}
                    className="tr-pressable min-h-12 px-4"
                    onClick={() => setRegister("ka")}
                  >
                    ค่ะ
                  </Button>
                </div>
              </fieldset>

              <fieldset className="flex flex-col gap-2 border-0 p-0">
                <legend className="text-sm font-medium text-foreground">โหมดการวิเคราะห์คำตอบ</legend>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant={reasoningEffort === "low" ? "default" : "outline"}
                    aria-pressed={reasoningEffort === "low"}
                    className="tr-pressable min-h-12 px-4"
                    onClick={() => setReasoningEffort("low")}
                  >
                    ตอบไว
                  </Button>
                  <Button
                    type="button"
                    variant={reasoningEffort === "high" ? "default" : "outline"}
                    aria-pressed={reasoningEffort === "high"}
                    className="tr-pressable min-h-12 px-4"
                    onClick={() => setReasoningEffort("high")}
                  >
                    วิเคราะห์ลึก (~45–60 วิ)
                  </Button>
                </div>
              </fieldset>

              <form
                onSubmit={handleChatSubmit}
                aria-label="ส่งคำถาม Fusion"
                className="flex flex-col gap-2"
              >
                <label htmlFor="fusion-chat-input" className="text-sm font-medium text-foreground">
                  พิมพ์คำถามของคุณ
                </label>
                <div className="flex items-end gap-2">
                  <Textarea
                    id="fusion-chat-input"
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
                    placeholder="เช่น Q4 deck ของเราพูดถึงราคาไว้อย่างไร เทียบกับเทรนด์ตลาดปัจจุบัน?"
                    aria-describedby="fusion-chat-hint"
                    className="min-h-12 min-w-0 flex-1 resize-none"
                  />
                  {pending ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-12 px-4"
                      onClick={() => abortRef.current?.abort()}
                    >
                      หยุด
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      className="min-h-12 px-4"
                      disabled={draft.trim().length === 0}
                    >
                      ส่ง
                    </Button>
                  )}
                </div>
                <p id="fusion-chat-hint" className="text-xs leading-relaxed text-muted-foreground">
                  Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่ · ตอบจากแหล่งที่ตรวจสอบได้เท่านั้น
                </p>
              </form>
            </CardContent>
          </Card>
        </section>
      ) : (
        <section
          aria-labelledby="knowledge-workspace-title"
          className="flex min-w-0 flex-col gap-3"
        >
          <h2 id="knowledge-workspace-title" className="sr-only">
            แชท Fusion และเอกสาร Workspace
          </h2>
          <Tabs defaultValue={resolvedTab} className="flex min-w-0 flex-col gap-4">
            <TabsList aria-label="ส่วนของสมองแบรนด์" className="flex w-full gap-1 p-1">
              <TabsTrigger value="files" className="min-h-12 flex-1 px-4">
                ไฟล์และลิงก์
              </TabsTrigger>
              <TabsTrigger value="persona" className="min-h-12 flex-1 px-4">
                โปรไฟล์ธุรกิจ
              </TabsTrigger>
              <TabsTrigger value="memory" className="min-h-12 flex-1 px-4">
                ความจำ Raily
              </TabsTrigger>
            </TabsList>

            <TabsContent value="files" className="flex min-w-0 flex-col gap-4">
              <Card>
                <CardHeader className="flex flex-col gap-1">
                  <h3 className="text-base leading-snug font-semibold text-card-foreground">
                    เอกสารใน Workspace นี้
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    เอกสารเหล่านี้เห็นเฉพาะสมาชิก Workspace นี้เท่านั้นค่ะ
                  </p>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {documentsState === "loading" ? (
                    <div className="flex flex-col gap-3" aria-busy="true">
                      <p role="status" className="text-sm text-muted-foreground">
                        กำลังโหลดรายการเอกสารค่ะ…
                      </p>
                      <Skeleton className="h-16 w-full" aria-hidden="true" />
                      <Skeleton className="h-16 w-full" aria-hidden="true" />
                    </div>
                  ) : documentsState === "error" ? (
                    <Alert variant="destructive">
                      <AlertTitle>โหลดรายการเอกสารไม่สำเร็จ</AlertTitle>
                      <AlertDescription>
                        เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จในขณะนี้ค่ะ รายการเอกสารอาจยังอยู่ครบ ลองโหลดใหม่อีกครั้ง
                      </AlertDescription>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-12 px-4"
                          onClick={() => void loadDocuments()}
                        >
                          โหลดใหม่
                        </Button>
                      </div>
                    </Alert>
                  ) : documents.length === 0 ? (
                    <Alert>
                      <AlertTitle>ยังไม่มีเอกสารใน Workspace นี้</AlertTitle>
                      <AlertDescription>
                        เพิ่มเอกสาร PDF, DOCX, CSV, URL หรือโน้ตด้านล่างค่ะ Raily
                        จะค้นจากเอกสารเหล่านี้เมื่อคุณถามเรื่องภายใน Workspace
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {documents.map((document) => (
                        <li
                          key={
                            document.documentId ??
                            `${documentName(document)}-${documentType(document)}-${document.createdAt ?? ""}-${(document.chunkIndexes ?? []).join(",")}-${document.preview ?? ""}`
                          }
                          className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background p-4"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="min-w-0 flex-1 text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                              {documentName(document)}
                            </p>
                            <Badge variant="secondary">{documentType(document)}</Badge>
                            <Badge variant="outline">{document.chunkCount ?? 0} ส่วน</Badge>
                          </div>
                          {document.preview ? (
                            <p className="text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                              {document.preview}
                            </p>
                          ) : null}
                          {(document.sourceUrl ?? document.source_url) ? (
                            <a
                              href={document.sourceUrl ?? document.source_url ?? "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-primary underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                            >
                              {document.sourceUrl ?? document.source_url}
                            </a>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-col gap-1">
                  <h4 className="text-base leading-snug font-semibold text-card-foreground">
                    เพิ่มเอกสารใหม่
                  </h4>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    เลือกไฟล์ PDF, DOCX หรือ CSV วาง URL ของหน้าเว็บหรือคู่แข่ง หรือพิมพ์โน้ตสั้น ๆ ค่ะ
                  </p>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {ingestNotice ? (
                    <Alert>
                      <AlertTitle>บันทึกสำเร็จ</AlertTitle>
                      <AlertDescription>{ingestNotice}</AlertDescription>
                    </Alert>
                  ) : null}
                  {ingestFailure ? (
                    <Alert variant="destructive">
                      <AlertTitle>บันทึกไม่สำเร็จ</AlertTitle>
                      <AlertDescription>{ingestFailure}</AlertDescription>
                    </Alert>
                  ) : null}
                  <form
                    onSubmit={handleIngestSubmit}
                    aria-label="เพิ่มเอกสาร Workspace"
                    className="flex flex-col gap-4"
                  >
                    <div className="flex flex-col gap-2">
                      <label
                        htmlFor="knowledge-file"
                        className="text-sm font-medium text-foreground"
                      >
                        ไฟล์เอกสาร (PDF, DOCX หรือ CSV)
                      </label>
                      <Input
                        id="knowledge-file"
                        type="file"
                        accept=".pdf,.docx,.csv"
                        className="min-h-12"
                        onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                      />
                      {selectedFile ? (
                        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          ไฟล์ที่เลือก: {selectedFile.name}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-2">
                      <label
                        htmlFor="knowledge-url"
                        className="text-sm font-medium text-foreground"
                      >
                        URL หน้าเว็บหรือคู่แข่ง
                      </label>
                      <Input
                        id="knowledge-url"
                        type="url"
                        value={sourceUrl}
                        onChange={(event) => setSourceUrl(event.target.value)}
                        placeholder="https://example.com/page"
                        className="min-h-12 min-w-0"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label
                        htmlFor="knowledge-note"
                        className="text-sm font-medium text-foreground"
                      >
                        หรือพิมพ์ข้อความโน้ต
                      </label>
                      <Textarea
                        id="knowledge-note"
                        rows={4}
                        value={noteText}
                        onChange={(event) => setNoteText(event.target.value)}
                        placeholder="วางสรุป แผนราคา หรือข้อมูลภายในที่ต้องการให้ค้นได้"
                        className="min-h-12 min-w-0 resize-y"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label
                        htmlFor="knowledge-source-name"
                        className="text-sm font-medium text-foreground"
                      >
                        ชื่อเอกสารที่จะใช้อ้างอิง
                      </label>
                      <Input
                        id="knowledge-source-name"
                        type="text"
                        value={sourceName}
                        onChange={(event) => setSourceName(event.target.value)}
                        placeholder="เช่น Q4 Sales Deck"
                        aria-describedby="knowledge-source-name-hint"
                        className="min-h-12 min-w-0"
                      />
                      <p
                        id="knowledge-source-name-hint"
                        className="text-xs leading-relaxed text-muted-foreground"
                      >
                        ชื่อนี้จะปรากฏตรงตัวเวลาอ้างอิงเอกสารในคำตอบค่ะ
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" className="min-h-12 px-4" disabled={ingesting}>
                        {ingesting ? "กำลังบันทึกค่ะ…" : "บันทึกเอกสาร"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="persona" className="flex min-w-0 flex-col gap-4">
              {personaDraft ? (
                <Card>
                  <CardHeader className="flex flex-col gap-1">
                    <h3 className="text-base leading-snug font-semibold text-card-foreground">
                      ร่าง Business Persona จากคำถาม Free Chat
                    </h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      เราร่างจากคำถามที่คุณถามไว้ให้แล้วค่ะ ตรวจและปรับรายละเอียดก่อนบันทึกเป็นการตั้งค่าจริง
                    </p>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    {draftRows.length > 0 ? (
                      <dl className="flex flex-col gap-3">
                        {draftRows.map(([label, value]) => (
                          <div key={label} className="flex flex-col gap-1">
                            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                            <dd className="text-sm leading-relaxed text-card-foreground [overflow-wrap:anywhere]">
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        ยังสกัดรายละเอียดธุรกิจจากคำถามนี้ไม่ได้ค่ะ เพิ่มสินค้าและกลุ่มเป้าหมายในหน้าตั้งค่าได้เลย
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href="/live/settings?section=business"
                        className={cn(buttonVariants({ variant: "default" }), "min-h-12 px-4")}
                      >
                        ไปตรวจร่าง Persona ในหน้าตั้งค่า
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
              {personaForm}
            </TabsContent>

            <TabsContent value="memory" className="flex min-w-0 flex-col gap-4">
              {memoryPanel ?? (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  ความจำ Raily จะแสดงเมื่อเปิดจากสมองแบรนด์ค่ะ
                </p>
              )}
            </TabsContent>
          </Tabs>
        </section>
      )}
    </div>
  );
}
