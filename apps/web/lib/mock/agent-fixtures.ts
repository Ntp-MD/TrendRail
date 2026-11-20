/** Offline preview data for the device agent settings and search picker. */

export type AgentPreviewState =
  | "online"
  | "offline"
  | "unpaired"
  | "needs_login"
  | "expired_attempt";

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
    state: "expired_attempt",
    device: "Office PC",
    label: "งานเก่าหมดอายุ",
    detail: "lease หมดแล้ว — งานจะถูกอ้างใหม่เมื่ออุปกรณ์กลับมา",
  },
];
