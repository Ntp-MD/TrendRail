/** Account-level workspace caps (v1, no paid plan). Pure helpers; DB enforces the same values. */
import { WORKSPACE_LIMITS } from "./rules";

export const MAX_OWNED_WORKSPACES = WORKSPACE_LIMITS.owned;
export const MAX_SHARED_WORKSPACES = WORKSPACE_LIMITS.shared;
export const MAX_TOTAL_WORKSPACES = MAX_OWNED_WORKSPACES + MAX_SHARED_WORKSPACES;

export type WorkspaceSlots = {
  /** Workspaces the account owns (not archived/deleted). */
  owned: number;
  /** Active memberships in other accounts' workspaces. */
  shared: number;
};

export type WorkspaceSlotState = WorkspaceSlots & {
  ownedRemaining: number;
  sharedRemaining: number;
  canCreateOwned: boolean;
  canAcceptShared: boolean;
  summary: string;
};

export function workspaceSlotState({ owned, shared }: WorkspaceSlots): WorkspaceSlotState {
  const ownedCount = Math.max(0, Math.floor(owned));
  const sharedCount = Math.max(0, Math.floor(shared));
  const ownedRemaining = Math.max(0, MAX_OWNED_WORKSPACES - ownedCount);
  const sharedRemaining = Math.max(0, MAX_SHARED_WORKSPACES - sharedCount);

  return {
    owned: ownedCount,
    shared: sharedCount,
    ownedRemaining,
    sharedRemaining,
    canCreateOwned: ownedRemaining > 0,
    canAcceptShared: sharedRemaining > 0,
    summary: `${ownedCount}/${MAX_OWNED_WORKSPACES} owned · ${sharedCount}/${MAX_SHARED_WORKSPACES} shared`,
  };
}

export const LIMIT_MESSAGES = {
  createOwned: `ใช้ workspace ที่คุณเป็นเจ้าของครบ ${MAX_OWNED_WORKSPACES}/${MAX_OWNED_WORKSPACES} แล้ว — เก็บถาวรหรือลบ workspace เก่าก่อน`,
  acceptShared: `คุณเป็นสมาชิก workspace ของคนอื่นครบ ${MAX_SHARED_WORKSPACES}/${MAX_SHARED_WORKSPACES} แล้ว — ออกจาก workspace อื่นก่อนแล้วลองใหม่`,
  createOwnedDb: "workspace_limit_owned",
  acceptSharedDb: "workspace_limit_shared",
} as const;
