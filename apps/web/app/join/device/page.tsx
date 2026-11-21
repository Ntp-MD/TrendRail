import { T } from "@/components/i18n/language-provider";
import { previewPairing } from "@/lib/agent/approval";
import { createSupabaseAgentStore, type SupabaseLike } from "@/lib/agent/supabase-store";
import { getVerifiedUser } from "@/lib/auth/verified-user";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspaces/context";
import { hashOpaqueToken } from "@/lib/workspaces/tokens";

import { approvePairingAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function JoinDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; code?: string }>;
}) {
  const params = await searchParams;
  const error = params.error ?? "";
  const code = (params.code ?? "").trim();
  const client = supabaseAdmin() as unknown as SupabaseLike;
  const store = createSupabaseAgentStore(client);

  const user = await getVerifiedUser();
  const context = await getWorkspaceContext();
  const session = {
    userId: user?.id ?? "",
    workspaceId: context.workspace?.workspaceId ?? null,
    email: user?.email ?? "",
    membershipActive: Boolean(context.enabled && context.workspace),
    permissions: [...(context.workspace?.permissions ?? [])],
    isOwner: Boolean(context.workspace?.isOwner),
  };

  const preview = /^\d{8}$/.test(code)
    ? await previewPairing({
        lookup: async (codeHash) => {
          const row = await store.getPairingByCodeHash(codeHash);
          return row ? { label: row.label, workspaceId: row.workspaceId ?? "" } : null;
        },
        hash: hashOpaqueToken,
        session,
        code,
      })
    : null;

  return (
    <main className="main" id="top">
      <div className="card login-card">
        <h1>
          <T th="เชื่อถือคอมพิวเตอร์เครื่องนี้" />
        </h1>
        <p>
          <T th="ป้อนรหัสจับคู่ 8 หลัก" />
        </p>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        {preview && !preview.ok ? (
          <p className="error" role="alert">
            {preview.reason}
          </p>
        ) : null}
        {preview?.ok ? (
          <div className="pairing-preview">
            <p>
              <T th="อุปกรณ์" />: {preview.label}
            </p>
            <p>
              <T th="พื้นที่ทำงาน" />: {preview.workspaceId}
            </p>
            <p>
              <T th="สิทธิ์" />: collect.run
            </p>
          </div>
        ) : null}
        <form action={approvePairingAction}>
          <label htmlFor="code">
            <T th="รหัสจับคู่" />
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            pattern="[0-9]{8}"
            maxLength={8}
            defaultValue={preview?.ok ? code : ""}
            readOnly={Boolean(preview?.ok)}
            required
          />
          <button className="btn" type="submit">
            <T th="จับคู่เครื่องนี้" />
          </button>
        </form>
      </div>
    </main>
  );
}
