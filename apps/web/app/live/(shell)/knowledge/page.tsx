import Link from "next/link";

import { BrainSettings } from "@/components/live/brain-settings";
import { BusinessProfileForm } from "@/components/live/business-profile-form";
import { KnowledgeHub } from "@/components/workspace/knowledge-hub";
import { describeServerLlm } from "@/lib/ai/adapters/server";
import { readQuota } from "@/lib/ai/quota";
import { readBusinessProfileResult } from "@/lib/ai/store";
import {
  type ActivationItemId,
  computeActivationChecklist,
  countDistinctWorkspaceDocuments,
  hasCompletePersona,
  type WorkspaceKnowledgeChunkRow,
} from "@/lib/brand-brain";
import { listCompetitors } from "@/lib/data/competitors";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { readJarvisBrain } from "@/lib/rail/brain-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { isWritable } from "@/lib/variant";
import { readHandoffPromptFromSearchParams } from "@/lib/workspace-rag/handoff";
import { workspaceCapabilities } from "@/lib/workspaces/capabilities";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

import { saveBusinessProfileAction } from "../settings/actions";
import {
  addCompetitorAction,
  deleteCompetitorAction,
  toggleCompetitorConfirmAction,
} from "../settings/competitor-actions";

export const dynamic = "force-dynamic";

type KnowledgeTab = "files" | "persona" | "memory";

const CHECKLIST_LABELS: Record<ActivationItemId, string> = {
  persona: "Persona",
  files: "ไฟล์/ลิงก์แบรนด์",
  competitors: "คู่แข่ง",
  memory: "ความจำ Raily",
};

/** Distinct uploaded documents in `workspace_knowledge_chunks`; null = read unavailable. */
async function loadDocumentCount(workspaceId: string | null): Promise<number | null> {
  if (!workspaceId) return 0;
  try {
    const { data, error } = await supabaseAdmin()
      .from("workspace_knowledge_chunks")
      .select("source_type,source_name,source_url,metadata")
      .eq("workspace_id", workspaceId)
      .limit(5000);
    if (error) return null;
    return countDistinctWorkspaceDocuments((data ?? []) as unknown as WorkspaceKnowledgeChunkRow[]);
  } catch {
    return null;
  }
}

/**
 * `/live/knowledge` — unified Brand Brain Hub.
 *
 * The shell layout already renders the page `h1` (PageTitle), so the hub
 * continues the hierarchy at `h2`. A guest arriving from the free central
 * chat with `?handoffPrompt=...` lands on the persona tab with a pre-drafted
 * Business Persona card. All counts are live workspace reads.
 */
export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const lang = await getLang();
  const writable = isWritable();
  const handoffPrompt = readHandoffPromptFromSearchParams(params);
  const requestedTab = typeof params.tab === "string" ? params.tab : "";
  const activeTab: KnowledgeTab =
    requestedTab === "files" || requestedTab === "persona" || requestedTab === "memory"
      ? requestedTab
      : handoffPrompt
        ? "persona"
        : "files";

  let workspaceId: string | null = null;
  try {
    workspaceId = await activeWorkspaceId();
  } catch {
    workspaceId = null;
  }
  const workspaceReady = Boolean(workspaceId);

  const [profileResult, competitors, brainQuota, brain, documentCount, workspaceContext] =
    await Promise.all([
      readBusinessProfileResult().catch(() => ({ status: "error" }) as const),
      listCompetitors().catch(() => []),
      readQuota().catch((): null => null),
      readJarvisBrain().catch(() => null),
      loadDocumentCount(workspaceId),
      getWorkspaceContext().catch(() => null),
    ]);

  const businessProfile = profileResult.status === "ok" ? profileResult.value : null;
  const businessUpdatedAt = profileResult.status === "ok" ? profileResult.updatedAt : null;
  const businessUpdatedLabel = ((): string | null => {
    if (!businessUpdatedAt) return null;
    const parsed = new Date(businessUpdatedAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString(lang === "th" ? "th-TH" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  })();

  const caps = workspaceCapabilities(workspaceContext?.workspace ?? null, writable);
  const canManage = caps.manageItems || (writable && !workspaceContext?.enabled);

  const checklist = computeActivationChecklist({
    personaComplete: hasCompletePersona(businessProfile),
    documentCount,
    competitorCount: competitors.length,
    memoryCount: brain?.memories.length ?? 0,
  });

  return (
    <section className="page active" id="page-knowledge">
      <div className="stack">
        <section className="card settings-panel" aria-labelledby="brand-brain-checklist-title">
          <div className="card-head">
            <h2 id="brand-brain-checklist-title">{tr(lang, "เช็กลิสต์เปิดใช้งานสมองแบรนด์")}</h2>
            <span className="chart-note">
              {checklist.completed} / 4 {tr(lang, "รายการ")}
            </span>
          </div>
          <div className="settings-business-progress">
            <label className="chart-note" htmlFor="brand-brain-checklist-progress">
              {tr(lang, "ความคืบหน้า")} {checklist.completed} / 4
            </label>
            <progress
              id="brand-brain-checklist-progress"
              max={4}
              value={checklist.completed}
              aria-label={tr(lang, "ความคืบหน้าเช็กลิสต์สมองแบรนด์")}
            />
          </div>
          <ul className="settings-data-register activation-checklist">
            {checklist.items.map((item) => (
              <li key={item.id}>
                <span>
                  {tr(lang, CHECKLIST_LABELS[item.id])} {item.count ?? "—"} / {item.target}
                </span>
                {item.complete ? (
                  <span className="pill pill-green">{tr(lang, "ครบแล้ว")}</span>
                ) : (
                  <Link href={`/live/knowledge?tab=${item.tab}`}>{tr(lang, "ทำต่อ")}</Link>
                )}
              </li>
            ))}
          </ul>
          {brainQuota ? (
            <p className="chart-note">
              {trTemplate(lang, "โควตา AI เดือนนี้ ใช้ไป {used} จาก {limit} ครั้ง", {
                used: brainQuota.used.toLocaleString(lang),
                limit: brainQuota.limit.toLocaleString(lang),
              })}{" "}
              · {brainQuota.period}
            </p>
          ) : null}
          <div>
            <Link className="btn btn-primary" href="/live/chat">
              {tr(lang, "คุยกับ Raily")}
            </Link>
          </div>
        </section>

        <KnowledgeHub
          key={activeTab}
          mode="hub"
          initialTab={activeTab}
          initialHandoffPrompt={handoffPrompt}
          workspaceReady={workspaceReady}
          personaForm={
            <BusinessProfileForm
              lang={lang}
              profile={businessProfile}
              canManage={canManage}
              action={saveBusinessProfileAction}
              updatedLabel={businessUpdatedLabel}
              headingLevel={3}
            />
          }
          memoryPanel={
            <BrainSettings
              lang={lang}
              canManage={canManage}
              quota={brainQuota}
              competitors={competitors}
              serverBrain={describeServerLlm()}
              addCompetitorAction={addCompetitorAction}
              toggleCompetitorConfirmAction={toggleCompetitorConfirmAction}
              deleteCompetitorAction={deleteCompetitorAction}
            />
          }
        />
      </div>
    </section>
  );
}
