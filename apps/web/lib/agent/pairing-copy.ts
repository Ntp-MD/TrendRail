/**
 * Human copy for the device pairing flow. Error codes reach the page through the query
 * string, so map every known code to one bilingual sentence and never render the raw code.
 */
const ERROR_COPY: Record<string, string> = {
  workspace_changed: "พื้นที่ทำงานเปลี่ยนไป กรุณาตรวจสอบพื้นที่ทำงานและกรอกรหัสอีกครั้ง",
  read_only: "ระบบอยู่ในโหมดอ่านอย่างเดียว — จับคู่อุปกรณ์ได้เฉพาะ production",
  no_membership: "บัญชีนี้ยังไม่ได้อยู่ใน workspace — ขอคำเชิญหรือสลับ workspace ก่อน",
  permission_denied: "บัญชีนี้ไม่มีสิทธิ์ collect.run ใน workspace นี้ — ขอสิทธิ์จากเจ้าของ",
  invalid_code: "รหัสจับคู่ไม่ถูกต้องหรือหมดอายุ — สร้างโค้ดใหม่จากแอปแล้วลองอีกครั้ง",
  invalid_pairing_request: "คำขอจับคู่ไม่ถูกต้อง — สร้างโค้ดใหม่จากแอปแล้วลองอีกครั้ง",
  session: "เซสชันหมดอายุ — เข้าสู่ระบบใหม่แล้วลองอีกครั้ง",
};

export const PAIRING_FALLBACK_COPY = "จับคู่ไม่สำเร็จ — ลองอีกครั้งหรือสร้างโค้ดใหม่จากแอป";

/** Map a pairing error code (or provider message) to one sentence for the page. */
export function pairingErrorCopy(code: string): string {
  const key = code.trim().toLowerCase();
  return ERROR_COPY[key] ?? PAIRING_FALLBACK_COPY;
}
