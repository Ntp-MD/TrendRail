import "server-only";

import type { RailEvidence, RailKnowledgeRole, RailToolName } from "./knowledge-types";
import { railProductFact } from "./product-knowledge";
import { searchPublicWeb } from "./retrieval";
import {
  aggregateWorkspaceRecords,
  assertRailSourceAccess,
  getWorkspaceContext,
  getWorkspaceRecord,
  searchWorkspaceRecords,
  type WorkspaceRecord,
} from "./tool-data";

export type RailToolContext = {
  workspaceId: string;
  accountId: string;
  role: RailKnowledgeRole;
  signal?: AbortSignal;
};

export type RailToolResult =
  | { ok: true; evidence: RailEvidence[]; value?: unknown }
  | { ok: false; code: "unauthorized" | "invalid" | "empty" | "unavailable" };

type ToolDeps = {
  searchRecords: typeof searchWorkspaceRecords;
  aggregateRecords: typeof aggregateWorkspaceRecords;
  getRecord: typeof getWorkspaceRecord;
  assertAccess: typeof assertRailSourceAccess;
  getContext: typeof getWorkspaceContext;
  searchWeb: typeof searchPublicWeb;
  productFact: typeof railProductFact;
};

const TOOL_NAMES = new Set<RailToolName>([
  "search_workspace_records",
  "get_workspace_record",
  "aggregate_workspace_records",
  "compare_workspace_records",
  "get_workspace_context",
  "search_public_web",
  "get_product_knowledge",
]);

const WORKSPACE_TOOLS = new Set<RailToolName>([
  "search_workspace_records",
  "get_workspace_record",
  "aggregate_workspace_records",
  "compare_workspace_records",
  "get_workspace_context",
]);

function recordEvidence(record: WorkspaceRecord): RailEvidence {
  return {
    id: `W:item:${record.id}`,
    kind: "workspace",
    sourceId: record.id,
    title: record.title,
    url: record.url,
    content: record.content,
    publishedAt: record.publishedAt,
    checkedAt: new Date().toISOString(),
    workspaceId: record.workspaceId,
    metadata: { source: record.source, keyword: record.keyword },
  };
}

function filters(input: Record<string, unknown>): {
  source?: string;
  keyword?: string;
  from?: string;
  to?: string;
} {
  return {
    source: typeof input.source === "string" ? input.source : undefined,
    keyword: typeof input.keyword === "string" ? input.keyword : undefined,
    from: typeof input.from === "string" ? input.from : undefined,
    to: typeof input.to === "string" ? input.to : undefined,
  };
}

function metric(record: WorkspaceRecord, field: string): number {
  return field === "views" ? (record.views ?? 0) : record.score;
}

