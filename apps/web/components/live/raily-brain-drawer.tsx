"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { ConfirmForm } from "@/components/live/confirm-form";
import { SubmitButton } from "@/components/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { JarvisBrainState, JarvisMemoryKind } from "@/lib/rail/jarvis-brain-core";

type BrainResponse = {
  ok?: boolean;
  brain?: unknown;
  code?: string;
};

type BrainError = "load" | "save" | "secret" | null;

export type RailyBrainDrawerProps = {
  lang: "th" | "en";
  canWrite: boolean;
  initialCounts?: { memories: number; playbooks: number };
  legacyMemory?: {
    enabled: boolean;
    memories: Array<{ id: string; kind: "summary" | "preference"; content: string; expiresAt: string }>;
    canManage: boolean;
    onEnabledChange: (form: FormData) => void | Promise<void>;
    onClear: () => Promise<void>;
  };
};

const MEMORY_KIND_LABELS: Record<JarvisMemoryKind, { th: string; en: string }> = {
  preference: { th: "ความชอบ", en: "Preference" },
  fact: { th: "ข้อเท็จจริง", en: "Fact" },
  decision: { th: "การตัดสินใจ", en: "Decision" },
};

function readBrainState(value: unknown): JarvisBrainState | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<JarvisBrainState>;
  if (
    !Array.isArray(candidate.memories) ||
    !Array.isArray(candidate.playbooks) ||
    !Array.isArray(candidate.feedback)
  ) {
    return null;
  }
  return candidate as JarvisBrainState;
}

function isMemoryKind(value: string | null): value is JarvisMemoryKind {
  return value === "preference" || value === "fact" || value === "decision";
}

