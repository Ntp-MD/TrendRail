/** Tiny two-language layer. Default is English; Thai is the source copy and fallback. */

export type Lang = "en" | "th";

export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "trendrail-lang";

export function normalizeLang(value: string | null | undefined): Lang {
  return value === "th" ? "th" : DEFAULT_LANG;
}

/** English copy keyed by the existing Thai source string (source stays the fallback). */
export const EN: Record<string, string> = {
  คัดลอกดราฟต์: "Copy draft",
  "คัดลอกไม่ได้ เลือกข้อความแล้วคัดลอกด้วยตนเอง": "Copy was blocked. Select the text and copy it manually.",
  "ดูรายการที่มีคำว่า {word}": "View items containing {word}",
  "เก็บในช่วง {count} วันที่ผ่านมา": "Collected in the last {count} days",
  ร่างจากข้อค้นพบ: "Draft from finding",
  ไม่พบร่างนี้ในพื้นที่ทำงาน: "This draft could not be found in this workspace.",
  ไม่พบเวอร์ชันการวิเคราะห์ที่ขอในพื้นที่ทำงานนี้:
    "This analysis revision could not be found in this workspace.",
  กลับไปข้อค้นพบต้นทาง: "Back to the analysis revision",
  ดูไอเดียทั้งหมด: "Browse ideas",
  ส่งออกตามตัวกรองและช่วงเวลาที่เก็บข้อมูล: "Exports follow the filters and collection window.",
  บันทึกล่าสุดในชุดตัวอย่าง: "Latest saved in this sample",
  รายการที่เก็บล่าสุด: "Latest in your collection",
  ตัวกรอง: "Filters",
  ข้อมูลตัวอย่าง: "Sample data",
  เปิดต้นฉบับ: "Read original",
  ยังไม่มีรายการที่เก็บไว้: "Your collection starts here",
  เริ่มเก็บข้อมูล: "Start collecting",
  ทุกช่วงเวลา: "All time",
  "สถิติแหล่งข่าว คีย์เวิร์ด และยอดวิวคำนวณจากตัวอย่าง {count} รายการ":
    "Source, keyword and view figures are based on a sample of {count} items.",
  เลือกทุกรายการในหน้านี้: "Select all items on this page",
  "เลือก {count} รายการในหน้านี้": "{count} selected on this page",
  ล้างการเลือก: "Clear selection",
  "ย้าย {count} รายการไปถังขยะ?": "Move {count} to Trash?",
  "กู้คืนรายการจากถังขยะได้ภายใน 7 วัน": "You can restore these items from Trash for 7 days.",
  ย้ายไปถังขยะ: "Move to Trash",
  ไม่พบรายการที่ตรงกับตัวกรอง: "No items match these filters.",
  ยังไม่มีรายการที่ใช้งานอยู่: "No active items yet.",
  ล้างตัวกรอง: "Clear filters",
  ดูรายการ: "View item",
  แก้ไขรายการ: "Edit item",
  กลับไปรายการ: "Back to items",
  เนื้อหา: "Body",
  คะแนน: "Score",
  อัปเดตล่าสุด: "Last updated",
  รีเฟรชคิว: "Refresh queue",
  "กำลังโหลด…": "Refreshing…",
  ไม่สามารถยืนยันสิทธิ์เก็บข้อมูลในพื้นที่ทำงานนี้ได้:
    "Collection permission could not be verified for this workspace.",
  พิมพ์คีย์เวิร์ดหรือเลือกโปรไฟล์ก่อนค้นหา: "Enter a keyword or select a profile before searching.",
  เลือกแหล่งข่าวอย่างน้อยหนึ่งช่องทาง: "Select at least one source.",
  งานบนอุปกรณ์ต้องเลือกแหล่งข่าวหนึ่งช่องทาง: "Select exactly one source for a device search.",
  "แหล่งข่าวนี้ไม่รองรับบนอุปกรณ์ เลือกแหล่งอื่นหรือรันบนเซิร์ฟเวอร์":
    "This source is unavailable on devices. Choose another source or run on the server.",
  "งานบนอุปกรณ์ต้องใช้คีย์เวิร์ดเดียว หากต้องการใช้โปรไฟล์ให้เลือกเซิร์ฟเวอร์":
    "Enter one keyword for a device search, or select the server to use a profile.",
  "ใช้อุปกรณ์นี้ไม่ได้ในขณะนี้ เลือกอุปกรณ์อื่นหรือรันบนเซิร์ฟเวอร์":
    "This device is unavailable. Choose another device or run on the server.",
  "เพิ่มงานเข้าคิวไม่สำเร็จ กรุณาลองอีกครั้ง": "Could not add this search to the queue. Try again.",
  ใช้แหล่งข่าวของโปรไฟล์: "Sources from this profile",
  เซิร์ฟเวอร์เริ่มงานนี้ได้โดยอัตโนมัติ: "The server can start this search automatically.",
  การเก็บผ่านอุปกรณ์ถูกปิดไว้ชั่วคราว: "Device-based collection is disabled.",
  // shell / navigation
  ภาพรวม: "Overview",
  รายการทั้งหมด: "All items",
  พื้นที่ทำงานวิเคราะห์: "Analysis workbench",
  รายการ: "Items",
  ไอเดีย: "Ideas",
  "คำยอดนิยม": "Top terms",
  วิเคราะห์: "Analyze",
  เริ่มจากคำถามธุรกิจของคุณ: "Start with your business question",
  คำถามที่ต้องการวิเคราะห์: "Question to answer",
  "เริ่มวิเคราะห์ →": "Start analysis →",
  "เปิดตัวอย่างการวิเคราะห์ →": "Open sample analysis →",
  "เช่น คู่แข่งในย่านตั้งราคาโปรอย่างไร?": "e.g. Which nearby offers cost less than ours?",
  "เช่น ข้อเสนอของ {competitors} ต่างจากเราอย่างไร?": "e.g. How do {competitors} offers compare to ours?",
  "เช่น คู่แข่งตั้งราคาหรือโปรสำหรับ {products} อย่างไร?": "e.g. How do competitors price or promote {products}?",
  "จาก {count} รายการ": "based on {count} items",
  สรุปอัตโนมัติจากข้อมูลดิบ: "rule-based summary",
  "ต้องเป็น Editor ขึ้นไปจึงจะสร้างสรุป AI ได้": "An editor or owner can generate an AI summary.",
  "1. ธุรกิจของคุณ": "1. Your business",
  "2. เสาหลักคอนเทนต์": "2. Content pillars",
  "3. ปฏิทินรายสัปดาห์": "3. Weekly calendar",
  "ปรับข้อมูลเฉพาะแผนนี้": "Adjust brief for this plan",
  "กรอกข้อมูลธุรกิจในขั้นตอนที่ 1 แล้วสร้างกลยุทธ์ก่อน": "Fill in step 1 and generate a strategy first.",
  "อนุมัติแล้ว — ไปต่อขั้นตอนที่ 3 ได้เลย": "Approved — ready for step 3.",
  "อนุมัติเสาหลักในขั้นตอนที่ 2 ก่อนสร้างปฏิทิน": "Approve pillars in step 2 before generating the calendar.",
  วางแผนคอนเทนต์รายสัปดาห์: "Build a weekly content plan",
  "เปลี่ยนข้อค้นพบเป็นโพสต์ด้วย AI": "Turn this finding into an AI post",
  สร้างคอนเทนต์: "Generate content",
  สไตล์: "Style",
  รูปแบบ: "Format",
  ทางการ: "Formal",
  กันเอง: "Casual",
  ขาย: "Sales",
  เล่าเรื่อง: "Storytelling",
  สร้างคอนเทนต์จากรายการนี้: "Draft content from this item",
  สร้างดราฟต์: "Draft content",
  "โฆษณาเก็บแบบค้นหาด้วยตนเอง": "Collected via manual search",
  "โฆษณาจะอัปเดตเมื่อกดค้นหาด้วยตนเองจากหน้าภาพรวม (เลือก FB Ads หรือ TikTok Ads)":
    "Ads update when you run a manual search from Overview (select FB Ads or TikTok Ads).",
  "ไปที่หน้าภาพรวมแล้วเลือก FB Ads หรือ TikTok Ads ในช่องค้นหา เพื่อเก็บแคมเปญแรกของคุณ":
    "Go to Overview and select FB Ads or TikTok Ads in the search bar to save your first campaigns.",
  แหล่งข่าวที่พร้อมต่อใช้งาน: "Ready sources",
  "แหล่งข่าวเพิ่มเติมที่วางแผนไว้ ({count})": "Additional planned channels ({count})",
  เว็บสาธารณะ: "Public web",
  บัญชีที่ล็อกอิน: "Signed-in browser",
  "ข้อมูลตัวอย่าง — ปิดการค้นหาจริงในโหมดตัวอย่าง": "Sample data · search is disabled in preview mode",
  // Settings EN mappings
  เจ้าของพื้นที่ทำงาน: "Workspace owner",
  เจ้าของระบบ: "Owner",
  สมาชิกที่ได้รับเชิญ: "Invited member",
  อ่านอย่างเดียว: "Read-only",
  ชื่อผู้ใช้: "Name",
  สิทธิ์เข้าถึง: "Access",
  "คุณเป็นเจ้าของพื้นที่ทำงานและข้อมูลทั้งหมด": "You own this workspace and its data.",
  "สมาชิกที่ได้รับเชิญจะใช้พื้นที่ทำงานและข้อมูลนี้ร่วมกัน":
    "Invited members share this workspace and its data.",
  รหัสผ่านเข้าสู่ระบบ: "Sign-in password",
  "ปิดการเข้าสู่ระบบด้วย magic-link ชั่วคราว": "Magic-link login is disabled",
  อัปเดตรหัสผ่านแล้ว: "Password updated.",
  "ไม่สามารถอัปเดตรหัสผ่านได้ กรุณาลองใหม่": "Could not update the password. Try again.",
  ไม่สามารถเปลี่ยนรหัสผ่านในโหมดตัวอย่าง: "Password changes are unavailable in the mockup.",
  รหัสผ่านใหม่: "New password",
  ยืนยันรหัสผ่าน: "Confirm password",
  บันทึกรหัสผ่าน: "Save password",
  "คุณไม่มีสิทธิ์จัดการลิงก์แชร์ในพื้นที่ทำงานนี้":
    "You do not have permission to manage share links in this workspace.",
  "บันทึกไว้ {count} โปรไฟล์": "{count} saved",
  คีย์เวิร์ดหลัก: "Keywords",
  การจัดการ: "Actions",
  ยังไม่มีโปรไฟล์คำค้น: "No profiles yet.",
  ชื่อโปรไฟล์: "Profile name",
  "คั่นด้วยเครื่องหมายจุลภาค (,)": "comma separated",
  บันทึกโปรไฟล์: "Save profile",
  ยังไม่บันทึก: "Not saved",
  ชื่อธุรกิจ: "Business name",
  "คู่แข่ง (ไม่บังคับ)": "Competitors (optional)",
  โทนเสียง: "Tone",
  "ทางการ (Formal)": "Formal",
  "กันเอง (Casual)": "Casual",
  "ชวนซื้อ (Sales)": "Sales",
  "เล่าเรื่อง (Storytelling)": "Storytelling",
  บันทึกข้อมูลธุรกิจ: "Save business profile",
  "AI จะเก่งขึ้นมากถ้าบอกมันว่าคุณขายอะไร — กรอกข้อมูลธุรกิจไว้ตรงนี้ สักข้อก็พอ":
    "AI answers get much sharper when you tell it what you sell — fill in at least one field here.",
  "เช่น ร้านกาแฟสเปเชียลตี้": "e.g. Specialty Coffee Shop",
  "เช่น ร้านกาแฟเจ้าดังในย่าน": "e.g. Popular cafe nearby",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะแก้ไขข้อมูลธุรกิจได้":
    "Permission denied — Editor or higher required to edit the business profile.",
  ฐานข้อมูลพื้นที่ทำงาน: "Workspace database",
  รายการที่ใช้งานอยู่: "Active items",
  ส่งออกและนำเข้าข้อมูล: "Export & import",
  เฉพาะรายการที่ใช้งานอยู่: "Active items only",
  "ส่งออกรายการเป็น JSON": "Export active items (JSON)",
  "ส่งออกรายการ CSV": "Export items CSV",
  "ไฟล์รายการ JSON": "Items JSON file",
  "นำเข้าไฟล์ JSON": "Import items JSON",
  เซสชันเก็บข้อมูลบนเครื่อง: "Collector sessions",
  เฉพาะบนเครื่องเจ้าของระบบ: "Local only",
  "แหล่งข่าวที่ต้องล็อกอิน (TikTok / FB Ads / TikTok Ads) ใช้เซสชันบนเครื่องของเจ้าของระบบและตัวรันเบื้องหลัง ส่วนช่องทางเว็บทั้งหมดทำงานได้ทันทีบนคลาวด์":
    "Login-based sources (TikTok / FB Ads / TikTok Ads) use a browser session on the workspace owner's machine with the background worker. All web sources run directly in the cloud.",
  คำสั่งสำหรับผู้ดูแลระบบ: "Setup command for workspace owner",
  ล้างรายการเก่า: "Prune old items",
  "เฉพาะข่าวและโพสต์ (ไม่ลบโฆษณา)": "Organic sources only",
  "เก่ากว่า (วัน)": "Older than (days)",
  ลบข้อมูลเก่า: "Prune",
  สรุปตามแหล่งที่เก็บมา: "Collected breakdown",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างสรุป AI ได้":
    "Permission denied — Editor role or higher is required to generate an AI summary.",
  กรุณาอนุมัติเสาหลักก่อนสร้างปฏิทิน: "Approve the content pillars before generating the calendar.",
  "ขั้นตอนนี้แก้ไขไม่ได้ — แก้ไขได้เฉพาะเสาหลัก":
    "This step cannot be edited — only pillars are editable.",
  "อนุมัติเสาหลักแล้ว — ไปสร้างปฏิทินได้เลย": "Pillars approved — ready to build your calendar.",
  ไอเดียคอนเทนต์: "Content ideas",
  แผนคอนเทนต์: "Content plan",
  เก็บข้อมูล: "Collect content",
  เพิ่มเข้าคิวแล้ว: "Added to queue",
  "งานในคิว {count} งาน": "{count} in queue",
  อุปกรณ์ที่จับคู่แล้ว: "Paired devices",
  เลือกอุปกรณ์: "Choose device",
  ต้องเข้าสู่ระบบใหม่: "Needs sign-in",
  เชื่อถือคอมพิวเตอร์เครื่องนี้: "Trust this computer",
  เชื่อมต่อคอมพิวเตอร์: "Connect a computer",
  ตรวจสอบอุปกรณ์: "Review device",
  อนุญาตให้ใช้เครื่องนี้เก็บข้อมูล: "Allow collection on this computer",
  "เมื่ออนุญาตแล้ว คุณจะเลือกคอมพิวเตอร์เครื่องนี้ให้เก็บข้อมูลในพื้นที่ทำงานได้":
    "Once approved, you can select this computer to collect data for your workspace.",
  "พื้นที่ทำงานเปลี่ยนไป กรุณาตรวจสอบพื้นที่ทำงานและกรอกรหัสอีกครั้ง":
    "Your workspace changed. Check your workspace and enter the pairing code again.",
  "ป้อนรหัสจับคู่ 8 หลัก": "Enter the 8-digit pairing code",
  จับคู่เครื่องนี้: "Pair this device",
  รหัสจับคู่: "Pairing code",
  "เปิดแอป TrendRail Agent บนเครื่องที่ต้องการจับคู่":
    "Open the TrendRail Agent app on the computer you want to pair.",
  "กด “Pair” ในแอป แล้วคัดลอกรหัส 8 หลักที่แสดง":
    "Press “Pair” in the app and copy the 8-digit code it shows.",
  "กรอกรหัสด้านล่างแล้วกด “จับคู่เครื่องนี้”": "Enter the code below and press “Pair this device”.",
  "ตรวจสอบชื่อเครื่องและพื้นที่ทำงานก่อนกดอนุมัติ — หลังจับคู่แล้วจะเลือกเครื่องนี้ได้ใน Search Now":
    "Check the device name and workspace before approving — afterwards you can pick this computer in Search Now.",
  "จัดการอุปกรณ์ที่จับคู่แล้วใน Settings": "Manage paired devices in Settings",
  "จับคู่อุปกรณ์สำเร็จ — เลือกเครื่องนี้ในช่อง “ตำแหน่งที่รัน”": "Device paired — choose it under “Run on”.",
  "ระบบอยู่ในโหมดอ่านอย่างเดียว — จับคู่อุปกรณ์ได้เฉพาะ production":
    "This deployment is read-only — pair devices on production.",
  "บัญชีนี้ยังไม่ได้อยู่ใน workspace — ขอคำเชิญหรือสลับ workspace ก่อน":
    "This account is not in a workspace yet — ask for an invite or switch workspace.",
  "บัญชีนี้ไม่มีสิทธิ์ collect.run ใน workspace นี้ — ขอสิทธิ์จากเจ้าของ":
    "This account lacks collect.run in this workspace — ask the owner.",
  "รหัสจับคู่ไม่ถูกต้องหรือหมดอายุ — สร้างโค้ดใหม่จากแอปแล้วลองอีกครั้ง":
    "The pairing code is invalid or expired — generate a new code in the app and try again.",
  "คำขอจับคู่ไม่ถูกต้อง — สร้างโค้ดใหม่จากแอปแล้วลองอีกครั้ง":
    "The pairing request was invalid — generate a new code in the app and try again.",
  "เซสชันหมดอายุ — เข้าสู่ระบบใหม่แล้วลองอีกครั้ง": "Your session expired — sign in again and retry.",
  "จับคู่ไม่สำเร็จ — ลองอีกครั้งหรือสร้างโค้ดใหม่จากแอป":
    "Pairing failed — try again or generate a new code in the app.",
  รออุปกรณ์: "Waiting for device",
  "งานนี้จะเริ่มเมื่ออุปกรณ์ออนไลน์ — เปิดแอป TrendRail Agent ไว้":
    "This job starts when the device is online — keep the TrendRail Agent app open.",
  "จับคู่อุปกรณ์ใน Settings": "Pair a device in Settings",
  เริ่มค้นหาด้วยตนเอง: "Manual search",
  ค้นหาเพื่อเก็บข้อมูลตามคีย์เวิร์ดและช่องทางที่เลือก:
    "Search to collect content for the selected keyword and sources.",
  เลือกได้เฉพาะแหล่งข่าวที่เปิดใช้งานและพร้อมค้นหา:
    "Only enabled sources that are ready to search appear here.",
  "เลือกค้นหาได้ {live}/{total} แหล่ง": "{live}/{total} available in Search Now",
  เลือกได้ในหน้าค้นหา: "Available in Search Now",
  เชื่อมต่อก่อนค้นหา: "Connect to use in Search Now",
  ปิดในหน้าค้นหา: "Disabled in Search Now",
  "เก็บผ่าน worker": "Worker collection",
  ยังไม่มีแหล่งข่าวที่พร้อมค้นหา: "No sources are ready to search.",
  ต้องมีสิทธิ์จัดการแหล่งข่าวในพื้นที่ทำงานนี้: "Managing sources requires permission in this workspace.",
  จัดการแหล่งข่าว: "Manage sources",
  ตัวกรองข้อมูล: "Filter collected content",
  "สรุป AI": "AI summary",
  สร้างสรุป: "Generate summary",
  สร้างสรุปใหม่: "Regenerate summary",
  "วิเคราะห์ SWOT": "Analyze SWOT",
  "วิเคราะห์ SWOT ใหม่": "Analyze SWOT again",
  ประเด็นเด่น: "Key findings",
  ความเสี่ยง: "Risks",
  ทำอะไรต่อ: "Next steps",
  จุดแข็ง: "Strengths",
  จุดอ่อน: "Weaknesses",
  โอกาส: "Opportunities",
  อุปสรรค: "Threats",
  "ยังไม่มีสรุป AI ในขอบเขตนี้ — กดสร้างสรุปเพื่อเริ่มต้น":
    "No AI summary for these filters yet. Generate a summary to get started.",
  "ยังไม่มี SWOT ในขอบเขตนี้ — กดวิเคราะห์ SWOT เพื่อเริ่มต้น":
    "No SWOT analysis for these filters yet. Analyze SWOT to get started.",
  "ต้องเป็น Editor ขึ้นไปจึงจะวิเคราะห์ SWOT ได้": "An editor or owner can generate a SWOT analysis.",
  "ยังไม่มี Business Profile — ": "No business profile yet. ",
  "ไปกรอกใน Settings": "Add one in Settings",
  "ข้อมูลนี้ใช้ประกอบการตอบของ AI และจะถูกส่งไปประมวลผลกับผู้ให้บริการ AI ภายนอก (SenseNova / Google Gemini) เมื่อสร้างสรุป คอนเทนต์ แผน หรือ SWOT":
    "AI uses this information to shape its answers and sends it to the external AI provider (SenseNova / Google Gemini) when generating a summary, content draft, plan, or SWOT analysis.",
  "กรอกสินค้า/บริการ กลุ่มเป้าหมาย หรือเป้าหมายอย่างน้อยหนึ่งข้อ":
    "Fill in at least one of products/services, target audience, or goals.",
  คลังเก็บ: "Archive",
  แหล่งข่าว: "Sources",
  การเชื่อมต่อข้อมูล: "Integrations",
  คิวงาน: "Queue",
  โฆษณา: "Ads",
  ตั้งค่า: "Settings",
  บัญชี: "Account",
  พื้นที่ทำงาน: "Workspace",
  การแชร์: "Sharing",
  ข้อมูล: "Data",
  "Business profile": "Business profile",
  ข้อมูลธุรกิจ: "Business profile",
  อุปกรณ์: "Devices",
  "ส่วนของ Settings": "Settings sections",
  แชร์ให้ลูกค้า: "Client share",
  เครื่องมือข้อมูล: "Data tools",
  เครื่องมือ: "Tools",
  โปรไฟล์คำค้น: "Search profiles",
  งานเก็บข้อมูล: "Collection jobs",
  ถังขยะ: "Trash",
  ค้นคว้า: "Research",
  คลัง: "Library",
  คอลเลกชัน: "Collection",
  เพิ่มเติม: "More",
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
  ดูขั้นตอน: "See steps",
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
  "ทุกสัญญาณ.": "Every signal.",
  หนึ่งเส้นทาง: "One rail.",
  "เทรนด์ คอนเทนต์ โฆษณา และลีดสำหรับแบรนด์ไทย — รวมอยู่ในคอนโซลเดียว พร้อมสำหรับก้าวต่อไป":
    "Trends, content, ads and leads for Thai brands — collected in one console and ready for the next move.",
  แชร์แบบอ่านอย่างเดียวให้ลูกค้า: "Read-only live sharing for clients",
  "บัญชีแบบรับเชิญเท่านั้น · เข้าสู่ระบบด้วยรหัสผ่าน": "Invite-only accounts · password sign-in",
  คอนโซลเจ้าของ: "Owner console",
  "เข้าสู่ระบบ · TrendRail": "Sign in · TrendRail",
  "การเข้าสู่ระบบสำหรับเจ้าของ TrendRail": "Owner access to the TrendRail social intelligence console.",
  "เข้าสู่ระบบสู่ TrendRail": "Sign in to TrendRail",
  เข้าสู่ระบบด้วยรหัสผ่านที่เจ้าของให้: "Sign in with your password.",
  อีเมล: "Email",
  รหัสผ่าน: "Password",
  ป้อนรหัสผ่านของคุณ: "Enter your password",
  เข้าสู่ระบบด้วยรหัสผ่าน: "Sign in with password",
  "ดำเนินการต่อด้วย Google": "Continue with Google",
  หรือ: "or",
  "การเข้าสู่ระบบด้วย Google ไม่พร้อมใช้งาน ใช้รหัสผ่านแทน":
    "Google sign-in is unavailable. Use your password.",
  "การเข้าสู่ระบบด้วย Google ไม่สามารถใช้งานได้ตอนนี้ ใช้อีเมลแทน":
    "Google sign-in is unavailable right now. Use email instead.",
  "ลืมรหัสผ่าน?": "Forgot password?",
  ส่งลิงก์รีเซ็ตรหัสผ่าน: "Send password reset link",
  "ใหม่ที่นี่? ขอคำเชิญจากเจ้าของ": "New here? Ask the owner for an invite.",
  "บัญชีนี้ไม่มีสิทธิ์เข้าถึง ขอคำเชิญจากเจ้าของ":
    "This account does not have access. Ask the owner for an invite.",
  ออกจากระบบและเปลี่ยนบัญชี: "Sign out and switch account",
  "ส่งลิงก์รีเซ็ตรหัสผ่านแล้ว ตรวจสอบอีเมลของคุณและเปิดบนอุปกรณ์นี้":
    "Password reset link sent. Check your email and open it on this device.",
  ป้อนอีเมลที่ถูกต้อง: "Enter a valid email address.",
  "ไม่สามารถส่งลิงก์รีเซ็ตได้ ลองอีกครั้ง": "Could not send the reset link. Try again.",
  ป้อนอีเมลและรหัสผ่าน: "Enter email and password.",
  อีเมลหรือรหัสผ่านไม่ถูกต้อง: "Invalid email or password.",
  ความเป็นส่วนตัวและคุกกี้: "Privacy & cookies",
  ภาษา: "Language",
  ลักษณะการแสดงผล: "Appearance",
  โหมดมืด: "Dark mode",
  "กำลังคำนวณเวลา…": "Estimating time…",
  ไม่สามารถประมาณเวลาได้: "No estimate available",
  "เหลืออีก {time}": "{time} left",
  ความคืบหน้า: "Progress",
  ดูงาน: "View jobs",
  // expandable per-source queue detail
  ไม่มีข้อมูลแยกตามแหล่งข่าว: "No per-source data recorded for this job",
  กำลังดำเนินการ: "In progress",
  ข้ามแล้ว: "Skipped",
  // cookie notice
  ประกาศการใช้คุกกี้: "Cookie notice",
  ประกาศคุกกี้: "Cookie notice",
  คุกกี้ที่จำเป็น: "Essential cookies",
  "เราใช้คุกกี้ที่จำเป็นเฉพาะการเข้าสู่ระบบและความปลอดภัย ไม่มีคุกกี้วิเคราะห์หรือโฆษณา":
    "We only use essential cookies for sign-in and security. No analytics or advertising cookies.",
  รายละเอียด: "Details",
  ไม่ระบุ: "Not provided",
  ช่วงวันที่: "Date range",
  เผยแพร่เมื่อ: "Published",
  "เลือก {title}": "Select {title}",
  "แสดง {first}–{last} จาก {total} รายการ": "Showing {first}–{last} of {total} items",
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
  // items page
  วันที่: "Date",
  บันทึกเมื่อ: "Saved",
  หัวข้อ: "Title",
  วันนี้: "Today",
  ช่วง: "Last",
  วัน: "days",
  คลิกหัวข้อเพื่อเปิดต้นฉบับ: "Click a title to open the source",
  "มาก → น้อย": "High → low",
  "น้อย → มาก": "Low → high",
  ทุกคีย์เวิร์ด: "All keywords",
  "หัวข้อหรือแหล่งข่าว…": "Title or source…",
  ทุกแหล่งข่าว: "All sources",
  เรียงตาม: "Sort by",
  ทิศทาง: "Direction",
  ตั้งแต่: "From",
  ถึง: "To",
  ต่อหน้า: "Per page",
  กรอง: "Filter",
  รีเซ็ต: "Reset",
  เพิ่มรายการ: "Add item",
  "เช่น AI agent": "e.g. AI agent",
  หัวข้อที่ต้องการบันทึก: "Title to save",
  "ช่อง / เพจ": "Channel / page",
  ชื่อช่องหรือเพจ: "Channel or page name",
  ผลลัพธ์: "Results",
  รีเฟรชยอดวิว: "Refresh views",
  "รายละเอียดการส่งออก AI": "AI export details",
  "ดาวน์โหลดรายการที่ตรงกับตัวกรองเป็น CSV พร้อมคู่มือ Markdown และ prompt สำหรับ AI ของคุณ — TrendRail ไม่ได้ส่งข้อมูลออกไปที่ไหน":
    "Download the filtered items as CSV with a Markdown guide and a prompt for your AI — TrendRail does not send data anywhere.",
  "CSV ชุดข้อมูล": "CSV dataset",
  "คู่มือ + prompt (Markdown)": "Guide + prompt (Markdown)",
  "ไม่รวมรายการที่ติ๊กเลือก — ใช้ตัวกรองเพื่อจำกัดขอบเขต และวันที่อ้างอิงจากค่า published ที่บันทึกไว้":
    "Excludes ticked items — use filters to limit the scope; dates use the saved published value.",
  แก้ไข: "Edit",
  เก็บเข้าคลัง: "Archive",
  "ไม่พบรายการที่ตรงกับเงื่อนไข — ลองล้างตัวกรองหรือเก็บข้อมูลเพิ่ม":
    "No items match — try clearing filters or collecting more data",
  ลบที่เลือก: "Delete selected",
  "ย้ายไป keyword…": "Move to keyword…",
  ย้าย: "Move",
  หน้า: "Page",
  ก่อนหน้า: "Previous",
  ถัดไป: "Next",
  "{count} รายการ": "{count} items",
  "{count} คำ": "{count} terms",
  // terms page
  ใหม่: "New",
  กำลังมา: "Rising",
  ค้นหาในคำ: "Search in terms",
  "กรองคำ/คีย์เวิร์ด…": "Filter terms/keywords…",
  ตรงกัน: "matching",
  เทียบกับช่วงก่อนหน้าที่ความยาวเท่ากัน: "Compared with an equal-length previous window",
  ยังไม่มีข้อมูลช่วงก่อนหน้าให้เทียบ: "No previous window to compare yet",
  "เลือกช่วง 7 หรือ 30 วันเพื่อดูคำใหม่/กำลังมา": "Pick a 7 or 30-day range to see new/rising terms",
  ครั้ง: "times",
  "{count} ครั้ง · ก่อนหน้า {previous}": "{count} times · previous {previous}",
  "อันดับคำที่ถูกกล่าวถึง": "Most-mentioned terms",
  "คำทั้งหมด {count} คำ": "All {count} terms",
  ไม่พบคำที่ตรงกับ: "No terms match",
  ไม่พบคีย์เวิร์ดที่ตรงกับ: "No keywords match",
  // ideas page
  คลิปสั้น: "Short video",
  "โพสต์ SEO": "SEO post",
  "FAQ 3 ข้อ": "3-question FAQ",
  "{count} รายการ · เลือกใช้ {top} อันดับแรก": "{count} items · top {top} picked",
  "เปิดในรายการทั้งหมด →": "Open in All items →",
  "AI แนะนำ": "AI insight",
  // content plan page
  "F1 · ธุรกิจของคุณ": "F1 · Your business",
  "F2 · เสาหลักคอนเทนต์": "F2 · Content pillars",
  "F3 · ปฏิทินรายสัปดาห์": "F3 · Weekly calendar",
  รอดำเนินการ: "Pending",
  ธุรกิจของคุณ: "Your business",
  เสาหลักคอนเทนต์: "Content pillars",
  "สร้างกลยุทธ์": "Generate strategy",
  "สร้างกลยุทธ์ใหม่": "Regenerate strategy",
  "ใช้ข้อมูลจาก Business Profile": "Use Business Profile data",
  "ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้": "An editor or owner can generate the AI plan.",
  "กลยุทธ์ AI": "AI strategy",
  "ดูมุมเนื้อหาทั้งหมด": "View all content angles",
  "AI ช่วยร่าง — ตรวจทานก่อนนำไปใช้ ไม่มีการเผยแพร่อัตโนมัติ":
    "AI draft — review before use; nothing is published automatically.",
  "สร้างเสาหลัก (3-5 เสา)": "Generate pillars (3–5)",
  "สร้างเสาหลักใหม่": "Regenerate pillars",
  "กรอกบรีฟ F1 แล้วสร้างกลยุทธ์ก่อน": "Fill in the F1 brief and generate a strategy first.",
  "เสาที่ {n}": "Pillar {n}",
  ชื่อเสาหลัก: "Pillar name",
  ตัวอย่างคอนเทนต์: "Sample content",
  "คำบรรยายภาพ (ข้อความเท่านั้น)": "Image description (text only)",
  "อนุมัติแล้ว — ไปต่อ F3 ได้เลย": "Approved — you can continue to F3.",
  บันทึกแบบร่าง: "Save draft",
  บันทึกและอนุมัติ: "Save and approve",
  "อนุมัติเสาหลัก (F2) ก่อนสร้างปฏิทิน": "Approve pillars (F2) before generating the calendar.",
  "สร้างปฏิทิน 7 วัน": "Generate a 7-day calendar",
  "สร้างปฏิทินใหม่": "Regenerate calendar",
  ปฏิทินรายสัปดาห์: "Weekly calendar",
  "ดาวน์โหลด CSV": "Download CSV",
  "โหมดตัวอย่าง — แผนนี้เป็นข้อมูลตัวอย่าง ไม่มีการเรียก AI จริง":
    "Preview mode — this plan is sample data; no AI call is made.",
  "อยากให้ทีมช่วยต่อยอดแผนนี้ — ติดต่อทีมงานของคุณ":
    "Want the team to build on this plan? Contact your team.",
  "เช่น ร้านกาแฟสเปเชียลตี้ใจกลางเมือง": "e.g. a specialty coffee shop downtown",
  "เช่น คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า":
    "e.g. office workers aged 25–35 who drink coffee every morning",
  "เช่น เพิ่มลูกค้าประจำและยอดขายช่วงเช้า": "e.g. grow regulars and morning sales",
  "สินค้า/บริการ": "Products/services",
  กลุ่มเป้าหมาย: "Target audience",
  เป้าหมาย: "Goal",
  "ยังไม่มีไอเดียในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา":
    "No ideas in this scope — collect data or change the range",
  // ads page
  ไม่มีข้อมูลเวลา: "No timestamp",
  "{hours} ชม.ก่อน": "{hours} h ago",
  "{days} วันก่อน": "{days} d ago",
  โฆษณาที่เก็บไว้: "Saved ads",
  ข้อมูลโฆษณาอาจเก่า: "Ads data may be stale",
  "โฆษณาเก็บแบบ manual": "Ads are collected manually",
  บันทึกล่าสุด: "Last saved",
  "ปิดการเก็บอัตโนมัติแล้ว ให้กด Search Now บน prod (FB Ads / TikTok Ads) เพื่ออัปเดต ส่วนโหมด live เป็นอ่านอย่างเดียว":
    "Automatic collection is off — press Search Now on prod (FB Ads / TikTok Ads) to update; the live mode is read-only.",
  ดูข้อมูลโฆษณาเก่า: "View stale ads",
  ยังไม่มีโฆษณาที่เก็บไว้: "No saved ads yet",
  "กด Search Now บน prod เลือก FB Ads / TikTok Ads เพื่อเก็บแคมเปญแรกของคุณ":
    "Press Search Now on prod and pick FB Ads / TikTok Ads to save your first campaigns",
  // sources page
  นาที: "min",
  "ยังไม่เปิดใช้งาน — เมื่อเปิด ผู้ใช้แต่ละคนต้องเชื่อมต่อด้วย account หรือ API key ของตัวเอง ระบบไม่ได้ใช้ account เจ้าของระบบค้นหาให้":
    "Not available yet — when enabled, each user connects it with their own account or API key; the system does not search using the system owner's account.",
  "ต้องใช้ account": "Needs account",
  "ต้องใช้ API key ของคุณ": "Needs your API key",
  "ชม.": "h",
  ปกติ: "Normal",
  ว่าง: "Empty",
  จำกัดการเรียก: "Rate limited",
  ถูกบล็อก: "Blocked",
  ข้อมูลผิดรูปแบบ: "Malformed data",
  ยังไม่เก็บข้อมูล: "Not collected yet",
  พร้อมใช้งาน: "Ready",
  ไม่มีรายการใหม่: "No new items",
  ไม่พร้อมชั่วคราว: "Temporarily unavailable",
  ต้องตรวจสอบ: "Needs review",
  เก็บข้อมูลล่าสุดแล้ว: "Latest collection finished",
  รอบล่าสุดไม่มีรายการใหม่: "Latest run had no new items",
  แหล่งข่าวไม่พร้อมใช้งานชั่วคราว: "Source temporarily unavailable",
  ต้องตรวจสอบแหล่งข่าวนี้: "This source needs review",
  ยังไม่มีข้อมูลจากแหล่งนี้: "No data from this source yet",
  รอบล่าสุดเก็บข้อมูลสำเร็จ: "Latest run collected successfully",
  แหล่งข่าวจำกัดการเรียกชั่วคราว: "Source is temporarily rate limited",
  แหล่งข่าวบล็อกการเข้าถึง: "Source is blocking access",
  ข้อมูลจากแหล่งข่าวผิดรูปแบบ: "Source returned malformed data",
  เก็บข้อมูลไม่สำเร็จ: "Collection failed",
  รูปแบบไม่ถูกต้อง: "Malformed",
  ลิงก์ไม่ถูกต้อง: "Bad link",
  ภาษาไม่รองรับ: "Unsupported language",
  สแปม: "Spam",
  เก่าเกินช่วงเวลา: "Outside the date window",
  ตัวเลขไม่ถูกต้อง: "Invalid metric",
  เหตุผลอื่น: "Other reason",
  ไม่มีรอบใหม่: "No new run",
  มีรายการจากรอบก่อน: "Items from an earlier run only",
  "มี {count} รายการจากรอบก่อน": "{count} items from an earlier run",
  ยังไม่มีรอบเก็บข้อมูลใหม่: "No collection run yet",
  ข้อมูลเก่า: "stale data",
  "ข้อมูลที่ใช้ใน workspace นี้": "Workspace data used",
  // get started checklist
  เก็บข้อมูลชุดแรก: "Collect your first items",
  "กรอก Business profile": "Fill in your business profile",
  "สร้างสรุป AI": "Generate an AI summary",
  "สร้างคอนเทนต์ 1 ชิ้น": "Draft one piece of content",
  "วางแผนคอนเทนต์ F1–F3": "Build a content plan (F1–F3)",
  "ทำครบทุกข้อแล้ว AI จะรู้จักธุรกิจคุณและให้ผลลัพธ์ที่ตรงจุดขึ้น":
    "Finish these steps so the AI knows your business and answers sharper.",
  ไปทำ: "Do it",
  ซ่อน: "Hide",
  ไปเก็บข้อมูล: "Collect data",
  ไปกรอกโปรไฟล์: "Fill profile",
  ไปสร้างสรุป: "Build summary",
  ไปสร้างคอนเทนต์: "Draft content",
  ไปวางแผน: "Plan content",
  // sources page connection state
  การเชื่อมต่อ: "Connection",
  เชื่อมต่อแล้ว: "Connected",
  ต้องตั้งค่า: "Needs setup",
  ยังไม่เชื่อมต่อ: "Not connected",
  ไม่ต้องตั้งค่า: "No setup needed",
  "ต้องใช้ session login": "Needs a login session",
  // sources page groups
  โซเชียลและวิดีโอ: "Social & video",
  ข่าวและเทรนด์: "News & trends",
  "ข้อมูลเปิดและ API": "Open data & APIs",
  ใช้งานได้: "live",
  "{live}/{total} ใช้งานได้": "{live}/{total} live",
  หมายเหตุ: "Notes",
  วางแผนไว้: "Planned",
  เก็บด้วยมือ: "Manual",
  ปิดใช้งาน: "Retired",
  "แหล่งที่ยังไม่เปิดใช้งาน: เมื่อเปิด ผู้ใช้แต่ละคนต้องเชื่อมต่อด้วย account หรือ API key ของตัวเอง — ระบบไม่ใช้ account เจ้าของระบบค้นหาให้":
    "Not enabled yet: each person connects their own account or API key — the owner's account is never used to search on their behalf.",
  ตรวจล่าสุด: "Checked",
  ที่แล้ว: "ago",
  รอบล่าสุด: "Last run",
  รับ: "accepted",
  ปัด: "rejected",
  "ตัวเลขรวมจากการเก็บล่าสุด แยกตาม keyword และนับซ้ำได้ถ้าอยู่หลาย scope":
    "Totals from the latest run, split by keyword; an item in several scopes counts in each",
  แหล่งข่าวที่วางแผนไว้: "Planned sources",
  "รายการนี้คือรายชื่อที่เคยประเมินไว้ ไม่ได้แปลว่าเปิดใช้งานแล้ว — ใช้ดูว่าช่องทางไหนต่อ pipeline ได้":
    "Evaluated candidates only — not live yet; use it to see which channels could join the pipeline.",
  "ทดสอบแหล่งที่เปิดใช้": "Test enabled",
  "กำลังทดสอบแหล่งที่เปิดใช้…": "Testing enabled…",
  "กำลังทดสอบแหล่งข้อมูลที่เปิดใช้งาน": "Testing enabled sources",
  "ตรวจสอบการเชื่อมต่อปลายทางโดยไม่บันทึกรายการ": "Checking live endpoints without saving items",
  // reach signal bands (item rows)
  ร้อน: "Hot",
  // archive page
  รายการในคลัง: "Archived items",
  เก็บไว้ดูภายหลัง: "Saved for later",
  "ค้นหา “{q}”": "Search “{q}”",
  "กรองหัวข้อ/แหล่งข่าว…": "Filter title/source…",
  คลังเก็บตามแหล่งข่าว: "Archive by source",
  "ทั้งหมด {count}": "All {count}",
  คืนค่า: "Restore",
  "คลังยังว่าง — ไปที่รายการทั้งหมดแล้วเลือกเก็บเข้าคลังจากแถวนั้น":
    "Archive is empty — open All items and archive rows there",
  // item rows table
  ระดับ: "Signal",
  ลิงก์: "Link",
  "เปิด →": "Open →",
  // context bar
  "ลูกค้า / โปรไฟล์": "Client / profile",
  ทุกโปรไฟล์: "All profiles",
  ช่วงเวลา: "Range",
  ใช้ตัวกรอง: "Apply filters",
  กำลังดู: "Viewing",
  // fetch strip
  ค้นหาล่าสุด: "Recent searches",
  โหมด: "Mode",
  สาธารณะ: "Public",
  ช่วงข้อมูล: "Fresh",
  ค้นหาตอนนี้: "Search Now",
  "Search Now ใช้ 5 ช่องทาง fetch; GDELT/GNews collectors รันจาก Settings → Collect":
    "Search Now fetches 5 channels; GDELT/GNews collectors run from Settings → Collect",
  // job feedback
  กำลังเก็บ: "Collecting",
  เก็บข้อมูลเสร็จแล้ว: "Collection finished",
  ค้นหาเสร็จแล้ว: "Search finished",
  รีเฟรชยอดวิวเสร็จแล้ว: "View refresh finished",
  ยกเลิกงานแล้ว: "Job cancelled",
  "งาน #{id} ผิดพลาด · {error}": "Job #{id} failed · {error}",
  ไม่ทราบสาเหตุ: "unknown reason",
  ดูผลลัพธ์: "View results",
  ปิด: "Close",
  งาน: "Job",
  งานล่าสุด: "Recent jobs",
  "{total} งานล่าสุด · รอคิว {queued} · กำลังทำงาน {running}":
    "{total} recent jobs · {queued} queued · {running} running",
  "เลือกแล้ว {count} ช่องทาง": "{count} selected",
  ประเภทงาน: "Job type",
  ยังไม่มีงาน: "No jobs yet.",
  คิวตัวอย่าง: "Sample queue",
  "สถานะจำลองสำหรับดูหน้าตาคิว การค้นหาจริงทำงานในโหมด Prod":
    "This queue is a preview. Searches run in the Prod app.",
  "รอ worker": "Waiting for worker",
  "บันทึก worker": "Worker log",
  "สถานะ worker": "Worker status",
  "ไม่สามารถตรวจสถานะ worker ได้": "Worker status unavailable",
  ออนไลน์: "Online",
  ออฟไลน์: "Offline",
  "งานล่าสุดที่ worker รับไป": "Last job claimed by a worker",
  "ยังไม่มีงานที่ worker รับไป": "No job has been claimed by a worker yet",
  "กำลังตรวจสถานะคิว…": "Checking queue…",
  ลองตรวจสถานะคิวอีกครั้ง: "Retry queue status",
  "มีสัญญาณจาก worker งานยังรอคิว": "Worker heartbeat detected. This job is still queued.",
  "ยังไม่มีสัญญาณล่าสุดจาก worker": "No recent worker heartbeat.",
  "ไม่มี worker": "Worker offline",
  เช็กครั้งล่าสุด: "Last seen",
  ทิ้งงาน: "Discard",
  "งานนี้รันไม่ได้เพราะไม่มี worker": "This job cannot run without a worker.",
  "งานนี้ต้องใช้ Python collector worker บนเครื่องเจ้าของ":
    "This job needs the Python collector worker on the owner's computer.",
  "งานนี้ต้องใช้ Node worker และ Python API บนเครื่องเจ้าของ":
    "This job needs the Node worker and Python API on the owner's computer.",
  "กำลังประมวลผลบนเครื่องเจ้าของ ระบบจะแจ้งเมื่อได้รับผล":
    "Processing on the owner's computer. You'll be notified when the result returns.",
  // new since last visit
  ใหม่ตั้งแต่ครั้งก่อน: "New since last visit",
  "{count} รายการใหม่ตั้งแต่ {date}": "{count} new since {date}",
  "ครั้งแรกในขอบเขตนี้ — แสดง {count} รายการล่าสุด":
    "First visit in this scope — showing the latest {count}",
  อัปเดตว่าอ่านแล้ว: "Mark as read",
  "{count} รายการใหม่ในช่วงที่แสดง": "{count} new items in this view",
  "ยังไม่มีรายการใหม่ในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา":
    "No new items in this scope — collect data or change the range",
  // workspace admin
  "เก็บ workspace เข้าคลังแล้ว": "Workspace archived",
  "กู้ workspace กลับมาแล้ว": "Workspace restored",
  "เปลี่ยนชื่อ workspace แล้ว": "Workspace renamed",
  "ลบ workspace แล้ว": "Workspace deleted",
  "ลบ workspace ถาวร": "Delete workspace permanently",
  "การลบ workspace นี้จะลบรายการ สมาชิก คำเชิญ และลิงก์แชร์ทั้งหมดอย่างถาวรและกู้คืนไม่ได้":
    "Deleting this workspace permanently removes all items, members, invites, and share links. It cannot be restored.",
  ลบตลอดไป: "Delete forever",
  "Workspace ที่เก็บถาวร": "Archived workspaces",
  "ชื่อ workspace": "Workspace name",
  "เปลี่ยนชื่อ workspace": "Rename workspace",
  บันทึกชื่อใหม่: "Save name",
  "เช่น ITOPPLUS": "e.g. ITOPPLUS",
  "ใช้ workspace ที่คุณเป็นเจ้าของครบ 3/3 แล้ว — เก็บถาวร workspace เก่าก่อน":
    "All 3/3 owned workspaces are in use — archive an old workspace first",
  "ใช้ workspace ที่คุณเป็นเจ้าของครบ 3/3 แล้ว — เก็บถาวร workspace เก่าก่อนจึงจะสร้างใหม่ได้":
    "All 3/3 owned workspaces are in use — archive an old one to create a new one",
  "คุณเป็นสมาชิก workspace ของคนอื่นครบ 2/2 แล้ว": "You are in 2/2 of other people's workspaces",
  "กรุณากรอกชื่อ workspace": "Enter a workspace name",
  "นี่คือ workspace สุดท้ายของคุณ — สร้างหรือเข้าร่วม workspace อื่นก่อนจึงจะเก็บถาวรได้":
    "This is your last workspace — create or join another before archiving",
  "ไม่พบ account ที่ login อยู่": "No signed-in account found",
  "ทำรายการ workspace ไม่สำเร็จ กรุณาลองใหม่": "Workspace action failed — try again",
  "{count} คน": "{count} members",
  คน: "members",
  "ลิงก์เชิญ workspace (ใช้ได้ครั้งเดียว)": "Workspace invite link (single-use)",
  สมาชิก: "Members",
  "เชิญสมาชิก (account ต้องมีอยู่แล้ว)": "Invite members (the account must already exist)",
  "อีเมล (เว้นว่าง = ลิงก์เปิด)": "Email (empty = open link)",
  อายุลิงก์: "Link expiry",
  สร้างลิงก์เชิญ: "Create invite link",
  คำเชิญที่ยังไม่ถูกใช้: "Unused invites",
  ลิงก์เปิด: "open link",
  "หมดอายุ {date}": "expires {date}",
  "ลิงก์แชร์ลูกค้า (แสดงครั้งเดียว)": "Client share link (shown once)",
  โหลดได้: "downloads on",
  โหลดไม่ได้: "downloads off",
  "เปิด {count} ครั้ง": "opened {count} times",
  ยังไม่มีลิงก์แชร์: "No share links yet",
  "คีย์เวิร์ด (เว้นว่าง = ทุกคีย์เวิร์ด)": "Keywords (empty = all keywords)",
  "การตลาดดิจิทัล, SEO": "digital marketing, SEO",
  "อนุญาตให้ลูกค้าโหลด CSV": "Allow client CSV downloads",
  สร้างลิงก์แชร์: "Create share link",
  "owner-only actions ถูกกันไว้": "owner-only actions are reserved",
  "ชื่อ role": "Role name",
  สิทธิ์: "Permissions",
  "+ สร้าง custom role": "+ Create custom role",
  "เช่น analyst": "e.g. analyst",
  "สร้าง role": "Create role",
  "ลิงก์สมัคร account (หนึ่งอีเมล หนึ่งครั้ง)": "Account invite link (one email, one use)",
  สร้างลิงก์สมัคร: "Create account invite",
  "Account invites ที่ยังไม่ถูกใช้": "Unused account invites",
  "สร้างใหม่ทีละคน: ผู้รับเปิดลิงก์ → กรอกอีเมล → กด magic link ยืนยัน → ตั้งรหัสผ่าน → ได้ workspace ว่างของตัวเอง":
    "One person at a time: they open the link → enter their email → click the magic link → set a password → get their own empty workspace",
  "ไปหน้า login": "Go to login",
  // settings page
  "คั่นด้วย ,": "separated by ,",
  "เช่น 30": "e.g. 30",
  "TikTok / FB Ads / TikTok Ads ต้อง login session บนเครื่อง owner":
    "TikTok / FB Ads / TikTok Ads need a login session on the owner's machine",
  "แล้วรัน worker": "then run the worker",
  "Production ดูสถานะ session ไม่ได้ (ไม่มี service key ฝั่ง browser)":
    "Production cannot see session status (no service key in the browser)",
  "ลบถาวรเฉพาะ youtube / gnews / tiktok ที่เก่ากว่า N วัน; ads ไม่ถูกลบ":
    "Prune deletes only youtube / gnews / tiktok items older than N days; ads are never deleted",
  "{count} วัน": "{count} days",
  "พิมพ์ / บันทึก PDF": "Print / save PDF",
  // charts
  "จำนวนรายการตามแหล่งข่าว: {count} รายการ": "Items by source: {count} items",
  // login helpers
  ซ่อนรหัสผ่าน: "Hide password",
  แสดงรหัสผ่าน: "Show password",
  สลับเป็นภาษาไทย: "Switch to Thai",
  คัดลอกแล้ว: "Copied",
  กำลังโหลด: "Loading",
  // pending submit states
  "กำลังดำเนินการ…": "Working…",
  "กำลังเข้าสู่ระบบ…": "Signing in…",
  "กำลังส่งลิงก์…": "Sending link…",
  "กำลังเชื่อมต่อ Google…": "Connecting to Google…",
  "กำลังบันทึก…": "Saving…",
  "กำลังสร้าง…": "Creating…",
  "กำลังลบ…": "Deleting…",
  "กำลังส่ง…": "Sending…",
  "กำลังตั้งค่า…": "Setting up…",
  "กำลังวิเคราะห์…": "Analyzing…",
  "กำลังรีเฟรช…": "Refreshing…",
  "กำลังย้าย…": "Moving…",
  "กำลังเข้าร่วม…": "Joining…",
  "กำลังเข้าคิวค้นหา…": "Queuing search…",
  // integration setup
  วิธีตั้งค่า: "How to set up",
  ซ่อนวิธีตั้งค่า: "Hide instructions",
  ตั้งค่าช่องทาง: "Configure source",
  ซ่อนการตั้งค่า: "Hide setup",
  "เปิดเว็บ provider": "Open provider website",
  "รอ collector": "Awaiting collector",
  "กำลังรอ worker": "Waiting for worker",
  // integration setup steps (Thai source copy used by SETUP_HELP)
  "เข้าสู่ระบบด้วยบัญชี TikTok แล้วอนุญาตการเข้าถึง": "Sign in with your TikTok account and grant access",
  "เข้าสู่ระบบด้วยบัญชี Facebook ที่เข้าถึง Ads Library ได้":
    "Sign in with a Facebook account that can access Ads Library",
  "กลับมาที่หน้านี้แล้วกด ทดสอบ session": "Return here and press Test session",
  "สร้าง token สำหรับเข้าถึง AppView จากหน้า account ของ Bluesky":
    "Create an AppView access token from your Bluesky account page",
  "สร้าง access token ในหน้า Preferences → Development ของ instance ที่คุณใช้":
    "Create an access token under Preferences → Development on your instance",
  "เตรียม token สำหรับเชื่อมต่อ Bluesky Jetstream":
    "Prepare a token for the Bluesky Jetstream connection",
  "เลือกหัวข้อที่สนใจแล้วเตรียมลิงก์ RSS/CSV": "Pick a topic and prepare an RSS/CSV link",
  "เตรียม key สำหรับเรียกข้อมูล Analytics ที่จำกัดอัตราการเรียก":
    "Prepare a key for the rate-limited Analytics API",
  "เลือกชุดข้อมูล Common Crawl ที่ต้องการใช้เสริม": "Choose the Common Crawl dataset to use for enrichment",
  "ลงทะเบียนเพื่อรับ API key ของชุดข้อมูลที่ต้องการ": "Register to get an API key for the dataset you need",
  "เตรียม RSSHub instance แบบ self-hosted และ route ที่ต้องการทดสอบ":
    "Prepare a self-hosted RSSHub instance and the route to test",
  "วาง token ในช่อง API key แล้วกด ทดสอบการเชื่อมต่อ":
    "Paste the token into the API key field and press Test connection",
  "วาง key ในช่อง API key แล้วกด ทดสอบการเชื่อมต่อ":
    "Paste the key into the API key field and press Test connection",
  "วาง key หรือ URL ของ instance แล้วกด ทดสอบการเชื่อมต่อ":
    "Paste the key or instance URL and press Test connection",
  "ใช้ Meta Ad Library แบบ manual ก่อน — การเข้าถึง API ต้องได้รับการอนุมัติ":
    "Use Meta Ad Library manually for now — API access requires approval",
  "ใช้ TikTok Creative Center เพื่อค้นคว้าก่อน — ยังไม่มี API ที่รับรอง":
    "Use TikTok Creative Center for research for now — no official API yet",
  // integration setup controls (Task 7)
  การตั้งค่า: "Setup",
  "คีย์ API": "API key",
  บันทึกแล้ว: "Saved",
  ทดสอบการเชื่อมต่อ: "Test connection",
  "เข้าสู่ระบบอีกครั้งเพื่อทดสอบ session": "Sign in again to test session",
  "การทดสอบ session จะเปิด browser ให้เข้าสู่ระบบอีกครั้ง":
    "Testing the session reopens the browser to sign in again.",
  "เปิด browser เพื่อเข้าสู่ระบบ": "Open browser to sign in",
  เปิดใช้งาน: "Enable",
  "ไปที่ช่องค้นหา": "Go to Search Now",
  เปิดใช้งานแล้ว: "Enabled",
  "ต้องเปิดใช้งาน workspace ก่อนตั้งค่าแหล่งนี้": "Enable workspaces before configuring this source.",
  "เกิดข้อผิดพลาด กรุณาลองใหม่": "Something went wrong. Try again.",
  เชื่อมต่อสำเร็จ: "Connection successful",
  "คีย์สั้นเกินไป — ต้องมีอย่างน้อย 16 ตัวอักษร": "Key too short — minimum 16 characters",
  "รูปแบบคีย์ใช้ได้ — รอ collector": "Key format accepted — awaiting collector",
  "ไม่มี endpoint สำหรับทดสอบแหล่งนี้": "No test endpoint configured for this source",
  ตรวจสอบการเชื่อมต่อไม่สำเร็จ: "Connection check failed",
  ไม่มีการทดสอบการเชื่อมต่อสำหรับแหล่งนี้: "No connection test for this source",
  "provider ปฏิเสธคีย์ ({status})": "Provider rejected the key ({status})",
  "บันทึก session ของ browser แล้ว": "Browser session saved",
  "ปิด browser โดยยังไม่ได้บันทึก session": "Browser closed without saving a session",
  // Setup request outcomes: worker machine codes + client terminal states.
  "หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่": "Browser login timed out — please try again.",
  "ไม่ได้รับสถานะจาก worker — กรุณาลองใหม่": "Worker status unavailable — please try again.",
  "ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่": "Status message unavailable — please try again.",
  // customer device manager (phase 5)
  เครื่อง: "devices",
  ยังไม่ได้จับคู่อุปกรณ์: "No device paired yet",
  "ติดตั้งแอป TrendRail Agent บนคอมพิวเตอร์ แล้วกรอกรหัสจับคู่ 8 หลักเพื่อเชื่อมอุปกรณ์":
    "Install the TrendRail Agent on the computer, then enter the 8-digit pairing code to connect it.",
  จับคู่อุปกรณ์ใหม่: "Pair a new device",
  เห็นล่าสุด: "Last seen",
  ไม่เคยเห็นออนไลน์: "Never seen online",
  ไม่ทราบเวลา: "Time unknown",
  เวอร์ชันแอป: "App version",
  ไม่ทราบเวอร์ชัน: "Unknown version",
  ความพร้อมของแหล่งข่าว: "Source readiness",
  ยังไม่มีข้อมูลความพร้อมของแหล่งข่าว: "No source readiness reported yet",
  เพิกถอน: "Revoke",
  เพิกถอนแล้ว: "Revoked",
  หยุดชั่วคราว: "Paused",
  หยุดรับงานชั่วคราว: "Pause",
  ทำงานต่อ: "Resume",
  "อุปกรณ์นี้ถูกเพิกถอนแล้ว — จับคู่ใหม่เพื่อใช้งาน": "This device was revoked — pair it again to use it.",
  ต้องยืนยันจากแหล่งข่าว: "Provider verification needed",
  ไม่รองรับบนอุปกรณ์นี้: "Not supported on this device",
  ยังไม่ทราบสถานะ: "Status unknown",
  เซสชันหมดอายุ: "Session expired",
  ต้องเข้าสู่ระบบที่หน้าเว็บของแหล่งข่าว: "Sign in on the source website",
  แหล่งข่าวแสดงหน้าตรวจสอบ: "The source shows a verification page",
  หน้าเว็บของแหล่งข่าวเปลี่ยนไป: "The source page changed",
  ยังไม่ได้ตรวจสอบ: "Not checked yet",
  "ตรวจสอบล่าสุด {time}": "Checked {time}",
  คอมพิวเตอร์ต้องเปิดอยู่และเชื่อมต่ออินเทอร์เน็ตจนกว่าค้นหาจะเสร็จ:
    "The computer must stay awake and online until the search finishes.",
  สถานะตัวอย่าง: "Preview states",
  // search strip device mode (phase 5)
  ตำแหน่งที่รัน: "Execution target",
  รันบนเซิร์ฟเวอร์: "Run on the server",
  รันบนอุปกรณ์ของฉัน: "Run on my computer",
  ยังไม่มีอุปกรณ์ที่จับคู่: "No paired devices yet",
  "ยังไม่มีอุปกรณ์ที่จับคู่ — จับคู่ก่อนหรือเลือกเซิร์ฟเวอร์":
    "No paired device yet — pair one first or run on the server.",
  เลือกอุปกรณ์ก่อนค้นหา: "Select a device before searching.",
  "อุปกรณ์ที่เลือกถูกเพิกถอนแล้ว — เลือกเครื่องอื่น": "The selected device was revoked — choose another one.",
  "อุปกรณ์ที่เลือกหยุดชั่วคราว — กดทำงานต่อใน Settings ก่อนค้นหา":
    "The selected device is paused — resume it in Settings before searching.",
  "อุปกรณ์ที่เลือกออฟไลน์อยู่ — งานจะรอในคิวจนกว่าจะเปิดเครื่อง":
    "The selected device is offline — the job waits in the queue until it wakes up.",
  "อุปกรณ์ที่เลือกออนไลน์อยู่ พร้อมรับงาน": "The selected device is online and ready.",
  งานจะรันบนอุปกรณ์ที่เลือก: "The job runs on the selected computer.",
  // action state, confirmations, and process dialogs
  ยืนยัน: "Confirm",
  ดำเนินการไม่สำเร็จ: "Action failed",
  "ดำเนินการไม่สำเร็จ กรุณาลองใหม่": "Could not complete this action. Please try again.",
  ลองอีกครั้ง: "Try again",
  "กรุณารอสักครู่ อย่าปิดหน้าต่างนี้": "Please wait — do not close this tab.",
  "กำลังออกจากระบบ…": "Signing out…",
  "กำลังสลับ…": "Switching…",
  "กำลังนำเข้า…": "Importing…",
  ลบรายการ: "Delete item",
  "รายการจะถูกย้ายไปถังขยะ และกู้คืนได้ภายใน 7 วัน":
    "The item moves to Trash, where you can restore it for 7 days.",
  ลบถาวร: "Delete forever",
  "รายการนี้จะถูกลบออกจากฐานข้อมูลอย่างถาวรและกู้คืนไม่ได้":
    "This permanently removes the item from the database. It cannot be undone.",
  ลบโปรไฟล์: "Delete profile",
  "การลบโปรไฟล์นี้จะลบคีย์เวิร์ดที่บันทึกไว้ทั้งหมดอย่างถาวรและกู้คืนไม่ได้":
    "This permanently removes the saved profile and its keywords. It cannot be undone.",
  ลบรายการเก่า: "Prune old items",
  "ลบรายการ youtube / gnews / tiktok ที่เก่ากว่าจำนวนวันที่ระบุอย่างถาวร โฆษณาจะไม่ถูกลบ และกู้คืนไม่ได้":
    "Permanently deletes every youtube / gnews / tiktok item older than the number of days below. Ads are never deleted. This cannot be undone.",
  "เก็บถาวร workspace": "Archive workspace",
  "workspace นี้จะถูกซ่อนจากการใช้งานและคืนโควตาเจ้าของ คุณสามารถกู้คืนภายหลังได้":
    "This hides the workspace and frees an owner slot. You can restore it later.",
  "ออกจาก workspace": "Leave workspace",
  "คุณจะหมดสิทธิ์เข้าถึง workspace นี้ และต้องได้รับคำเชิญใหม่หากต้องการเข้าร่วมอีกครั้ง":
    "You will lose access and need to be re-invited to rejoin.",
  ออก: "Leave",
  ลบสมาชิก: "Remove member",
  "สิทธิ์การเข้าถึงของสมาชิกนี้จะถูกยกเลิกทันที และต้องได้รับคำเชิญใหม่เพื่อเข้าร่วมอีกครั้ง":
    "This revokes the member's access immediately. They will need a new invite to rejoin.",
  นำออก: "Remove",
  "ลิงก์คำเชิญนี้จะหยุดทำงานทันทีและไม่สามารถนำกลับมาใช้ได้อีก":
    "This invite link stops working and cannot be used again.",
  ยกเลิกลิงก์แชร์: "Revoke share link",
  "ลิงก์สำหรับลูกค้าจะหยุดทำงานทันทีและกู้คืนไม่ได้ หากต้องการแชร์ต้องสร้างลิงก์ใหม่":
    "The client link stops working immediately and cannot be restored. You would need to create a new link.",
  "ลบ role": "Delete role",
  "การลบ role นี้อาจทำให้สมาชิกที่ใช้อยู่ไม่มีสิทธิ์และไม่สามารถกู้คืนได้":
    "Deleting this role can orphan the permissions of members assigned to it. This cannot be undone.",
  "ลิงก์สมัครบัญชีนี้จะหยุดทำงานทันทีและใช้ซ้ำไม่ได้ หากต้องการเชิญใหม่ต้องสร้างลิงก์ใหม่":
    "This account invite link stops working and cannot be used again. Create a new one to re-invite.",
  เพิกถอนอุปกรณ์: "Revoke device",
  "อุปกรณ์นี้จะหยุดรับงานทันทีและต้องจับคู่ใหม่หากต้องการใช้งานอีกครั้ง":
    "This device stops taking jobs immediately and must be paired again to resume.",
  เพิกถอนอุปกรณ์แล้ว: "Device revoked",
  อัปเดตสถานะอุปกรณ์แล้ว: "Device status updated",
  "กำลังสร้างสรุป AI…": "Generating AI summary…",
  "กำลังรวบรวมรายการและสรุปประเด็นหลักด้วย AI":
    "Summarizing collected items and key takeaways with AI.",
  "กำลังวิเคราะห์จุดแข็ง จุดอ่อน โอกาส และอุปสรรคจากข้อมูลที่เก็บไว้":
    "Analyzing strengths, weaknesses, opportunities, and threats from collected items.",
  "กำลังสร้างคอนเทนต์…": "Generating content draft…",
  "กำลังร่างคอนเทนต์ตามสไตล์และรูปแบบที่เลือก": "Drafting content in the selected style and format.",
  "กำลังสร้างแผน AI…": "Generating AI plan…",
  "กำลังร่างแผนคอนเทนต์จากบรีฟที่ระบุ": "Drafting the content plan from your brief.",
  "กำลังเพิ่มงานเก็บข้อมูลเข้าคิว…": "Queuing collection jobs…",
  "กำลังสร้างงานเก็บข้อมูลสำหรับคีย์เวิร์ดในโปรไฟล์นี้":
    "Creating collection jobs for this profile's keywords.",
  "กำลังนำเข้าข้อมูล…": "Importing items…",
  "กำลังตรวจสอบและบันทึกรายการจากไฟล์ JSON": "Validating and saving items from your JSON file.",
  ซ่อนไว้เบื้องหลัง: "Hide in background",
  "กำลังเข้าสู่ระบบผ่าน browser…": "Signing in via browser…",
  "กำลังเปิด browser — เข้าสู่ระบบให้เสร็จแล้วปิดหน้าต่าง":
    "Browser opened — finish signing in, then close the window.",
  "กำลังทดสอบ…": "Testing…",
  "กำลังนำเข้าการวิเคราะห์…": "Importing analysis…",
  "กำลังตรวจสอบและสร้างสำเนาการวิเคราะห์ในพื้นที่ทำงาน":
    "Validating and creating an analysis copy in this workspace.",
  "กำลังส่งออก…": "Exporting…",
  "กำลังเพิ่มงานรีเฟรชยอดวิวเข้าคิว…": "Queuing view refresh…",
  "กำลังสร้างงานอัปเดตยอดวิวสำหรับรายการที่เลือก":
    "Creating a view-refresh job for the selected items.",
  "กำลังจับคู่อุปกรณ์…": "Pairing device…",
  "กำลังยืนยันสิทธิ์และเชื่อมคอมพิวเตอร์กับพื้นที่ทำงานนี้":
    "Verifying permission and linking this computer to your workspace.",
  "กำลังตรวจสอบ…": "Checking…",
  "กำลังตั้งค่าบัญชีและพื้นที่ทำงาน…": "Setting up account and workspace…",
  "กำลังสร้าง workspace และเข้าสู่ระบบ": "Creating your workspace and signing you in.",
  // server flash toast messages
  "AI ไม่พร้อม — แสดงสรุปจากข้อมูลดิบแทน (ไม่คิดโควตา)":
    "AI unavailable — showing summary from collected items instead (no quota used)",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างคอนเทนต์ AI ได้":
    "Permission denied — Editor role or higher is required to generate AI content.",
  "ข้อมูลไม่ครบ — เลือกสไตล์และรูปแบบแล้วลองใหม่":
    "Incomplete input — choose a style and format, then try again.",
  "AI ไม่พร้อม — แสดงดราฟต์จากข้อมูลดิบแทน (ไม่คิดโควตา)":
    "AI unavailable — showing draft from collected data instead (no quota used)",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะสร้างแผน AI ได้":
    "Permission denied — Editor role or higher is required to generate an AI plan.",
  "ขั้นตอนไม่ถูกต้อง — เลือกขั้นตอนแล้วลองใหม่": "Invalid step — select a plan step and try again.",
  "กรอกสินค้า กลุ่มเป้าหมาย และเป้าหมายก่อนสร้างแผน":
    "Fill in product, audience, and goal before generating a plan.",
  "กรุณาอนุมัติเสาหลัก (F2) ก่อนสร้างปฏิทิน":
    "Approve the content pillars (F2) before generating the calendar.",
  "โหลดแผนตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)": "Sample plan loaded (preview mode, no quota used)",
  "AI ไม่พร้อม — แสดงแผนจากบรีฟแทน (ไม่คิดโควตา)":
    "AI unavailable — showing plan from your brief instead (no quota used)",
  "ขั้นตอนนี้แก้ไขไม่ได้ — แก้ไขได้เฉพาะเสาหลัก (F2)":
    "This step cannot be edited — only pillars (F2) are editable.",
  "ต้องมีเสาหลักอย่างน้อย 3 เสา — กรอกชื่อให้ครบก่อนบันทึก":
    "At least 3 pillars are required — fill in their names before saving.",
  "อนุมัติเสาหลักแล้ว — ไปต่อ F3 ได้เลย": "Pillars approved — ready for F3.",
  บันทึกเสาหลักแล้ว: "Pillars saved",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะวิเคราะห์ SWOT ได้":
    "Permission denied — Editor role or higher is required to run SWOT analysis.",
  "ขอบเขตไม่ถูกต้อง — รีเฟรชหน้าแล้วลองใหม่": "Invalid scope — refresh the page and try again.",
  "โหลด SWOT ตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)": "Sample SWOT loaded (preview mode, no quota used)",
  "AI ไม่พร้อม — แสดง SWOT จากข้อมูลดิบแทน (ไม่คิดโควตา)":
    "AI unavailable — showing SWOT from collected data instead (no quota used)",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะบันทึกข้อมูลธุรกิจได้":
    "Permission denied — Editor role or higher is required to save the business profile.",
  บันทึกข้อมูลธุรกิจแล้ว: "Business profile saved",
  "สิทธิ์ไม่พอ — เฉพาะเจ้าของ workspace เท่านั้นที่กำหนดโควตาได้":
    "Permission denied — only the workspace owner can set the storage quota.",
  "ยกเลิกเพดานโควตาแล้ว (ไม่จำกัด)": "Storage quota cap removed (unlimited)",
  บันทึกเพดานโควตาแล้ว: "Storage quota cap saved",
  "โทนเสียงไม่ถูกต้อง — เลือกจาก 4 แบบที่กำหนด": "Invalid tone — choose one of the 4 supported options.",
  "โควตาต้องเป็นตัวเลขไม่ต่ำกว่า 1 MB (เว้นว่าง = ไม่จำกัด)":
    "Quota must be a number of at least 1 MB (leave blank for unlimited).",
  // public notice pages and invite flow
  "เข้าสู่ระบบ": "Sign in",
  "ลิงก์เชิญใช้งานไม่ได้": "This invite can't be used",
  "เข้าร่วม TrendRail": "Join TrendRail",
  "ลิงก์เชิญนี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว":
    "This invite is invalid, expired, or already used.",
  "ไปที่หน้าเข้าสู่ระบบ": "Go to sign in",
  "ส่งลิงก์ยืนยันไปที่ {email} แล้ว กรุณาเปิดอีเมลและกดลิงก์ เพื่อยืนยันตัวตน":
    "We sent a verification link to {email} — open the email and click the link to verify.",
  "ลิงก์เชิญนี้ใช้ได้กับอีเมลนี้เท่านั้น — หลังยืนยันแล้วคุณจะได้ workspace ว่างของตัวเอง":
    "This invite works only for that email. After verifying you'll get your own empty workspace.",
  "กลับหน้าเข้าสู่ระบบ": "Back to sign in",
  "TrendRail เปิดรับเฉพาะผู้ที่ได้รับ invite จากเจ้าของเท่านั้น กรอกอีเมลเพื่อรับลิงก์ยืนยันตัวตน (magic link)":
    "TrendRail is invite-only. Enter your email to receive a verification (magic) link.",
  "อีเมลของคุณ": "Your email",
  "ส่งลิงก์ยืนยันไปที่อีเมล": "Send verification link",
  "ลิงก์เชิญหนึ่งลิงก์ใช้ได้กับหนึ่งอีเมลเท่านั้น และใช้ได้ครั้งเดียว":
    "Each invite works for one email and can be used once.",
  "มี account แล้ว?": "Already have an account?",
  "ลิงก์เชิญไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว":
    "The invite link is invalid, expired, or already used.",
  "กรุณากรอกอีเมลให้ถูกต้อง": "Enter a valid email address.",
  "ลิงก์นี้ถูกใช้กับอีเมลอื่นแล้ว — ต้องขอ invite ใหม่จากเจ้าของ":
    "This link was already used with a different email — ask the owner for a new invite.",
  "ส่งลิงก์ยืนยันไม่สำเร็จ กรุณาลองใหม่": "Could not send the verification link. Try again.",
  "ลิงก์ยืนยันหมดอายุหรือเปิดไม่ถูกวิธี — กรุณากดลิงก์ในอีเมลใหม่":
    "The verification link expired or was opened incorrectly — click the link in the email again.",
  "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร": "The password must be at least 8 characters.",
  "รหัสผ่านทั้งสองช่องไม่ตรงกัน": "The two passwords do not match.",
  "ลิงก์เชิญนี้ถูกใช้ไปแล้ว": "This invite was already used.",
  "อีเมลนี้มี workspace ของตัวเองแล้ว — ไม่สามารถใช้ account invite ซ้ำได้":
    "This email already owns a workspace — an account invite can't be used again.",
  "เกิดข้อผิดพลาด": "Something went wrong.",
  "หน้า public summary แบบเดิมปิดให้บริการแล้ว": "The old public summary page is retired",
  "ลิงก์สรุปสำหรับลูกค้าตอนนี้เป็นลิงก์เฉพาะรายจาก workspace ใน TrendRail prod — สร้างได้ที่":
    "Client summaries are now per-workspace links from TrendRail prod — create one in",
  "โดยเลือกคีย์เวิร์ด กำหนดอายุ 3–30 วัน เปิด/ปิดการดาวน์โหลด CSV และยกเลิกได้ทุกเมื่อ":
    "pick keywords, set a 3–30 day lifetime, toggle CSV downloads, and revoke it at any time.",
  "ถ้าคุณเป็นลูกค้า กรุณาขอลิงก์ใหม่จากเจ้าของ workspace — ลิงก์เดิมใช้เปิดไม่ได้แล้ว":
    "If you're a client, ask the workspace owner for a new link — the old one no longer works.",
  "เปิด TrendRail": "Open TrendRail",
  "ลิงก์นี้ใช้งานไม่ได้": "This link can't be used",
  "ลิงก์นี้หมดอายุแล้ว กรุณาขอลิงก์ใหม่จากเจ้าของ workspace":
    "This link has expired — ask the workspace owner for a new one.",
  "ลิงก์นี้ถูกยกเลิกหรือไม่ถูกต้อง": "This link was revoked or is invalid.",
  "กลับหน้าแรก": "Back to home",
  // client share summary
  "สรุปสำหรับลูกค้า": "Client summary",
  "สรุปสำหรับ": "Summary for",
  "ลิงก์หมดอายุ": "Link expires",
  "ดาวน์โหลด CSV ได้": "CSV download enabled",
  "รายการที่เก็บไว้": "Items collected",
  "ไฮไลต์ที่ควรรู้": "Highlights to know",
  "คำที่พูดถึง": "Terms being mentioned",
  "ไอเดียที่ต่อยอดได้": "Ideas to build on",
  "ยังไม่มีรายการในช่วงนี้": "No items in this range yet.",
  "ยังไม่มีคำที่พบบ่อย": "No frequent terms yet.",
  "ยังไม่มีไอเดียในช่วงนี้": "No ideas in this range yet.",
  "ข้อมูลจากการเก็บแบบ manual · read-only share link":
    "Collected manually · read-only share link",
  "สมอง AI": "AI Brain",
  "สิทธิ์ไม่พอ — ต้องเป็น Editor ขึ้นไปจึงจะจัดการคู่แข่งได้":
    "Permission denied — Editor role or higher is required to manage competitors.",
  บันทึกข้อมูลคู่แข่งแล้ว: "Competitor saved",
  ยืนยันคู่แข่งแล้ว: "Competitor confirmed",
  เปลี่ยนเป็นรอตรวจสอบแล้ว: "Competitor marked unconfirmed",
  ลบคู่แข่งแล้ว: "Competitor deleted",
  ข้อมูลคู่แข่งไม่ถูกต้อง: "Invalid competitor data",
  กรุณากรอกชื่อคู่แข่ง: "Enter a competitor name",
  "ชื่อคู่แข่งยาวเกินไป (ไม่เกิน 120 ตัวอักษร)": "Competitor name is too long (max 120 characters)",
  "ลิงก์คู่แข่งต้องขึ้นต้นด้วย http:// หรือ https://":
    "Competitor URLs must start with http:// or https://",
  "จำนวนลิงก์คู่แข่งต้องไม่เกิน 10 ลิงก์": "No more than 10 competitor URLs allowed",
  "หมวดหมู่ยาวเกินไป (ไม่เกิน 80 ตัวอักษร)": "Category is too long (max 80 characters)",
  "หมายเหตุยาวเกินไป (ไม่เกิน 500 ตัวอักษร)": "Notes are too long (max 500 characters)",
};

