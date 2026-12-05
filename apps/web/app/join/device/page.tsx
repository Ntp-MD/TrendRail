import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { T } from "@/components/i18n/language-provider";
import { ProcessForm } from "@/components/live/process-form";
import { SubmitButton } from "@/components/submit-button";
import { previewPairing } from "@/lib/agent/approval";
import { isDeviceAgentEnabled } from "@/lib/agent/config";
import { pairingErrorCopy } from "@/lib/agent/pairing-copy";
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
  if (!isDeviceAgentEnabled()) redirect("/live?error=device_disabled");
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
          if (!row || row.approved || row.consumed || Date.now() >= row.expiresAt) return null;
          return { label: row.label, workspaceId: row.workspaceId ?? "" };
        },
        hash: hashOpaqueToken,
        session,
        code,
      })
    : null;

  const codeField = (
    <label htmlFor="code">
      <T th="รหัสจับคู่" />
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
    </label>
  );

  return (
    <main className="pairing-shell pairing-document">
      <BrandLogo />
      <section className="pairing-sheet" aria-labelledby="pairing-title">
        <header className="login-card-head">
          <h1 id="pairing-title">
            <T th="เชื่อถือคอมพิวเตอร์เครื่องนี้" />
          </h1>
          <p>
            <T th="เมื่ออนุญาตแล้ว คุณจะเลือกคอมพิวเตอร์เครื่องนี้ให้เก็บข้อมูลในพื้นที่ทำงานได้" />
          </p>
        </header>
        <div className="pairing-body">
          {error ? (
            <div className="login-alert login-alert-err" role="alert">
              <T th={pairingErrorCopy(error)} />
            </div>
          ) : null}
          {preview && !preview.ok ? (
            <div className="login-alert login-alert-err" role="alert">
              <T th={pairingErrorCopy(preview.reason)} />
            </div>
          ) : null}
          {preview?.ok ? (
            <div className="pairing-preview">
              <dl className="pairing-device-facts">
                <div>
                  <dt>
                    <T th="อุปกรณ์" />
                  </dt>
                  <dd>{preview.label}</dd>
                </div>
                <div>
                  <dt>
                    <T th="พื้นที่ทำงาน" />
                  </dt>
                  <dd>{context.workspace?.name}</dd>
                </div>
                <div>
                  <dt>
                    <T th="สิทธิ์" />
                  </dt>
                  <dd>
                    <code>collect.run</code>
                  </dd>
                </div>
              </dl>
              <p className="chart-note">
                <T th="ตรวจสอบชื่อเครื่องและพื้นที่ทำงานก่อนกดอนุมัติ — หลังจับคู่แล้วจะเลือกเครื่องนี้ได้ใน Search Now" />
              </p>
            </div>
          ) : (
            <ol className="pairing-steps chart-note">
              <li>
                <T th="เปิดแอป TrendRail Agent บนเครื่องที่ต้องการจับคู่" />
              </li>
              <li>
                <T th="กด “Pair” ในแอป แล้วคัดลอกรหัส 8 หลักที่แสดง" />
              </li>
            </ol>
          )}
          {preview?.ok ? (
            <ProcessForm
              className="login-form"
              action={approvePairingAction}
              title="กำลังจับคู่อุปกรณ์…"
              subtitle="กำลังยืนยันสิทธิ์และเชื่อมคอมพิวเตอร์กับพื้นที่ทำงานนี้"
            >
              <input type="hidden" name="workspaceId" value={preview.workspaceId} />
              {codeField}
              <SubmitButton pendingTh="กำลังดำเนินการ…">
                <T th="อนุญาตให้ใช้เครื่องนี้เก็บข้อมูล" />
              </SubmitButton>
            </ProcessForm>
          ) : (
            <form className="login-form" action="/join/device">
              {codeField}
              <SubmitButton pendingTh="กำลังตรวจสอบ…">
                <T th="ตรวจสอบอุปกรณ์" />
              </SubmitButton>
            </form>
          )}
          <p className="chart-note">
            <a href="/live/settings?section=devices">
              <T th="จัดการอุปกรณ์ที่จับคู่แล้วใน Settings" />
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
