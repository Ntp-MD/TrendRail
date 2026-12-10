import { KnowledgeHub } from "@/components/workspace/knowledge-hub";
import { readHandoffPromptFromSearchParams } from "@/lib/workspace-rag/handoff";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

/**
 * `/live/knowledge` — Workspace Knowledge & Fusion Chat (Phase 2.4).
 *
 * The shell layout already renders the page `h1` (PageTitle), so the hub
 * continues the hierarchy at `h2`. A guest arriving from the free central
 * chat with `?handoffPrompt=...` gets a pre-drafted Business Persona card;
 * the active workspace (when one resolves) gates the private-document side
 * while Central market answers remain available either way.
 */
export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const handoffPrompt = readHandoffPromptFromSearchParams(params);

  let workspaceReady = false;
  try {
    workspaceReady = Boolean(await activeWorkspaceId());
  } catch {
    workspaceReady = false;
  }

  return (
    <section className="page active" id="page-knowledge">
      <KnowledgeHub initialHandoffPrompt={handoffPrompt} workspaceReady={workspaceReady} />
    </section>
  );
}
