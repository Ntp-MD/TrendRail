/**
 * Offline preview data for the device agent settings, search picker and queue.
 *
 * Hand-maintained mockup fixtures: never Supabase, never a fetch, never a real pairing.
 * Times are relative to a caller-supplied `now` so the "online" rows stay online
 * whenever the offline preview is opened.
 */

export type AgentPreviewState =
  | "online"
  | "offline"
  | "unpaired"
  | "needs_login"
  | "paused"
  | "expired_attempt";

export type AgentPreviewReadiness =
  | "ready"
  | "login_required"
  | "challenge"
  | "unsupported"
  | "unknown";

export type AgentPreviewSource = {
  source: string;
  state: AgentPreviewReadiness;
  reasonCode: string;
  verifiedAt: string | null;
};

export type AgentPreviewDevice = {
  id: string;
  label: string;
  ownerUserId: string;
  workspaceId: string;
  paused: boolean;
  revoked: boolean;
  lastSeenAt: string | null;
  appVersion: string;
  sources: AgentPreviewSource[];
};

export const PREVIEW_AGENT_USER_ID = "preview-user";
export const PREVIEW_AGENT_WORKSPACE_ID = "preview-workspace";

/** Stable ids the queue preview jobs in ./fixtures point back at. */
export const MOCK_AGENT_DEVICE_IDS = {
  online: "preview-office-pc",
  offline: "preview-desk-pc",
  needsLogin: "preview-studio-pc",
  paused: "preview-laptop",
  revoked: "preview-old-pc",
} as const;

export const MOCK_AGENT_STATES: Array<{
  state: AgentPreviewState;
  device: string;
  label: string;
  detail: string;
}> = [
  {
    state: "online",
    device: "Office PC",
    label: "พร้อมใช้งาน",
    detail: "ออนไลน์ · TikTok พร้อม",
  },
  {
    state: "offline",
    device: "Desk PC",
    label: "ออฟไลน์",
    detail: "ไม่ตอบสนอง — งานจะรอจนกว่าจะเปิดเครื่อง",
  },
  {
    state: "unpaired",
    device: "",
    label: "ยังไม่จับคู่",
    detail: "ติดตั้งแอปแล้วเปิดหน้าจับคู่เพื่อเชื่อมอุปกรณ์",
  },
  {
    state: "needs_login",
    device: "Studio PC",
    label: "ต้องเข้าสู่ระบบใหม่",
    detail: "เชื่อม TikTok อีกครั้งในแอปก่อนสั่งงาน",
  },
  {
    state: "paused",
    device: "Laptop",
    label: "หยุดชั่วคราว",
    detail: "อุปกรณ์ออนไลน์แต่หยุดรับงาน — กดทำงานต่อได้จาก Settings",
  },
  {
    state: "expired_attempt",
    device: "Office PC",
    label: "งานเก่าหมดอายุ",
    detail: "lease หมดแล้ว — งานจะถูกอ้างใหม่เมื่ออุปกรณ์กลับมา",
  },
];

function ago(now: number, ms: number): string {
  return new Date(now - ms).toISOString();
}

/**
 * Five offline device rows covering online, offline, needs-login, paused and revoked.
 * "Unpaired" is the empty-list state; the expired-attempt state lives in the queue
 * preview jobs. No data here comes from a real account.
 */
export function mockAgentDevices(now: number): AgentPreviewDevice[] {
  return [
    {
      id: MOCK_AGENT_DEVICE_IDS.online,
      label: "Office PC",
      ownerUserId: PREVIEW_AGENT_USER_ID,
      workspaceId: PREVIEW_AGENT_WORKSPACE_ID,
      paused: false,
      revoked: false,
      lastSeenAt: ago(now, 8_000),
      appVersion: "1.4.0",
      sources: [
        { source: "tiktok", state: "ready", reasonCode: "", verifiedAt: ago(now, 120_000) },
        { source: "fbads", state: "ready", reasonCode: "", verifiedAt: ago(now, 180_000) },
        { source: "ttads", state: "unknown", reasonCode: "", verifiedAt: null },
      ],
    },
    {
      id: MOCK_AGENT_DEVICE_IDS.offline,
      label: "Desk PC",
      ownerUserId: PREVIEW_AGENT_USER_ID,
      workspaceId: PREVIEW_AGENT_WORKSPACE_ID,
      paused: false,
      revoked: false,
      lastSeenAt: ago(now, 3 * 60 * 60_000),
      appVersion: "1.3.2",
      sources: [
        { source: "tiktok", state: "unknown", reasonCode: "", verifiedAt: null },
        { source: "fbads", state: "unknown", reasonCode: "", verifiedAt: null },
      ],
    },
    {
      id: MOCK_AGENT_DEVICE_IDS.needsLogin,
      label: "Studio PC",
      ownerUserId: PREVIEW_AGENT_USER_ID,
      workspaceId: PREVIEW_AGENT_WORKSPACE_ID,
      paused: false,
      revoked: false,
      lastSeenAt: ago(now, 25_000),
      appVersion: "1.4.0",
      sources: [
        {
          source: "tiktok",
          state: "login_required",
          reasonCode: "session_expired",
          verifiedAt: ago(now, 90_000),
        },
        { source: "fbads", state: "ready", reasonCode: "", verifiedAt: ago(now, 90_000) },
      ],
    },
    {
      id: MOCK_AGENT_DEVICE_IDS.paused,
      label: "Laptop",
      ownerUserId: PREVIEW_AGENT_USER_ID,
      workspaceId: PREVIEW_AGENT_WORKSPACE_ID,
      paused: true,
      revoked: false,
      lastSeenAt: ago(now, 20_000),
      appVersion: "1.4.0",
      sources: [
        { source: "tiktok", state: "ready", reasonCode: "", verifiedAt: ago(now, 240_000) },
      ],
    },
    {
      id: MOCK_AGENT_DEVICE_IDS.revoked,
      label: "Old PC",
      ownerUserId: PREVIEW_AGENT_USER_ID,
      workspaceId: PREVIEW_AGENT_WORKSPACE_ID,
      paused: false,
      revoked: true,
      lastSeenAt: ago(now, 9 * 24 * 60 * 60_000),
      appVersion: "",
      sources: [{ source: "tiktok", state: "unknown", reasonCode: "", verifiedAt: null }],
    },
  ];
}
