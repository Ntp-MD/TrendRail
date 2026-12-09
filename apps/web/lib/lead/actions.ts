import "server-only";

import {
  assertNoSecretsInPayload,
  type BusinessProfile,
  isBusinessProfile,
  parseCompetitorListText,
} from "@/lib/ai/contracts";
import { getBusinessProfile, saveBusinessProfile } from "@/lib/ai/store";
import { addCompetitor } from "@/lib/data/competitors";
import {
  extractPublicPersonaContext,
  isSafeQuickLinkUrl,
  parseRailWriteEnvelope,
  type RailWriteActionName,
  type TodoPriority,
  type TodoStatus,
} from "@/lib/lead/contracts";
import { collectPublicSignalsForPersona, synthesizeBriefSnapshot } from "@/lib/lead/monitor";
import {
  checkAndRecordWriteIdempotency,
  createWorkspaceTodo,
  updateWorkspaceTodoStatus,
  upsertBriefSnapshot,
} from "@/lib/lead/store";
import { writeRailMemory } from "@/lib/rail/memory";

export type RailWriteContext = {
  workspaceId: string;
  accountId: string;
  role: "owner" | "admin" | "editor" | "viewer" | "custom";
  lang: "th" | "en";
};

export type RailWriteExecResult = {
  ok: boolean;
  action: RailWriteActionName;
  replayed?: boolean;
  code?: string;
  messageTh: string;
  messageEn: string;
  data?: Record<string, unknown>;
};

