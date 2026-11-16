/** Shared toast constants/types (safe for client components). */

export type ToastKind = "success" | "error" | "info";

/**
 * Optional undo affordance rendered inside the toast. `ids` are the soft-deleted item ids the
 * Undo control restores. Kept serializable so it survives the toast cookie (no server code).
 */
export type ToastAction = { label: string; ids: string[] };

export type Toast = { message: string; kind: ToastKind; action?: ToastAction };
export const TOAST_COOKIE = "trendrail-toast";
