/** Shared toast constants/types (safe for client components). */

export type ToastKind = "success" | "error" | "info";
export type Toast = { message: string; kind: ToastKind };
export const TOAST_COOKIE = "trendrail-toast";
