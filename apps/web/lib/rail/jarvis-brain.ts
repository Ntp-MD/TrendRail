import "server-only";

import { assertNoSecretsInPayload } from "@/lib/ai/contracts";
import type {
  JarvisBrainState,
  JarvisMemoryKind,
  JarvisPlaybookInput,
} from "@/lib/rail/jarvis-brain-core";
import {
  addFeedbackToBrain,
  addMemoryToBrain,
  containsBrainSecret,
  createDefaultJarvisBrain,
  normalizeJarvisBrainState,
  removeFeedbackFromBrain,
  removeMemoryFromBrain,
  removePlaybookFromBrain,
  upsertPlaybookInBrain,
} from "@/lib/rail/jarvis-brain-core";
import { supabaseAdmin } from "@/lib/supabase/server";
import { activeWorkspaceId, writeScope } from "@/lib/workspaces/scoped";

/** Existing ai_outputs row shape: one brain per workspace, no migration needed. */
export const JARVIS_BRAIN_KIND = "profile" as const;
export const JARVIS_BRAIN_SCOPE_KEY = "raily:jarvis-brain" as const;

/** A rejected brain write that callers can map to a 400 without leaking content. */
export class JarvisBrainRejectedError extends Error {
  readonly code: "secret_rejected" | "invalid_input";

  constructor(code: "secret_rejected" | "invalid_input", message: string) {
    super(message);
    this.name = "JarvisBrainRejectedError";
    this.code = code;
  }
}

export type {
  JarvisBrainState,
  JarvisFeedbackExample,
  JarvisMemoryItem,
  JarvisMemoryKind,
  JarvisPlaybook,
  JarvisPlaybookInput,
} from "@/lib/rail/jarvis-brain-core";

export type JarvisMemorySaveInput = {
  text: string;
  kind?: JarvisMemoryKind;
  id?: string;
};

export type JarvisFeedbackSaveInput = {
  rating: "up" | "down";
  message?: string;
  question?: string;
  reply?: string;
  response?: string;
  answer?: string;
  note?: string;
  correction?: string;
};

/** Read the workspace brain. Missing rows, bad payloads, and read errors fall back to defaults. */
export async function readJarvisBrain(): Promise<JarvisBrainState> {
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return createDefaultJarvisBrain();
    const { data, error } = await supabaseAdmin()
      .from("ai_outputs")
      .select("payload")
      .eq("workspace_id", workspaceId)
      .eq("kind", JARVIS_BRAIN_KIND)
      .eq("scope_key", JARVIS_BRAIN_SCOPE_KEY)
      .maybeSingle();
    if (error || !data) return createDefaultJarvisBrain();
    return (
      normalizeJarvisBrainState((data as { payload: unknown }).payload) ??
      createDefaultJarvisBrain()
    );
  } catch {
    // A missing table, env, or session must never break Jarvis.
    return createDefaultJarvisBrain();
  }
}

async function writeJarvisBrain(state: JarvisBrainState): Promise<JarvisBrainState> {
  const normalized = normalizeJarvisBrainState(state);
  if (!normalized) {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis brain invalid");
  }
  if (!assertNoSecretsInPayload(normalized).ok) {
    throw new JarvisBrainRejectedError("secret_rejected", "jarvis brain rejected: secret payload");
  }
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin().from("ai_outputs").upsert(
    {
      workspace_id: scope.workspaceId,
      kind: JARVIS_BRAIN_KIND,
      scope_key: JARVIS_BRAIN_SCOPE_KEY,
      payload: normalized,
    },
    { onConflict: "workspace_id,kind,scope_key" },
  );
  if (error) throw new Error("jarvis brain write failed");
  return normalized;
}

export async function saveJarvisMemory(input: JarvisMemorySaveInput): Promise<JarvisBrainState> {
  if (!input || typeof input.text !== "string") {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis memory invalid");
  }
  if (containsBrainSecret(input.text)) {
    throw new JarvisBrainRejectedError("secret_rejected", "jarvis memory rejected: secret");
  }
  const brain = await readJarvisBrain();
  const next = addMemoryToBrain(brain, {
    text: input.text,
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.id ? { id: input.id } : {}),
  });
  if (next === brain) {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis memory rejected: no change");
  }
  return writeJarvisBrain(next);
}

export async function deleteJarvisMemory(id: string): Promise<JarvisBrainState> {
  const key = typeof id === "string" ? id.trim() : "";
  if (!key) return readJarvisBrain();
  const brain = await readJarvisBrain();
  const next = removeMemoryFromBrain(brain, key);
  if (next === brain) return brain;
  return writeJarvisBrain(next);
}

export async function saveJarvisPlaybook(input: JarvisPlaybookInput): Promise<JarvisBrainState> {
  if (!input || typeof input !== "object") {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis playbook invalid");
  }
  const combined = [
    input.title,
    input.titleTh,
    input.titleEn,
    input.instructions,
    input.instructionsTh,
    input.instructionsEn,
    ...(Array.isArray(input.triggerKeywords) ? input.triggerKeywords : []),
  ]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  if (containsBrainSecret(combined)) {
    throw new JarvisBrainRejectedError("secret_rejected", "jarvis playbook rejected: secret");
  }
  const brain = await readJarvisBrain();
  const next = upsertPlaybookInBrain(brain, input);
  if (next === brain) {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis playbook rejected: no change");
  }
  return writeJarvisBrain(next);
}

export async function deleteJarvisPlaybook(id: string): Promise<JarvisBrainState> {
  const key = typeof id === "string" ? id.trim() : "";
  if (!key) return readJarvisBrain();
  const brain = await readJarvisBrain();
  const next = removePlaybookFromBrain(brain, key);
  if (next === brain) return brain;
  return writeJarvisBrain(next);
}

export async function recordJarvisFeedback(
  input: JarvisFeedbackSaveInput,
): Promise<JarvisBrainState> {
  if (!input || (input.rating !== "up" && input.rating !== "down")) {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis feedback invalid");
  }
  const message = input.message ?? input.question ?? "";
  const reply = input.reply ?? input.response ?? input.answer ?? "";
  const note = input.note ?? input.correction;
  if (containsBrainSecret([message, reply, note ?? ""].join(" "))) {
    throw new JarvisBrainRejectedError("secret_rejected", "jarvis feedback rejected: secret");
  }
  const brain = await readJarvisBrain();
  const next = addFeedbackToBrain(brain, {
    rating: input.rating,
    message,
    reply,
    ...(note ? { note } : {}),
  });
  if (next === brain) {
    throw new JarvisBrainRejectedError("invalid_input", "jarvis feedback rejected: no change");
  }
  return writeJarvisBrain(next);
}

export async function deleteJarvisFeedback(id: string): Promise<JarvisBrainState> {
  const key = typeof id === "string" ? id.trim() : "";
  if (!key) return readJarvisBrain();
  const brain = await readJarvisBrain();
  const next = removeFeedbackFromBrain(brain, key);
  if (next === brain) return brain;
  return writeJarvisBrain(next);
}