export function createRailTools(deps: ToolDeps) {
  return {
    async run(
      name: RailToolName,
      input: unknown,
      context: RailToolContext,
    ): Promise<RailToolResult> {
      if (!TOOL_NAMES.has(name)) return { ok: false, code: "invalid" };
      if (WORKSPACE_TOOLS.has(name) && context.role === "viewer") {
        return { ok: false, code: "unauthorized" };
      }
      const args = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
      if (name === "search_workspace_records") {
        if (typeof args.query !== "string" || !args.query.trim()) {
          return { ok: false, code: "invalid" };
        }
        const limit = typeof args.limit === "number" ? Math.min(50, Math.trunc(args.limit)) : 20;
        const result = await deps.searchRecords({
          workspaceId: context.workspaceId,
          query: args.query,
          limit,
          filters: filters(args),
          signal: context.signal,
        });
        if (!result.ok) return result;
        return {
          ok: true,
          evidence: result.value.items.map(recordEvidence),
          value: { total: result.value.total, returned: result.value.items.length },
        };
      }
      if (name === "get_workspace_record") {
        if (typeof args.id !== "string" || !args.id) return { ok: false, code: "invalid" };
        const result = await deps.getRecord({
          workspaceId: context.workspaceId,
          id: args.id,
          signal: context.signal,
        });
        if (!result.ok)
          return result.code === "empty" ? { ok: false, code: "unauthorized" } : result;
        return { ok: true, evidence: [recordEvidence(result.value)], value: result.value };
      }
      if (name === "aggregate_workspace_records") {
        const operation = args.operation;
        const field = args.field;
        if (
          !["count", "sum", "avg", "min", "max"].includes(String(operation)) ||
          !["views", "score"].includes(String(field)) ||
          typeof args.query !== "string" ||
          !args.query.trim()
        ) {
          return { ok: false, code: "invalid" };
        }
        const result = await deps.aggregateRecords({
          workspaceId: context.workspaceId,
          query: args.query,
          operation: operation as "count" | "sum" | "avg" | "min" | "max",
          field: field as "views" | "score",
          filters: filters(args),
          signal: context.signal,
        });
        if (!result.ok) return result;
        const { value, rows } = result.value;
        return {
          ok: true,
          evidence: [
            {
              id: `W:aggregate:${context.workspaceId}:${String(operation)}:${String(field)}`,
              kind: "workspace",
              sourceId: `${operation}:${field}`,
              title: `${operation} ${field}`,
              content: JSON.stringify({ operation, field, value, rows }),
              checkedAt: new Date().toISOString(),
              workspaceId: context.workspaceId,
              metadata: { query: args.query },
            },
          ],
          value: { operation, field, value, rows },
        };
      }
      if (name === "compare_workspace_records") {
        const left = args.left as Record<string, unknown> | undefined;
        const right = args.right as Record<string, unknown> | undefined;
        const field = String(args.field ?? "score");
        if (
          !left ||
          !right ||
          typeof left.query !== "string" ||
          typeof right.query !== "string" ||
          !["views", "score"].includes(field)
        ) {
          return { ok: false, code: "invalid" };
        }
        const [leftResult, rightResult] = await Promise.all([
          deps.searchRecords({
            workspaceId: context.workspaceId,
            query: left.query,
            limit: 1,
            filters: filters(left),
            signal: context.signal,
          }),
          deps.searchRecords({
            workspaceId: context.workspaceId,
            query: right.query,
            limit: 1,
            filters: filters(right),
            signal: context.signal,
          }),
        ]);
        if (!leftResult.ok) return leftResult;
        if (!rightResult.ok) return rightResult;
        const leftRecord = leftResult.value.items[0];
        const rightRecord = rightResult.value.items[0];
        if (!leftRecord || !rightRecord) return { ok: false, code: "empty" };
        const leftValue = metric(leftRecord, field);
        const rightValue = metric(rightRecord, field);
        return {
          ok: true,
          evidence: [recordEvidence(leftRecord), recordEvidence(rightRecord)],
          value: { field, left: leftValue, right: rightValue, difference: leftValue - rightValue },
        };
      }
      if (name === "get_workspace_context") {
        if (typeof args.topic !== "string") return { ok: false, code: "invalid" };
        const allowed = await deps.assertAccess({
          workspaceId: context.workspaceId,
          source: args.topic,
          signal: context.signal,
        });
        if (!allowed) return { ok: false, code: "unauthorized" };
        const result = await deps.getContext({
          workspaceId: context.workspaceId,
          topic: args.topic,
          signal: context.signal,
        });
        if (!result.ok) return result;
        return {
          ok: true,
          evidence: result.value.evidence,
          value: result.value.value,
        };
      }
      if (name === "search_public_web") {
        if (typeof args.query !== "string" || !args.query.trim() || args.query.length > 500) {
          return { ok: false, code: "invalid" };
        }
        const result = await deps.searchWeb(args.query, { signal: context.signal });
        if (result.status === "error") return { ok: false, code: "unavailable" };
        return {
          ok: true,
          evidence: result.sources.map((source) => ({
            id: `B:${source.url}`,
            kind: "web" as const,
            sourceId: source.url,
            title: source.title,
            url: source.url,
            content: source.excerpt ?? "",
            publishedAt: source.published,
            checkedAt: source.checkedAt,
            metadata: { domain: source.domain },
          })),
          value: { sources: result.sources.length },
        };
      }
      if (typeof args.id !== "string") return { ok: false, code: "invalid" };
      const fact = deps.productFact(args.id);
      if (!fact) return { ok: false, code: "empty" };
      return {
        ok: true,
        evidence: [
          {
            id: `K:${fact.id}`,
            kind: "product",
            sourceId: fact.id,
            title: fact.labelEn,
            url: fact.href,
            content: fact.textEn,
            checkedAt: new Date().toISOString(),
          },
        ],
        value: fact,
      };
    },
  };
}

export async function runRailTool(
  name: RailToolName,
  input: unknown,
  context: RailToolContext,
): Promise<RailToolResult> {
  return createRailTools({
    searchRecords: searchWorkspaceRecords,
    aggregateRecords: aggregateWorkspaceRecords,
    getRecord: getWorkspaceRecord,
    assertAccess: assertRailSourceAccess,
    getContext: getWorkspaceContext,
    searchWeb: searchPublicWeb,
    productFact: railProductFact,
  }).run(name, input, context);
}
