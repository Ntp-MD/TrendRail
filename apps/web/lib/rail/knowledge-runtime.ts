import "server-only";

import { railKnowledgeRuntimeDeps } from "./knowledge-runtime-deps";
import type { RailEvidence, RailRetrievalScope, RailToolName } from "./knowledge-types";

type RuntimeDeps = typeof railKnowledgeRuntimeDeps;

export type RailToolEvent = {
  tool: RailToolName;
  ok: boolean;
  evidenceIds: string[];
  code?: string;
};

function toolInput(name: RailToolName, message: string, topics: string[]): unknown {
  if (name === "aggregate_workspace_records") {
    const operation = /\b(average|mean|avg)\b|เฉลี่ย/i.test(message)
      ? "avg"
      : /\b(total|sum)\b|รวม/i.test(message)
        ? "sum"
        : "count";
    return {
      query: message
        .replace(
          /\b(how many|count|total|sum|average|mean|min|max)\b|มีกี่|กี่(?:รายการ|ชิ้น|อัน|โพสต์|ข่าว|โฆษณา|แหล่ง)|ทั้งหมด|จำนวน|รวม|เฉลี่ย/gi,
          "",
        )
        .trim(),
      operation,
      field: /\bscore\b|คะแนน/i.test(message) ? "score" : "views",
    };
  }
  if (name === "compare_workspace_records") {
    const parts = message.split(/\s+(?:vs\.?|versus|and|กับ)\s+/i).map((part) => part.trim());
    if (parts.length < 2) return null;
    return {
      left: { query: parts[0] },
      right: { query: parts.slice(1).join(" ") },
      field: /\bviews\b|ยอดดู/i.test(message) ? "views" : "score",
    };
  }
  if (name === "get_workspace_record") {
    const id = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.exec(
      message,
    )?.[0];
    return id ? { id } : null;
  }
  if (name === "get_workspace_context") return { topic: topics[0] ?? "profile" };
  if (name === "search_workspace_records") return { query: message, limit: 12 };
  if (name === "search_public_web") return { query: message.slice(0, 500) };
  const product =
    /\b(pricing|price|plan|features|export|sources)\b|ราคา|แผน|ฟีเจอร์|ส่งออก|แหล่งข้อมูล/i.exec(
      message,
    )?.[0];
  return product ? { id: product.toLowerCase() } : null;
}

function uniqueEvidence(items: RailEvidence[]): RailEvidence[] {
  return [...new Map(items.map((item) => [item.id, item])).values()].slice(0, 24);
}

export function createRailKnowledgeRuntime(deps: RuntimeDeps = railKnowledgeRuntimeDeps) {
  return {
    async prepare(input: {
      message: string;
      scope: RailRetrievalScope;
      lang: "th" | "en";
      topics: string[];
      signal?: AbortSignal;
    }) {
      const plan = deps.plan({ message: input.message, scope: input.scope });
      if (
        input.scope.mode !== "member" ||
        !input.scope.workspaceId ||
        !input.scope.accountId ||
        input.scope.role === "viewer"
      ) {
        return {
          evidence: [],
          toolEvents: [],
          memoryEvidence: [],
          risk: plan.risk,
          retrievalUnavailable: false,
          scopeDenied: true,
        };
      }
      const [retrieval, memory] = await Promise.all([
        deps.retrieve({
          scope: input.scope,
          message: input.message,
          lang: input.lang,
          signal: input.signal,
          allowWeb: false,
        }),
        deps.readMemory({
          workspaceId: input.scope.workspaceId,
          accountId: input.scope.accountId ?? "",
          query: input.message,
          limit: 5,
        }),
      ]);
      const toolEvents: RailToolEvent[] = [];
      const toolEvidence: RailEvidence[] = [];
      const tools = plan.tools.filter(
        (name) =>
          name !== "search_public_web" &&
          name !== "get_product_knowledge" &&
          (name !== "get_workspace_context" || input.topics.length === 0),
      );
      await Promise.all(
        tools.map(async (name) => {
          const args = toolInput(name, input.message, input.topics);
          if (!args) return;
          const result = await deps
            .runTool(name, args, {
              workspaceId: input.scope.workspaceId as string,
              accountId: input.scope.accountId ?? "",
              role: input.scope.role,
              signal: input.signal,
            })
            .catch(() => ({ ok: false as const, code: "unavailable" }));
          if (result.ok) {
            toolEvidence.push(...result.evidence);
            toolEvents.push({
              tool: name,
              ok: true,
              evidenceIds: result.evidence.map((item) => item.id),
            });
          } else {
            toolEvents.push({ tool: name, ok: false, evidenceIds: [], code: result.code });
          }
        }),
      );
      return {
        evidence: uniqueEvidence([...(retrieval.ok ? retrieval.evidence : []), ...toolEvidence]),
        toolEvents,
        memoryEvidence: memory.ok ? memory.evidence : [],
        risk: plan.risk,
        retrievalUnavailable: !retrieval.ok && retrieval.code === "unavailable",
        scopeDenied: !retrieval.ok && retrieval.code === "scope_denied",
      };
    },
    async remember(input: { message: string; scope: RailRetrievalScope }) {
      if (
        input.scope.mode !== "member" ||
        input.scope.role === "viewer" ||
        !input.scope.workspaceId ||
        !input.scope.accountId ||
        !/\b(remember|save|keep in mind)\b|จดจำ|บันทึกว่า|จำไว้/i.test(input.message)
      ) {
        return { ok: false as const, code: "not_requested" };
      }
      const content = input.message
        .replace(/^.*?\b(?:remember|save|keep in mind)\b\s*|^.*?(?:จดจำ|บันทึกว่า|จำไว้)\s*/i, "")
        .replace(/^that\s+/i, "")
        .trim();
      const result = await deps.writeMemory({
        workspaceId: input.scope.workspaceId,
        accountId: input.scope.accountId,
        kind: "preference",
        content,
        confirmed: true,
      });
      return result.ok ? { ok: true as const, kind: "preference" as const } : result;
    },
  };
}
