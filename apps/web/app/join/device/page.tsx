import { redirect } from "next/navigation";

import { approveForSession } from "@/lib/agent/approval";
import { createAgentAuth } from "@/lib/agent/auth";
import { createSupabaseAgentStore, type SupabaseLike } from "@/lib/agent/supabase-store";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { supabaseAdmin } from "@/lib/supabase/server";
import { isWritable } from "@/lib/variant";
import { getWorkspaceContext } from "@/lib/workspaces/context";

export const dynamic = "force-dynamic";

export default async function JoinDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const error = params.error ?? "";

  async function approve(formData: FormData) {
    "use server";
    if (!isWritable()) redirect("/join/device?error=read_only");
    const user = await getVerifiedUser();
    if (!user?.id) redirect("/login?next=/join/device");
    const context = await getWorkspaceContext();
    if (!context.enabled || !context.workspace) redirect("/join/device?error=no_membership");

    const result = await approveForSession({
      approve: createAgentAuth(createSupabaseAgentStore(supabaseAdmin() as unknown as SupabaseLike))
        .approvePairing,
      session: {
        userId: user.id,
        workspaceId: context.workspace.workspaceId,
        email: user.email,
        membershipActive: true,
        permissions: [...(context.workspace.permissions ?? [])],
      },
      body: { code: formData.get("code") },
    });
    if (!result.ok) redirect(`/join/device?error=${result.reason}`);
    redirect("/live?device=paired");
  }

  return (
    <main className="main" id="top">
      <div className="card login-card">
        <h1>Trust this computer</h1>
        <p>Enter the 8-digit code shown by TrendRail Agent to pair this workspace.</p>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <form action={approve}>
          <label htmlFor="code">Pairing code</label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            pattern="[0-9]{8}"
            maxLength={8}
            required
          />
          <button className="btn" type="submit">
            Pair device
          </button>
        </form>
      </div>
    </main>
  );
}
