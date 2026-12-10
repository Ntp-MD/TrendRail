import {
  morningBriefUnsubscribeSecret,
  parseUnsubscribeToken,
  verifyUnsubscribeToken,
} from "@/lib/phase4/morning-brief";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonError(status: number, code: string): Response {
  return Response.json({ ok: false, error: code }, { status, headers: NO_STORE_HEADERS });
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Token source order: `?token=` query (Email/LINE one-click link, also how
 * mail clients POST per RFC 8058) first, then a JSON POST body `{ token }`.
 */
async function tokenFromRequest(request: Request): Promise<string> {
  const fromQuery = cleanString(new URL(request.url).searchParams.get("token") ?? "");
  if (fromQuery) return fromQuery;
  if (request.method === "POST") {
    try {
      const payload: unknown = await request.json();
      if (payload && typeof payload === "object" && !Array.isArray(payload)) {
        return cleanString((payload as Record<string, unknown>).token);
      }
    } catch {
      return "";
    }
  }
  return "";
}

/**
 * One-click unsubscribe (Phase 4.1): no session required — the HMAC-signed
 * token is the credential. A valid token turns the addressed workspace's
 * Morning Brief off (`morning_brief_enabled = false`,
 * `morning_brief_channel = 'off'`); anything else is rejected and nothing
 * is updated.
 */
async function handleUnsubscribe(request: Request): Promise<Response> {
  const secret = morningBriefUnsubscribeSecret();
  if (!secret) return jsonError(503, "unsubscribe_unavailable");

  const token = await tokenFromRequest(request);
  const workspaceId = parseUnsubscribeToken(token);
  if (!token || !workspaceId || !verifyUnsubscribeToken(token, secret)) {
    return jsonError(401, "invalid_token");
  }

  const { error } = await supabaseAdmin()
    .from("workspace_tier_settings")
    .update({
      morning_brief_enabled: false,
      morning_brief_channel: "off",
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId);
  if (error) return jsonError(503, "unsubscribe_unavailable");

  return Response.json(
    { ok: true, unsubscribed: true, workspaceId },
    { headers: NO_STORE_HEADERS },
  );
}

export async function GET(request: Request): Promise<Response> {
  return handleUnsubscribe(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleUnsubscribe(request);
}