function optStr(v: unknown, maxLen = 500): string | undefined {
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

/** Validate and execute a server-authorized Structured JSON Write Tool envelope. */
export async function executeRailWriteAction(
  rawEnvelope: unknown,
  context: RailWriteContext,
): Promise<RailWriteExecResult> {
  if (!context.workspaceId?.trim() || !context.accountId?.trim()) {
    return {
      ok: false,
      action: "save_brief_note",
      code: "unauthorized",
      messageTh: "ไม่พบสิทธิ์เข้าถึงพื้นที่ทำงานนี้",
      messageEn: "Workspace scope is missing.",
    };
  }
  if (context.role === "viewer") {
    return {
      ok: false,
      action: "save_brief_note",
      code: "unauthorized",
      messageTh: "สิทธิ์ Viewer ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้",
      messageEn: "Viewer role cannot modify workspace data.",
    };
  }

  const parsed = parseRailWriteEnvelope(rawEnvelope);
  if (!parsed.ok) {
    return {
      ok: false,
      action: "save_brief_note",
      code: parsed.code,
      messageTh: `คำสั่งไม่ผ่านการตรวจสอบ: ${parsed.detail}`,
      messageEn: `Write envelope rejected: ${parsed.detail}`,
    };
  }

  const { envelope } = parsed;
  const { action, payload, idempotencyKey } = envelope;

  const { replayed, result } = await checkAndRecordWriteIdempotency<Record<string, unknown>>(
    context.workspaceId,
    idempotencyKey,
    action,
    context.accountId,
    async () => {
      switch (action) {
        case "upsert_business_persona": {
          const existing = await getBusinessProfile();
          const products = optStr(payload.products, 600) ?? existing?.products ?? "";
          const audience = optStr(payload.audience, 600) ?? existing?.audience ?? "";
          const goals = optStr(payload.goals, 600) ?? existing?.goals ?? "เติบโตอย่างมีหลักฐาน";
          const confirmed =
            payload.persona_status === "confirmed" ||
            (Boolean(products.trim()) && Boolean(audience.trim()));
          const watchTopics = Array.isArray(payload.watch_topics)
            ? payload.watch_topics
                .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
                .map((t) => t.trim().slice(0, 120))
                .slice(0, 10)
            : existing?.watch_topics;
          const websiteRaw = optStr(payload.website_url, 500);
          const filteredAuthChannels = Array.isArray(payload.auth_channels)
            ? (payload.auth_channels.filter((entry) => {
                if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
                const url = (entry as Record<string, unknown>).url;
                return url === undefined || url === null || isSafeQuickLinkUrl(url as string);
              }) as BusinessProfile["auth_channels"])
            : undefined;
          const merged: BusinessProfile = {
            business_name: optStr(payload.business_name, 160) ?? existing?.business_name ?? "",
            products,
            audience,
            goals,
            market: optStr(payload.market, 300) ?? existing?.market ?? null,
            competitors: optStr(payload.competitors, 600) ?? existing?.competitors ?? null,
            tone: optStr(payload.tone, 200) ?? existing?.tone ?? null,
            website_url:
              websiteRaw && isSafeQuickLinkUrl(websiteRaw)
                ? websiteRaw
                : (existing?.website_url ?? null),
            value_proposition:
              optStr(payload.value_proposition, 600) ?? existing?.value_proposition ?? null,
            ...(watchTopics ? { watch_topics: watchTopics } : {}),
            ...(filteredAuthChannels !== undefined
              ? { auth_channels: filteredAuthChannels }
              : existing?.auth_channels
                ? { auth_channels: existing.auth_channels }
                : {}),
            internal_notes:
              optStr(payload.internal_notes, 1000) ?? existing?.internal_notes ?? null,
            persona_status:
              payload.persona_status === "draft" || payload.persona_status === "confirmed"
                ? payload.persona_status
                : confirmed
                  ? "confirmed"
                  : "draft",
            onboarding_completed_at: confirmed
              ? (existing?.onboarding_completed_at ?? new Date().toISOString())
              : (existing?.onboarding_completed_at ?? null),
          };
          if (!isBusinessProfile(merged)) {
            return {
              ok: false,
              code: "invalid_payload",
              error: "Business persona missing required fields",
            };
          }
          await saveBusinessProfile(merged);

          for (const compName of parseCompetitorListText(merged.competitors ?? "").slice(0, 5)) {
            await addCompetitor({ name: compName, confirmed: true }).catch(() => null);
          }
          return {
            ok: true,
            personaStatus: merged.persona_status,
            businessName: merged.business_name,
          };
        }

        case "add_competitor": {
          const urls = Array.isArray(payload.urls)
            ? payload.urls.filter(
                (u): u is string => typeof u === "string" && isSafeQuickLinkUrl(u),
              )
            : [];
          const record = await addCompetitor({
            name: String(payload.name).trim().slice(0, 120),
            urls,
            category: optStr(payload.category, 120) ?? "",
            notes: optStr(payload.notes, 400) ?? "",
            confirmed: true,
          });
          return { ok: true, competitorId: record.id, name: record.name };
        }

        case "create_todo": {
          const todo = await createWorkspaceTodo({
            title: String(payload.title).trim(),
            rationale: optStr(payload.rationale, 1000) ?? "",
            priority: (["high", "medium", "low"].includes(String(payload.priority))
              ? String(payload.priority)
              : "medium") as TodoPriority,
            sourceKind: "raily",
            evidenceUrls: Array.isArray(payload.evidenceUrls)
              ? payload.evidenceUrls.filter((u): u is string => typeof u === "string")
              : [],
            idempotencyKey,
          });
          return { ok: true, todo };
        }

        case "update_todo_status": {
          const updated = await updateWorkspaceTodoStatus(
            String(payload.todoId),
            String(payload.status) as TodoStatus,
            optStr(payload.feedbackNote, 500),
          );
          if (!updated) {
            return {
              ok: false,
              code: "todo_not_found",
              error: "Todo not found in this workspace",
            };
          }
          return { ok: true, todo: updated };
        }

        case "trigger_initial_monitor": {
          const profile = await getBusinessProfile();
          const topics = Array.isArray(payload.topics)
            ? payload.topics.filter(
                (t): t is string => typeof t === "string" && t.trim().length > 0,
              )
            : [];
          const publicPersona = extractPublicPersonaContext(profile) ?? {
            businessName: profile?.business_name || "ธุรกิจของคุณ",
            products: topics[0] || profile?.products || "",
            audience: profile?.audience || "",
            market: profile?.market || "Thailand",
            valueProposition: profile?.value_proposition || "",
            competitors: [],
            watchTopics: topics,
            websiteUrl: null,
            excludedTopics: [],
          };
          const { signals, errors, scanReceipt } = await collectPublicSignalsForPersona(
            publicPersona,
            {
              maxTopics: 2,
              maxAgeDays: 7,
              timeoutMs: 9_000,
            },
          );
          const { snapshot, suggestedTodos } = await synthesizeBriefSnapshot({
            publicPersona,
            signals,
            scanReceipt,
            origin: "onboarding",
            useLlm: false,
          });
          let briefId: string | null;
          try {
            briefId = await upsertBriefSnapshot(snapshot, context.workspaceId, {
              collectorErrors: errors.slice(0, 3),
            });
          } catch {
            return {
              ok: false,
              code: "brief_upsert_failed",
              error: "Brief snapshot could not be saved",
            };
          }
          if (!briefId) {
            return {
              ok: false,
              code: "brief_upsert_failed",
              error: "Brief snapshot could not be saved",
            };
          }
          const createdTodos = [];
          for (let i = 0; i < Math.min(2, suggestedTodos.length); i++) {
            const draft = suggestedTodos[i]!;
            const todo = await createWorkspaceTodo({
              briefId,
              title: draft.title,
              rationale: draft.rationale,
              priority: draft.priority,
              sourceKind: "cron",
              evidenceUrls: draft.evidenceUrls,
              idempotencyKey: `${idempotencyKey}:todo:${i}`,
            }).catch(() => null);
            if (todo) createdTodos.push(todo);
          }
          return {
            ok: true,
            signalsCount: signals.length,
            briefDate: snapshot.briefDate,
            todosCreated: createdTodos.length,
          };
        }

        case "save_brief_note": {
          const note = String(payload.note).trim().slice(0, 600);
          if (!assertNoSecretsInPayload(note).ok) {
            return { ok: false, code: "secret_rejected", error: "note contains secret pattern" };
          }
          const existing = await getBusinessProfile();
          if (existing) {
            const nextNotes = [existing.internal_notes, note]
              .filter(Boolean)
              .join("\n")
              .slice(0, 1000);
            await saveBusinessProfile({ ...existing, internal_notes: nextNotes });
          }
          await writeRailMemory({
            workspaceId: context.workspaceId,
            accountId: context.accountId,
            kind: "preference",
            content: note,
            confirmed: true,
          }).catch(() => null);
          return { ok: true, savedNote: true };
        }
      }
    },
  );

  if (result.ok === false) {
    return {
      ok: false,
      action,
      replayed,
      code: typeof result.code === "string" ? result.code : "invalid_payload",
      messageTh: "ไม่สามารถบันทึกคำสั่งนี้ได้ — กรุณาตรวจสอบข้อมูลอีกครั้ง",
      messageEn: "Could not apply that action — please verify the inputs.",
      data: result,
    };
  }

  return {
    ok: true,
    action,
    replayed,
    messageTh: replayed ? "ใช้ผลลัพธ์จากคำสั่งเดิมแล้ว" : "อัปเดตข้อมูลให้เรียบร้อยแล้ว",
    messageEn: replayed ? "Returned previous action result." : "Updated workspace data.",
    data: result,
  };
}