export function RailyBrainDrawer({
  lang,
  canWrite,
  initialCounts,
  legacyMemory,
}: RailyBrainDrawerProps) {
  const th = lang === "th";
  const reopenChatRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [brain, setBrain] = useState<JarvisBrainState | null>(null);
  const [counts, setCounts] = useState(() => ({
    memories: initialCounts?.memories ?? 0,
    playbooks: initialCounts?.playbooks ?? 0,
  }));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<BrainError>(null);
  const [memoryKind, setMemoryKind] = useState<JarvisMemoryKind>("fact");
  const [memoryText, setMemoryText] = useState("");
  const [playbookTitle, setPlaybookTitle] = useState("");
  const [playbookKeywords, setPlaybookKeywords] = useState("");
  const [playbookInstructions, setPlaybookInstructions] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/lead/brain", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as BrainResponse | null;
        const next = readBrainState(json?.brain);
        if (!res.ok || !json?.ok || !next) throw new Error("brain_load_failed");
        if (!cancelled) {
          setBrain(next);
          setCounts({ memories: next.memories.length, playbooks: next.playbooks.length });
        }
      })
      .catch(() => {
        if (!cancelled) setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    const handleBrainUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{ memories?: number; playbooks?: number; feedback?: number }>
      ).detail;
      if (typeof detail?.memories === "number" && typeof detail?.playbooks === "number") {
        setCounts({ memories: detail.memories, playbooks: detail.playbooks });
        return;
      }
      fetch("/api/lead/brain", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      })
        .then(async (res) => {
          const json = (await res.json().catch(() => null)) as BrainResponse | null;
          const next = readBrainState(json?.brain);
          if (cancelled || !res.ok || !json?.ok || !next) return;
          setCounts({ memories: next.memories.length, playbooks: next.playbooks.length });
        })
        .catch(() => {
          /* keep the last known counts */
        });
    };
    window.addEventListener("raily:brain-updated", handleBrainUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("raily:brain-updated", handleBrainUpdated);
    };
  }, []);

  async function applyResponse(res: Response): Promise<"ok" | "fail" | "secret"> {
    const json = (await res.json().catch(() => null)) as BrainResponse | null;
    const next = readBrainState(json?.brain);
    if (res.ok && json?.ok && next) {
      setBrain(next);
      setCounts({ memories: next.memories.length, playbooks: next.playbooks.length });
      return "ok";
    }
    if (json?.code === "secret_rejected") return "secret";
    return "fail";
  }

  async function submitMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = memoryText.trim();
    if (!text || !canWrite || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/lead/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "memory", kind: memoryKind, text }),
      });
      const result = await applyResponse(res);
      if (result === "secret") {
        setError("secret");
        return;
      }
      if (result !== "ok") throw new Error("brain_save_failed");
      setMemoryText("");
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  async function submitPlaybook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = playbookTitle.trim();
    const instructions = playbookInstructions.trim();
    if (!title || !instructions || !canWrite || saving) return;
    const triggerKeywords = playbookKeywords
      .split(",")
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .slice(0, 20);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/lead/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "playbook", title, triggerKeywords, instructions }),
      });
      const result = await applyResponse(res);
      if (result === "secret") {
        setError("secret");
        return;
      }
      if (result !== "ok") throw new Error("brain_save_failed");
      setPlaybookTitle("");
      setPlaybookKeywords("");
      setPlaybookInstructions("");
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMemory(id: string) {
    if (!canWrite || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/lead/brain?kind=memory&id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const result = await applyResponse(res);
      if (result === "secret") {
        setError("secret");
        return;
      }
      if (result !== "ok") throw new Error("brain_delete_failed");
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  async function deletePlaybook(id: string) {
    if (!canWrite || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/lead/brain?kind=playbook&id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const result = await applyResponse(res);
      if (result === "secret") {
        setError("secret");
        return;
      }
      if (result !== "ok") throw new Error("brain_delete_failed");
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  async function deleteFeedback(id: string) {
    if (!canWrite || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/lead/brain?kind=feedback&id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const result = await applyResponse(res);
      if (result === "secret") {
        setError("secret");
        return;
      }
      if (result !== "ok") throw new Error("brain_delete_failed");
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen && document.getElementById("raily")?.matches(":popover-open")) {
      reopenChatRef.current = true;
      document.getElementById("raily")?.hidePopover();
    } else if (!nextOpen && reopenChatRef.current) {
      reopenChatRef.current = false;
      document.getElementById("raily")?.showPopover();
    }
    setOpen(nextOpen);
  }

  const memoryCount = counts.memories;
  const playbookCount = counts.playbooks;
  const errorText =
    error === "load"
      ? th
        ? "โหลดข้อมูลสมอง Raily ไม่สำเร็จ ลองเปิดใหม่หรือรีเฟรชหน้า"
        : "Could not load the Raily brain. Try reopening or refreshing."
      : error === "secret"
        ? th
          ? "ไม่อนุญาตให้บันทึก API key รหัสผ่าน หรือเลขบัตรในสมอง Raily"
          : "API keys, passwords, and card numbers cannot be saved in Raily Brain."
        : th
          ? "บันทึกการเปลี่ยนแปลงไม่สำเร็จ ลองใหม่อีกครั้ง"
          : "Could not save that change. Try again.";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <button
            type="button"
            className="raily-brain-btn"
            aria-label={
              th
                ? `เปิดสมอง Raily: ความจำ ${memoryCount} รายการ เพลย์บุ๊ก ${playbookCount} รายการ`
                : `Open Raily Brain: ${memoryCount} memories, ${playbookCount} playbooks`
            }
          >
            <span aria-hidden="true">🧠</span>
            <span>
              {th
                ? `ความจำ ${memoryCount} · เพลย์บุ๊ก ${playbookCount}`
                : `${memoryCount} memories · ${playbookCount} playbooks`}
            </span>
          </button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{th ? "สมอง Raily" : "Raily Brain"}</DialogTitle>
          <DialogDescription>
            {th
              ? "ความจำ เพลย์บุ๊ก และฟีดแบ็กที่ Raily ใช้เรียนรู้วิธีทำงานของคุณ"
              : "The memories, playbooks, and feedback Raily learns from."}
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p className="notice notice-error" role="alert">
            {errorText}
          </p>
        ) : null}
        {loading ? (
          <p className="text-sm text-muted-foreground" role="status">
            {th ? "กำลังโหลดสมอง Raily…" : "Loading the Raily brain…"}
          </p>
        ) : null}

        <Tabs defaultValue="memories">
          <TabsList aria-label={th ? "ส่วนของสมอง Raily" : "Raily Brain sections"}>
            <TabsTrigger value="memories">
              {brain
                ? th
                  ? `ความจำ (${brain.memories.length})`
                  : `Memories (${brain.memories.length})`
                : th
                  ? "ความจำ"
                  : "Memories"}
            </TabsTrigger>
            <TabsTrigger value="playbooks">
              {brain
                ? th
                  ? `เพลย์บุ๊ก (${brain.playbooks.length})`
                  : `Playbooks (${brain.playbooks.length})`
                : th
                  ? "เพลย์บุ๊ก"
                  : "Playbooks"}
            </TabsTrigger>
            <TabsTrigger value="feedback">
              {brain
                ? th
                  ? `ฟีดแบ็ก (${brain.feedback.length})`
                  : `Feedback (${brain.feedback.length})`
                : th
                  ? "ฟีดแบ็ก"
                  : "Feedback"}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="memories">
            <section className="flex flex-col gap-3" aria-labelledby="raily-brain-memories-title">
              <h3 id="raily-brain-memories-title" className="text-sm font-semibold">
                {th ? "ความจำของเจ้าของ" : "Owner memories"}
              </h3>
              {!canWrite ? (
                <p className="chart-note chart-note-wrap">
                  {th
                    ? "คุณดูข้อมูลได้อย่างเดียว บทบาทนี้ไม่มีสิทธิ์แก้ไข"
                    : "You have view-only access, so edits are disabled."}
                </p>
              ) : null}
              {canWrite ? (
                <form
                  className="flex flex-col gap-2 rounded-xl border border-border p-3"
                  onSubmit={submitMemory}
                >
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select
                      value={memoryKind}
                      onValueChange={(next) => {
                        if (isMemoryKind(next)) setMemoryKind(next);
                      }}
                      disabled={saving}
                    >
                      <SelectTrigger size="sm" aria-label={th ? "ประเภทความจำ" : "Memory kind"}>
                        <SelectValue>
                          {th
                            ? MEMORY_KIND_LABELS[memoryKind].th
                            : MEMORY_KIND_LABELS[memoryKind].en}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(MEMORY_KIND_LABELS) as JarvisMemoryKind[]).map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {th ? MEMORY_KIND_LABELS[kind].th : MEMORY_KIND_LABELS[kind].en}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <label className="sr-only" htmlFor="raily-brain-memory-text">
                      {th ? "เพิ่มความจำใหม่" : "New memory"}
                    </label>
                    <Input
                      id="raily-brain-memory-text"
                      name="memory"
                      type="text"
                      autoComplete="off"
                      maxLength={600}
                      value={memoryText}
                      onChange={(event) => setMemoryText(event.target.value)}
                      placeholder={
                        th ? "เช่น ชอบคำตอบสั้น ๆ ที่มีตัวเลข" : "e.g. Prefers short answers with numbers"
                      }
                      disabled={saving}
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={saving || !memoryText.trim()}>
                    {saving ? (th ? "กำลังบันทึก…" : "Saving…") : th ? "เพิ่มความจำ" : "Add memory"}
                  </Button>
                </form>
              ) : null}
              {brain && brain.memories.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {brain.memories.map((memory) => (
                    <li
                      key={memory.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-border p-3"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <Badge variant="secondary">
                          {th
                            ? MEMORY_KIND_LABELS[memory.kind].th
                            : MEMORY_KIND_LABELS[memory.kind].en}
                        </Badge>
                        <p className="text-sm">{memory.text}</p>
                      </div>
                      {canWrite ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={saving}
                          aria-label={
                            th ? `ลบความจำ: ${memory.text}` : `Delete memory: ${memory.text}`
                          }
                          onClick={() => void deleteMemory(memory.id)}
                        >
                          {th ? "ลบ" : "Delete"}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {th ? "ยังไม่มีความจำที่บันทึกไว้" : "No memories saved yet."}
                </p>
              )}
              {legacyMemory && legacyMemory.canManage ? (
                <section
                  className="flex flex-col gap-3 rounded-xl border border-border p-3"
                  aria-labelledby="raily-brain-legacy-memory-title"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 id="raily-brain-legacy-memory-title" className="text-sm font-semibold">
                      {th ? "ความจำของ Rail" : "Rail memory"}
                    </h4>
                    <Badge variant="secondary">
                      {legacyMemory.enabled
                        ? th
                          ? "เปิดใช้งาน"
                          : "Enabled"
                        : th
                          ? "ปิดอยู่"
                          : "Disabled"}
                    </Badge>
                  </div>
                  <p className="chart-note chart-note-wrap">
                    {th
                      ? "Rail จดจำเพียงข้อมูลที่ยืนยันแล้วในบัญชีและพื้นที่ทำงานนี้ สรุปบทสนทนาถูกเก็บ 30 วัน และความชอบถูกเก็บ 90 วัน คุณสามารถปิดหรือล้างได้ทุกเมื่อ"
                      : "Rail remembers only confirmed facts for this account and workspace. Conversation summaries expire after 30 days and preferences after 90 days. You can disable or clear them at any time."}
                  </p>
                  <form
                    action={legacyMemory.onEnabledChange}
                    className="flex flex-wrap items-center gap-3"
                  >
                    <label className="check-hit">
                      <input
                        type="checkbox"
                        name="enabled"
                        defaultChecked={legacyMemory.enabled}
                      />
                      {th ? "อนุญาตให้ Rail ใช้ความจำ" : "Allow Rail to use memory"}
                    </label>
                    <SubmitButton>{th ? "บันทึก" : "Save"}</SubmitButton>
                  </form>
                  {legacyMemory.memories.length ? (
                    <ul className="flex flex-col gap-2">
                      {legacyMemory.memories.map((memory) => (
                        <li
                          key={memory.id}
                          className="flex flex-col gap-1 rounded-xl border border-border p-3"
                        >
                          <strong className="text-sm">
                            {memory.kind === "summary"
                              ? th
                                ? "สรุปบทสนทนา"
                                : "Conversation summary"
                              : th
                                ? "ความชอบที่ยืนยัน"
                                : "Confirmed preference"}
                          </strong>
                          <span className="text-sm">{memory.content}</span>
                          <span className="text-xs text-muted-foreground">
                            {th ? "หมดอายุ" : "Expires"}{" "}
                            {new Date(memory.expiresAt).toLocaleDateString(
                              th ? "th-TH" : "en-GB",
                              { timeZone: "UTC", dateStyle: "medium" },
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {th ? "ยังไม่มีข้อมูลความจำที่ยืนยัน" : "No confirmed memory is stored."}
                    </p>
                  )}
                  {legacyMemory.memories.length ? (
                    <ConfirmForm
                      action={legacyMemory.onClear}
                      title={th ? "ล้างความจำของ Rail" : "Clear Rail memory"}
                      message={
                        th
                          ? "รายการความจำทั้งหมดในบัญชีนี้จะถูกลบถาวร"
                          : "All memory for this account will be permanently deleted."
                      }
                      confirmLabel={th ? "ล้างความจำ" : "Clear memory"}
                    >
                      <SubmitButton className="btn btn-danger">
                        {th ? "ล้างความจำ" : "Clear memory"}
                      </SubmitButton>
                    </ConfirmForm>
                  ) : null}
                </section>
              ) : null}
            </section>
          </TabsContent>

          <TabsContent value="playbooks">
            <section className="flex flex-col gap-3" aria-labelledby="raily-brain-playbooks-title">
              <h3 id="raily-brain-playbooks-title" className="text-sm font-semibold">
                {th ? "เพลย์บุ๊กการทำงาน" : "Working playbooks"}
              </h3>
              {canWrite ? (
                <form
                  className="flex flex-col gap-2 rounded-xl border border-border p-3"
                  onSubmit={submitPlaybook}
                >
                  <label className="text-xs font-medium" htmlFor="raily-brain-playbook-title">
                    {th ? "ชื่อเพลย์บุ๊ก" : "Playbook title"}
                  </label>
                  <Input
                    id="raily-brain-playbook-title"
                    name="title"
                    type="text"
                    required
                    autoComplete="off"
                    maxLength={120}
                    value={playbookTitle}
                    onChange={(event) => setPlaybookTitle(event.target.value)}
                    placeholder={
                      th ? "เช่น ตรวจโปรคู่แข่งรายสัปดาห์" : "e.g. Weekly competitor promo check"
                    }
                    disabled={saving}
                  />
                  <label className="text-xs font-medium" htmlFor="raily-brain-playbook-keywords">
                    {th ? "คำกระตุ้น (คั่นด้วย ,)" : "Trigger keywords (comma separated)"}
                  </label>
                  <Input
                    id="raily-brain-playbook-keywords"
                    name="triggerKeywords"
                    type="text"
                    autoComplete="off"
                    value={playbookKeywords}
                    onChange={(event) => setPlaybookKeywords(event.target.value)}
                    placeholder={th ? "เช่น โปร, ส่วนลด, คู่แข่ง" : "e.g. promo, discount, competitor"}
                    disabled={saving}
                  />
                  <label
                    className="text-xs font-medium"
                    htmlFor="raily-brain-playbook-instructions"
                  >
                    {th ? "วิธีทำงาน" : "Instructions"}
                  </label>
                  <Textarea
                    id="raily-brain-playbook-instructions"
                    name="instructions"
                    rows={3}
                    required
                    maxLength={2000}
                    value={playbookInstructions}
                    onChange={(event) => setPlaybookInstructions(event.target.value)}
                    placeholder={
                      th
                        ? "อธิบายขั้นตอนและรูปแบบคำตอบที่ต้องการ"
                        : "Describe the steps and the reply format you want."
                    }
                    disabled={saving}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={saving || !playbookTitle.trim() || !playbookInstructions.trim()}
                  >
                    {saving ? (th ? "กำลังบันทึก…" : "Saving…") : th ? "เพิ่มเพลย์บุ๊ก" : "Add playbook"}
                  </Button>
                </form>
              ) : (
                <p className="chart-note chart-note-wrap">
                  {th
                    ? "คุณดูเพลย์บุ๊กได้อย่างเดียว บทบาทนี้ไม่มีสิทธิ์แก้ไข"
                    : "You can review playbooks, but this role cannot edit them."}
                </p>
              )}
              {brain && brain.playbooks.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {brain.playbooks.map((playbook) => (
                    <li
                      key={playbook.id}
                      className="flex flex-col gap-2 rounded-xl border border-border p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1">
                          <strong className="text-sm">
                            {th ? playbook.titleTh : playbook.titleEn}
                          </strong>
                          <p className="text-xs text-muted-foreground">
                            {th ? playbook.instructionsTh : playbook.instructionsEn}
                          </p>
                        </div>
                        {canWrite ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={saving}
                            aria-label={
                              th
                                ? `ลบเพลย์บุ๊ก: ${playbook.titleTh}`
                                : `Delete playbook: ${playbook.titleEn}`
                            }
                            onClick={() => void deletePlaybook(playbook.id)}
                          >
                            {th ? "ลบ" : "Delete"}
                          </Button>
                        ) : null}
                      </div>
                      {playbook.triggerKeywords.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {playbook.triggerKeywords.map((keyword) => (
                            <Badge key={keyword} variant="outline">
                              {keyword}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {th ? "ยังไม่มีเพลย์บุ๊กที่บันทึกไว้" : "No playbooks saved yet."}
                </p>
              )}
            </section>
          </TabsContent>

          <TabsContent value="feedback">
            <section className="flex flex-col gap-3" aria-labelledby="raily-brain-feedback-title">
              <h3 id="raily-brain-feedback-title" className="text-sm font-semibold">
                {th ? "ฟีดแบ็กที่ใช้เรียนรู้" : "Learning feedback"}
              </h3>
              {brain && brain.feedback.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {brain.feedback.map((example) => (
                    <li
                      key={example.id}
                      className="flex flex-col gap-1 rounded-xl border border-border p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant={example.rating === "up" ? "secondary" : "destructive"}>
                            <span aria-hidden="true">{example.rating === "up" ? "👍" : "👎"}</span>
                            <span className="sr-only">
                              {example.rating === "up"
                                ? th
                                  ? "ชอบ"
                                  : "Helpful"
                                : th
                                  ? "ไม่ชอบ"
                                  : "Not helpful"}
                            </span>
                          </Badge>
                        </div>
                        {canWrite ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={saving}
                            aria-label={th ? "ลบฟีดแบ็กนี้" : "Delete this feedback"}
                            onClick={() => void deleteFeedback(example.id)}
                          >
                            {th ? "ลบ" : "Delete"}
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-sm">{example.message}</p>
                      {example.reply ? (
                        <p className="text-xs text-muted-foreground">
                          {example.reply.replace(/\*\*|__|`|^# /gm, "")}
                        </p>
                      ) : null}
                      {example.note ? (
                        <p className="text-xs text-muted-foreground">{example.note}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {th
                    ? "ยังไม่มีฟีดแบ็ก ใช้ปุ่ม 👍 หรือ 👎 ในแชตเพื่อสอน Raily"
                    : "No feedback yet. Use 👍 or 👎 in chat to teach Raily."}
                </p>
              )}
            </section>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