/** Thai translations for English flashToast keys and action labels emitted by server actions. */
export const TOAST_TH: Record<string, string> = {
  "Item created": "สร้างรายการแล้ว",
  "Item archived": "เก็บเข้าคลังแล้ว",
  "Item restored": "กู้คืนรายการแล้ว",
  "Item moved to trash": "ย้ายรายการไปถังขยะแล้ว",
  "Item deleted permanently": "ลบรายการถาวรแล้ว",
  "Item updated": "อัปเดตรายการแล้ว",
  "Selected items archived": "เก็บรายการที่เลือกเข้าคลังแล้ว",
  "Selected items moved to trash": "ย้ายรายการที่เลือกไปถังขยะแล้ว",
  "Selected items moved": "ย้ายรายการที่เลือกแล้ว",
  "Refresh queued": "เพิ่มงานรีเฟรชเข้าคิวแล้ว",
  "Password updated": "อัปเดตรหัสผ่านแล้ว",
  "Profile saved": "บันทึกโปรไฟล์แล้ว",
  "Profile deleted": "ลบโปรไฟล์แล้ว",
  "Collect queued": "เพิ่มงานเก็บข้อมูลเข้าคิวแล้ว",
  "Cancellation requested": "ส่งคำขอยกเลิกงานแล้ว",
  "Job discarded": "ลบงานออกจากคิวแล้ว",
  "Old items pruned": "ลบรายการเก่าแล้ว",
  "Items imported": "นำเข้าข้อมูลแล้ว",
  "Role created": "สร้าง role แล้ว",
  "Role deleted": "ลบ role แล้ว",
  "Workspace invite created": "สร้างลิงก์คำเชิญ workspace แล้ว",
  "Invite revoked": "ยกเลิกลิงก์คำเชิญแล้ว",
  "Member removed": "ลบสมาชิกแล้ว",
  "Member role updated": "อัปเดตสิทธิ์สมาชิกแล้ว",
  "Share link created": "สร้างลิงก์แชร์แล้ว",
  "Share link revoked": "ยกเลิกลิงก์แชร์แล้ว",
  "Account invite created": "สร้างลิงก์คำเชิญบัญชีแล้ว",
  "Account invite revoked": "ยกเลิกลิงก์คำเชิญบัญชีแล้ว",
  "Workspace created": "สร้าง workspace แล้ว",
  "Workspace renamed": "เปลี่ยนชื่อ workspace แล้ว",
  "You left the workspace": "ออกจาก workspace แล้ว",
  "Workspace archived": "เก็บ workspace เข้าคลังแล้ว",
  "Workspace deleted": "ลบ workspace แล้ว",
  "Workspace restored": "กู้คืน workspace แล้ว",
  "Workspace joined": "เข้าร่วม workspace แล้ว",
  Undo: "เลิกทำ",
};

