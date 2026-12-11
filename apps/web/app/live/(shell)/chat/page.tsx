import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { KnowledgeHub } from "@/components/workspace/knowledge-hub";
import { activeWorkspaceId } from "@/lib/workspaces/scoped";

export const dynamic = "force-dynamic";

/**
 * `/live/chat` — dedicated Dual-Layer Fusion Chat page.
 *
 * The shell layout already renders the page `h1` (PageTitle), so the hub
 * continues the hierarchy at `h2`. Chat lives here as its own top-level
 * destination; the Brand Brain hub at `/live/knowledge` owns documents,
 * persona, and memories.
 */
export default async function ChatPage() {
  let workspaceReady = false;
  try {
    workspaceReady = Boolean(await activeWorkspaceId());
  } catch {
    workspaceReady = false;
  }

  return (
    <section className="page active" id="page-chat">
      <div className="stack">
        <div>
          <Link className="btn btn-ghost" href="/live/knowledge">
            <T th="จัดการสมองแบรนด์" />
          </Link>
        </div>
        <KnowledgeHub mode="chat" workspaceReady={workspaceReady} />
      </div>
    </section>
  );
}
