import { NextResponse } from "next/server";

import { scopeKey } from "@/lib/rail/contracts";
import { resolveRailSession } from "@/lib/rail/session";
import { appVariant } from "@/lib/variant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public session hint for the Rail panel; never returns records or tokens. */
export async function GET() {
  if (appVariant() !== "prod") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const session = await resolveRailSession();
  const response = NextResponse.json(
    {
      mode: session.mode,
      signedIn: session.signedIn,
      workspaceName: session.workspaceName,
      scope: scopeKey({
        variant: "prod",
        accountId: session.accountId,
        workspaceId: session.workspaceId,
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
  if (session.mode === "guest") {
    response.cookies.set("trendrail-rail-guest", crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 2 * 60 * 60,
    });
  }
  return response;
}
