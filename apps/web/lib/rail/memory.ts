import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/ssr";
import { lexicalScore } from "./knowledge-lexical";
import type { RailEvidence } from "./knowledge-types";

export type RailMemoryKind = "summary" | "preference";

export type RailMemoryRow = {
  id: string;
  workspaceId: string;
  accountId: string;
  kind: RailMemoryKind;
  content: string;
  confirmed: boolean;
  expiresAt: Date;
  updatedAt: Date;
};

type MemoryFailure = { ok: false; code: "disabled" | "unauthorized" | "invalid" | "unavailable" };
type MemoryReadResult = { ok: true; evidence: RailEvidence[] } | MemoryFailure;
type MemoryWriteResult = { ok: true; id: string } | MemoryFailure;
type MemoryClearResult = { ok: true } | MemoryFailure;

type MemoryRepo = {
  isEnabled(workspaceId: string): Promise<boolean>;
  list(scope: { workspaceId: string; accountId: string }): Promise<RailMemoryRow[]>;
  insert(row: RailMemoryRow): Promise<string>;
  clear(scope: { workspaceId: string; accountId: string }): Promise<void>;
};

const SECRET_PATTERN =
  /\b(api[ _-]?key|secret|password|token|credit card|card number)\b|รหัสผ่าน|คีย์|บัตรเครดิต/i;

function ttl(kind: RailMemoryKind, now: Date): Date {
  return new Date(now.getTime() + (kind === "summary" ? 30 : 90) * 86_400_000);
}

function mapRow(row: Record<string, unknown>): RailMemoryRow {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    accountId: String(row.account_id),
    kind: row.kind as RailMemoryKind,
    content: String(row.content ?? ""),
    confirmed: row.confirmed === true,
    expiresAt: new Date(String(row.expires_at)),
    updatedAt: new Date(String(row.updated_at)),
  };
}

function productionRepo(): MemoryRepo {
  return {
    async isEnabled(workspaceId) {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("workspaces")
        .select("rail_memory_enabled")
        .eq("id", workspaceId)
        .maybeSingle();
      return (
        !error && (data as { rail_memory_enabled?: boolean } | null)?.rail_memory_enabled === true
      );
    },
    async list(scope) {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("rail_memory")
        .select("*")
        .eq("workspace_id", scope.workspaceId)
        .eq("account_id", scope.accountId)
        .eq("confirmed", true)
        .gt("expires_at", new Date().toISOString())
        .order("updated_at", { ascending: false })
        .limit(50);
      if (error) throw new Error("rail memory read failed");
      return (data ?? []).map((row) => mapRow(row as Record<string, unknown>));
    },
    async insert(row) {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("rail_memory")
        .insert({
          workspace_id: row.workspaceId,
          account_id: row.accountId,
          kind: row.kind,
          content: row.content,
          confirmed: row.confirmed,
          expires_at: row.expiresAt.toISOString(),
        })
        .select("id")
        .single();
      if (error) throw new Error("rail memory write failed");
      return String((data as { id: string }).id);
    },
    async clear(scope) {
      const client = await createSupabaseServerClient();
      const { error } = await client
        .from("rail_memory")
        .delete()
        .eq("workspace_id", scope.workspaceId)
        .eq("account_id", scope.accountId);
      if (error) throw new Error("rail memory clear failed");
    },
  };
}

export function createRailMemory(repo: MemoryRepo, clock: () => Date = () => new Date()) {
  return {
    async read(input: {
      workspaceId: string;
      accountId: string;
      query: string;
      limit?: number;
    }): Promise<MemoryReadResult> {
      if (!input.workspaceId || !input.accountId) return { ok: false, code: "unauthorized" };
      if (!(await repo.isEnabled(input.workspaceId))) return { ok: false, code: "disabled" };
      try {
        const now = clock();
        const limit = Math.max(1, Math.min(20, Math.trunc(input.limit ?? 5)));
        const rows = (
          await repo.list({
            workspaceId: input.workspaceId,
            accountId: input.accountId,
          })
        )
          .filter(
            (row) =>
              row.workspaceId === input.workspaceId &&
              row.accountId === input.accountId &&
              row.confirmed &&
              row.expiresAt.getTime() > now.getTime(),
          )
          .map((row) => ({
            row,
            score: input.query.trim()
              ? lexicalScore({ query: input.query, title: row.content, content: row.content })
              : 1,
          }))
          .filter((entry) => entry.score > 0)
          .sort(
            (a, b) => b.score - a.score || b.row.updatedAt.getTime() - a.row.updatedAt.getTime(),
          )
          .slice(0, limit);
        return {
          ok: true,
          evidence: rows.map(({ row }) => ({
            id: `M:${row.id}`,
            kind: "memory",
            sourceId: row.id,
            title: row.kind === "summary" ? "Conversation summary" : "Confirmed preference",
            content: row.content,
            checkedAt: row.updatedAt.toISOString(),
            workspaceId: row.workspaceId,
            metadata: { kind: row.kind, expiresAt: row.expiresAt.toISOString() },
          })),
        };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    },
    async write(input: {
      workspaceId: string;
      accountId: string;
      kind: RailMemoryKind;
      content: string;
      confirmed: boolean;
    }): Promise<MemoryWriteResult> {
      if (!input.workspaceId || !input.accountId) return { ok: false, code: "unauthorized" };
      if (!(await repo.isEnabled(input.workspaceId))) return { ok: false, code: "disabled" };
      const content = input.content.trim();
      if (
        !["summary", "preference"].includes(input.kind) ||
        !input.confirmed ||
        content.length < 1 ||
        content.length > 4000 ||
        SECRET_PATTERN.test(content)
      ) {
        return { ok: false, code: "invalid" };
      }
      try {
        const now = clock();
        const id = await repo.insert({
          id: crypto.randomUUID(),
          workspaceId: input.workspaceId,
          accountId: input.accountId,
          kind: input.kind,
          content,
          confirmed: true,
          expiresAt: ttl(input.kind, now),
          updatedAt: now,
        });
        return { ok: true, id };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    },
    async clear(scope: { workspaceId: string; accountId: string }): Promise<MemoryClearResult> {
      if (!scope.workspaceId || !scope.accountId) return { ok: false, code: "unauthorized" };
      try {
        await repo.clear(scope);
        return { ok: true };
      } catch {
        return { ok: false, code: "unavailable" };
      }
    },
  };
}

export async function readRailMemory(input: {
  workspaceId: string;
  accountId: string;
  query: string;
  limit?: number;
}): Promise<MemoryReadResult> {
  return createRailMemory(productionRepo()).read(input);
}

export async function writeRailMemory(input: {
  workspaceId: string;
  accountId: string;
  kind: RailMemoryKind;
  content: string;
  confirmed: boolean;
}): Promise<MemoryWriteResult> {
  return createRailMemory(productionRepo()).write(input);
}

export async function clearRailMemory(input: {
  workspaceId: string;
  accountId: string;
}): Promise<MemoryClearResult> {
  return createRailMemory(productionRepo()).clear(input);
}
