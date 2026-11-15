/** Tiny two-language layer. Default is English; Thai is the source copy and fallback. */

export type Lang = "en" | "th";

export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "trendrail-lang";

export function normalizeLang(value: string | null | undefined): Lang {
  return value === "th" ? "th" : DEFAULT_LANG;
}

/** English copy keyed by the existing Thai source string (source stays the fallback). */
export const EN: Record<string, string> = {
  // shell / navigation
  ภาพรวม: "Overview",
  รายการทั้งหมด: "All items",
  รายการ: "Items",
  ไอเดีย: "Ideas",
  คำยอดนิยม: "Top terms",
  ไอเดียคอนเทนต์: "Content ideas",
  คลังเก็บ: "Archive",
  แหล่งข่าว: "Sources",
  โฆษณา: "Ads",
  ตั้งค่า: "Settings",
  ถังขยะ: "Trash",
  "สลับ workspace": "Switch workspace",
  "สร้าง workspace ใหม่": "Create workspace",
  "ชื่อ workspace ใหม่": "New workspace name",
  "จัดการ workspace": "Manage workspaces",
  "ใช้ workspace ครบแล้ว": "Workspace limit reached",
  "ไม่มี workspace": "No workspace access",
  "ยินดีต้อนรับสู่ TrendRail": "Welcome to TrendRail",
  "เริ่มต้นใช้งานใน 2 ขั้นตอน": "Get started in two steps",
  "สร้าง workspace": "Create a workspace",
  "ใช้เมนู workspace ด้านบนเพื่อสลับ หรือสร้าง workspace ใหม่":
    "Use the workspace menu in the top bar to switch or create a new workspace.",
  เชิญสมาชิก: "Invite members",
  "ไปที่ Settings → Workspace members เพื่อสร้างลิงก์เชิญ (ต้องมี account อยู่แล้ว)":
    "Open Settings → Workspace members to create an invite link (the account must already exist).",
  "สร้าง workspace และแชร์ข้อมูลกับทีม/ลูกค้าได้จากที่เดียว":
    "Create workspaces and share research with your team or clients from one place.",
  "ไปที่ Settings": "Open Settings",
  เริ่มใช้งาน: "Get started",
  "ใช้รหัสผ่านที่ตั้งไว้ตอนรับ invite; magic-link login ถูกปิดแล้ว และบัญชีใหม่ต้องมี invite จากเจ้าของเท่านั้น":
    "Use the password set when you accepted the invite. Magic-link login is disabled, and new accounts require an owner invite.",
  "Google OAuth ปิดชั่วคราวจนกว่าจะยืนยันโดเมนกับ Google; ใช้รหัสผ่านแทน":
    "Google OAuth is disabled until the home-page domain is verified with Google. Use your password.",
  "บัญชีสร้างได้เฉพาะผ่านลิงก์ invite จากเจ้าของ; เปิดลิงก์เพื่อยืนยันอีเมลและตั้งรหัสผ่าน":
    "Accounts are created only from an owner invite link. Open it to verify your email and set a password.",
  เวอร์ชัน: "Version",
  ออกจากระบบ: "Sign out",
  "หน้าสรุปสำหรับลูกค้า →": "Client summary →",
  "15 พ.ย. 2026": "Nov 15, 2026",
  ค้นหา: "Search",
  ล้าง: "Clear",
  ทั้งหมด: "All",
  "โหมดอ่านอย่างเดียว — ปุ่มค้นหาและแก้ไขถูกปิดไว้": "Read-only mode — search and editing are disabled",
  โปรไฟล์: "Profile",
  "Keyword ใหม่": "New keyword",
  เลือกช่องทาง: "Select sources",
  "ข่าว (GNews)": "News (GNews)",
  "1 วัน": "1 day",
  "3 วัน": "3 days",
  "7 วัน": "7 days",
  "15 วัน": "15 days",
  "30 วัน": "30 days",
  รอคิว: "Queued",
  กำลังทำงาน: "Running",
  เสร็จแล้ว: "Done",
  ผิดพลาด: "Error",
  ยกเลิกแล้ว: "Cancelled",
  ยกเลิก: "Cancel",
  อัปเดต: "Updated",
  "อัปเดต {label}": "Updated {label}",
  "{minutes} นาทีที่แล้ว": "{minutes} min ago",
  "{hours} ชั่วโมงที่แล้ว": "{hours} h ago",
  "{days} วันที่แล้ว": "{days} d ago",
  // login
  "ยังไม่พร้อมเข้าสู่ระบบ?": "Not ready to sign in?",
  "ดู mockup": "View the mockup",
  // cookie notice
  ประกาศการใช้คุกกี้: "Cookie notice",
  ประกาศคุกกี้: "Cookie notice",
  คุกกี้ที่จำเป็น: "Essential cookies",
  "เราใช้คุกกี้ที่จำเป็นเฉพาะการเข้าสู่ระบบและความปลอดภัย ไม่มีคุกกี้วิเคราะห์หรือโฆษณา":
    "We only use essential cookies for sign-in and security. No analytics or advertising cookies.",
  รายละเอียด: "Details",
  ยอมรับ: "Accept",
  // common
  บทบาท: "Role",
  จัดการ: "Manage",
  สถานะ: "Status",
  กำลังใช้งาน: "Active",
  เก็บถาวร: "Archive",
  กู้คืน: "Restore",
  ลบ: "Delete",
  บันทึก: "Save",
  สร้าง: "Create",
  ยกเลิกคำเชิญ: "Revoke invite",
  คัดลอก: "Copy",
  คัดลอกลิงก์: "Copy link",
  "กรุณาพิมพ์ keyword ก่อนกดค้นหา": "Type a keyword before searching",
  "ยังไม่มีตาราง jobs — ให้รัน migration 20261111000000_jobs.sql":
    "The jobs table is missing — run migration 20261111000000_jobs.sql",
  "ส่งออก CSV": "Export CSV",
  "ส่งออกสำหรับ AI": "Export for AI",
  คีย์เวิร์ด: "keywords",
  ยอดวิวรวม: "Total views",
  รายการเด่น: "Featured items",
  ตัวอย่าง: "sample",
  "ดูทั้งหมด →": "View all →",
  "ยังไม่มีข้อมูลในขอบเขตนี้ — ลองขยายช่วงเวลาหรือล้างตัวกรอง":
    "No data in this scope — widen the range or clear filters",
  ยังไม่มีคำที่พบบ่อยในขอบเขตนี้: "No frequent terms in this scope",
  ไอเดียจากรายการจริง: "Ideas from real items",
  ยังไม่มีรายการให้ต่อยอด: "No items to build on yet",
  จำนวนรายการตามแหล่งข่าว: "Items by source",
  วิว: "views",
  เพลย์: "plays",
  ไลก์: "likes",
  จากรายการวิดีโอในขอบเขตนี้: "From video items in this scope",
  คำ: "terms",
  "หลังตัด stopwords": "After stopword removal",
  "การกระจายของ Reach": "Reach distribution",
  "Reach สูงสุด": "Peak reach",
  "Reach ต่ำสุด": "Lowest reach",
  "ยังไม่มีรายการที่มี reach ในขอบเขตนี้": "No items with reach in this scope",
  "ตัวอย่าง {sample} จาก {total}": "Sample of {sample} of {total}",
  "{count}/{total} รายการที่มี reach": "{count}/{total} items with reach",
};

export function tr(lang: Lang, thai: string): string {
  if (lang !== "en") return thai;
  return EN[thai] ?? thai;
}

/** English translation for a string that contains a dynamic value. */
export function trTemplate(lang: Lang, thai: string, vars: Record<string, string>): string {
  let out = tr(lang, thai);
  for (const [key, value] of Object.entries(vars)) out = out.replaceAll(`{${key}}`, value);
  return out;
}
