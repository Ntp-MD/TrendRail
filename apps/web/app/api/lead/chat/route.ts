import { after, NextResponse } from "next/server";
import { readBucketQuota } from "@/lib/ai/quota";
import { getBusinessProfile } from "@/lib/ai/store";
import { readCompetitorsResult } from "@/lib/data/competitors";
import { createLeadChatPostHandler } from "@/lib/lead/chat-handler";
import { assessPersonaReadiness, extractPublicPersonaContext } from "@/lib/lead/contracts";
import {
  listWorkspaceTodos,
  readLatestBriefSnapshot,
  readRailConversationHistory,
  touchWorkspaceActivity,
} from "@/lib/lead/store";
import { resolveRailSession } from "@/lib/rail/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(): Promise<Response> {
  const session = await resolveRailSession();
  if (!session.signedIn) {
    return NextResponse.json(
      { ok: false, code: "unauthenticated" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (session.mode !== "member" || !session.workspaceId) {
    return NextResponse.json(
      { ok: false, code: "workspace_required" },
      { status: 403, headers: NO_STORE },
    );
  }

  const workspaceId = session.workspaceId;
  after(() => touchWorkspaceActivity(workspaceId));

  const [profile, competitors, brief, todos, history, chatQuota, cronQuota] = await Promise.all([
    getBusinessProfile(),
    readCompetitorsResult(),
    readLatestBriefSnapshot(),
    listWorkspaceTodos(),
    readRailConversationHistory(40),
    readBucketQuota("chat", session.workspaceId).catch(() => ({
      used: 0,
      limit: 150,
      remaining: 150,
    })),
    readBucketQuota("cron", session.workspaceId).catch(() => ({
      used: 0,
      limit: 60,
      remaining: 60,
    })),
  ]);

  const compNames = competitors.status === "ok" ? competitors.value.map((c) => c.name) : [];
  const publicPersona = extractPublicPersonaContext(profile, compNames);

  return NextResponse.json(
    {
      ok: true,
      mode: "prod",
      personaReadiness: assessPersonaReadiness(profile),
      profile,
      publicPersona,
      brief: brief.status === "ok" ? brief.value : null,
      todos,
      history,
      quotas: { chat: chatQuota, cron: cronQuota },
    },
    { headers: NO_STORE },
  );
}

export const POST = createLeadChatPostHandler();
