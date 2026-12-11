import { handleFreeChatRequest } from "@/lib/central-rag/free-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Phase 1.4 free no-login chat: `POST /api/central/chat` with
 * `{ message (1..1000), history? (<=8), lang? }`. Guests are quota-limited
 * per IP per day; answers carry a Consensus Receipt of verified HTTPS
 * sources only, or abstain honestly when no verified match exists.
 */
export async function POST(request: Request): Promise<Response> {
  return handleFreeChatRequest(request);
}