const PLAN_STEP_EN: Record<string, string> = {
  กลยุทธ์: "Strategy",
  เสาหลัก: "Pillars",
  ปฏิทิน: "Calendar",
};

const PROFILE_FIELD_EN: Record<string, string> = {
  ชื่อธุรกิจ: "Business name",
  "สินค้า/บริการ": "Products/services",
  กลุ่มเป้าหมาย: "Audience",
  เป้าหมาย: "Goals",
  คู่แข่ง: "Competitors",
};

export function tr(lang: Lang, thai: string): string {
  if (lang !== "en") return thai;
  return EN[thai] ?? thai;
}

/** Bidirectionally translate server flashToast messages and action labels for EN and TH. */
export function trToast(lang: Lang, message: string): string {
  if (lang === "th") return TOAST_TH[message] ?? message;
  if (Object.hasOwn(EN, message)) return EN[message];

  let m = message.match(/^โควตา AI หมดแล้ว \((\d+) ครั้ง\/วัน\) — ลองใหม่พรุ่งนี้$/);
  if (m) return `Daily AI quota reached (${m[1]}/day) — try again tomorrow.`;

  m = message.match(
    /^โควตา AI รายเดือนหมดแล้ว \((\d+) ครั้ง\/เดือน\) — ลองใหม่เดือนหน้าหรือใช้ API ของคุณเองใน Settings → Brain$/,
  );
  if (m) {
    return `Monthly AI trial quota reached (${m[1]}/month) — try again next month or use your own API key in Settings → Brain.`;
  }

  m = message.match(/^(สร้าง|อัปเดต)สรุป AI แล้ว \(เหลือโควตา (\d+)\/(\d+)\)$/);
  if (m) {
    const verb = m[1] === "อัปเดต" ? "updated" : "generated";
    return `AI summary ${verb} (${m[2]}/${m[3]} quota remaining)`;
  }

  m = message.match(/^สร้างคอนเทนต์แล้ว \(เหลือโควตา (\d+)\/(\d+)\)$/);
  if (m) return `Content draft generated (${m[1]}/${m[2]} quota remaining)`;

  m = message.match(/^สร้าง(กลยุทธ์|เสาหลัก|ปฏิทิน)แล้ว \(เหลือโควตา (\d+)\/(\d+)\)$/);
  if (m) return `${PLAN_STEP_EN[m[1]] ?? m[1]} generated (${m[2]}/${m[3]} quota remaining)`;

  m = message.match(/^วิเคราะห์ SWOT แล้ว \(เหลือโควตา (\d+)\/(\d+)\)$/);
  if (m) return `SWOT analysis generated (${m[1]}/${m[2]} quota remaining)`;

  m = message.match(/^(ชื่อธุรกิจ|สินค้า\/บริการ|กลุ่มเป้าหมาย|เป้าหมาย|คู่แข่ง)ยาวเกินไป \(ไม่เกิน (\d+) ตัวอักษร\)$/);
  if (m) return `${PROFILE_FIELD_EN[m[1]] ?? m[1]} is too long (max ${m[2]} characters)`;

  return message;
}

/** English translation for a string that contains a dynamic value. */
export function trTemplate(lang: Lang, thai: string, vars: Record<string, string>): string {
  let out = tr(lang, thai);
  for (const [key, value] of Object.entries(vars)) out = out.replaceAll(`{${key}}`, value);
  return out;
}
