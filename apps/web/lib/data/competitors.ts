import "server-only";

import {
  type CompetitorInput,
  type CompetitorRecord,
  validateCompetitorInput,
} from "@/lib/ai/contracts";
import { MOCK_COMPETITORS } from "@/lib/mock/previews";
import { enqueueRailIndexSafely } from "@/lib/rail/index-worker";
import { supabaseAdmin } from "@/lib/supabase/server";
import { appVariant } from "@/lib/variant";
import { activeWorkspaceId, requireActorId, writeScope } from "@/lib/workspaces/scoped";

function toCompetitorRecord(row: Record<string, unknown>): CompetitorRecord {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name ?? ""),
    aliases: Array.isArray(row.aliases)
      ? row.aliases.filter((v): v is string => typeof v === "string")
      : [],
    urls: Array.isArray(row.urls) ? row.urls.filter((v): v is string => typeof v === "string") : [],
    category: String(row.category ?? ""),
    notes: String(row.notes ?? ""),
    confirmed: Boolean(row.confirmed),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

/** List workspace competitors (mockup uses fixed offline fixtures). */
export async function listCompetitors(): Promise<CompetitorRecord[]> {
  const result = await readCompetitorsResult();
  return result.status === "ok" ? result.value : [];
}

export type CompetitorsRead =
  | { status: "ok"; value: CompetitorRecord[] }
  | { status: "empty" }
  | { status: "error" };

/** Typed competitor read: an absent list and a failed query stay distinguishable. */
export async function readCompetitorsResult(): Promise<CompetitorsRead> {
  if (appVariant() === "mockup") {
    return {
      status: "ok",
      value: MOCK_COMPETITORS.map((row) => ({
        ...row,
        aliases: [...row.aliases],
        urls: [...row.urls],
      })),
    };
  }
  try {
    const workspaceId = await activeWorkspaceId();
    if (!workspaceId) return { status: "empty" };
    const { data, error } = await supabaseAdmin()
      .from("competitors")
      .select("id,workspace_id,name,aliases,urls,category,notes,confirmed,created_at,updated_at")
      .eq("workspace_id", workspaceId)
      .order("confirmed", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) return { status: "error" };
    if (!data?.length) return { status: "empty" };
    return { status: "ok", value: (data as Record<string, unknown>[]).map(toCompetitorRecord) };
  } catch {
    return { status: "error" };
  }
}

/** Upsert a validated competitor in the active workspace. */
export async function addCompetitor(input: CompetitorInput): Promise<CompetitorRecord> {
  if (appVariant() === "mockup") {
    throw new Error("mockup mode is read-only");
  }
  const validated = validateCompetitorInput(input);
  if (!validated.ok) throw new Error(validated.error);
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const actorId = await requireActorId().catch(() => scope.ownerId);

  const { data, error } = await supabaseAdmin()
    .from("competitors")
    .upsert(
      {
        workspace_id: scope.workspaceId,
        name: validated.value.name,
        aliases: validated.value.aliases,
        urls: validated.value.urls,
        category: validated.value.category,
        notes: validated.value.notes,
        confirmed: validated.value.confirmed,
        created_by: actorId,
      },
      { onConflict: "workspace_id,name_key" },
    )
    .select("id,workspace_id,name,aliases,urls,category,notes,confirmed,created_at,updated_at")
    .single();
  if (error || !data) throw new Error(error?.message || "competitor write failed");
  const record = toCompetitorRecord(data as Record<string, unknown>);
  await enqueueRailIndexSafely({
    workspaceId: scope.workspaceId,
    eventType: "update",
    sourceType: "competitors",
    sourceId: record.id,
    payload: {
      title: record.name,
      content: [record.name, record.notes, ...record.aliases].filter(Boolean).join("\n"),
      metadata: { confirmed: record.confirmed, urls: record.urls },
    },
  });
  return record;
}

/** Toggle confirmed state of a workspace competitor. */
export async function setCompetitorConfirmed(id: string, confirmed: boolean): Promise<void> {
  if (appVariant() === "mockup") return;
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin()
    .from("competitors")
    .update({ confirmed })
    .eq("id", id)
    .eq("workspace_id", scope.workspaceId);
  if (error) throw new Error(`competitor update: ${error.message}`);
  await enqueueRailIndexSafely({
    workspaceId: scope.workspaceId,
    eventType: "update",
    sourceType: "competitors",
    sourceId: id,
    payload: {
      title: "Competitor",
      content: `Competitor ${id} confirmed=${confirmed}`,
      metadata: { confirmed },
    },
  });
}

/** Delete one workspace competitor. */
export async function deleteCompetitor(id: string): Promise<void> {
  if (appVariant() === "mockup") return;
  const scope = await writeScope();
  if (!scope.workspaceId) throw new Error("workspace context missing");
  const { error } = await supabaseAdmin()
    .from("competitors")
    .delete()
    .eq("id", id)
    .eq("workspace_id", scope.workspaceId);
  if (error) throw new Error(`competitor delete: ${error.message}`);
  await enqueueRailIndexSafely({
    workspaceId: scope.workspaceId,
    eventType: "delete",
    sourceType: "competitors",
    sourceId: id,
  });
}
