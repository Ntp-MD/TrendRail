import "server-only";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { TOAST_COOKIE, type Toast, type ToastAction, type ToastKind } from "@/lib/toast-core";

export type { Toast, ToastAction, ToastKind } from "@/lib/toast-core";

/** One-shot flash message read by the shell ToastHost on the next render. */
export async function flashToast(
  message: string,
  kind: ToastKind = "success",
  action?: ToastAction,
): Promise<void> {
  try {
    const payload = Buffer.from(JSON.stringify({ message, kind, action }), "utf8").toString(
      "base64url",
    );
    (await cookies()).set(TOAST_COOKIE, payload, {
      path: "/",
      maxAge: 20,
      sameSite: "lax",
    });
    revalidatePath("/live", "layout");
  } catch {
    // A toast must never make the underlying action fail.
  }
}

export async function readToast(): Promise<Toast | null> {
  try {
    const raw = (await cookies()).get(TOAST_COOKIE)?.value;
    if (!raw) return null;
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<Toast>;
    if (typeof parsed.message !== "string" || !parsed.message) return null;
    const kind: ToastKind =
      parsed.kind === "error" || parsed.kind === "info" ? parsed.kind : "success";
    const action =
      parsed.action &&
      typeof parsed.action.label === "string" &&
      Array.isArray(parsed.action.ids) &&
      parsed.action.ids.length > 0
        ? { label: parsed.action.label, ids: parsed.action.ids }
        : undefined;
    return { message: parsed.message, kind, action };
  } catch {
    return null;
  }
}
