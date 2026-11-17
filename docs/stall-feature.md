## Stall pending

- สร้างคอนเทนต์จากแผน + เลือกสไตล์ และ Content plan flow F1–F3 — LLM free tier + งาน UI ล้วน
- SWOT / STP / Chart of Product — คำนวณจากข้อมูลที่เก็บ + LLM
- Business Center (เลือก 3 สิ่งให้ AI จัดการ) และ gating ปลดล็อกฟีเจอร์ — งาน engineering ล้วน
- Monitor specific target with url for playwright scout every period time such every 30min if any update just alert and send detail link
- Alert & Noti เข้า email — SMTP ฟรี

ฟรีแต่เปราะบาง (ยอมรับความเสี่ยงก่อนทำ):

- Facebook page/กลุ่มสาธารณะผ่าน Playwright — login wall บ่อย, HTML เปลี่ยนตลอด, เสี่ยง ToS; เริ่มจาก page Public แบบ URL scout
- Google Trends — endpoint ฟรีไม่ทางการ ไม่การันตี
- Alert เข้า LINE — LINE Notify ปิด 31 มี.ค. 2025; ใช้ LINE OA Messaging API แทน ฟรีแต่จำกัดข้อความ/เดือน และลูกค้าต้องแอด OA

ยังไม่ใช่ของฟรี (ติดสิทธิ์ ไม่ใช่เงิน — พักไว้):

- ผลโฆษณาบัญชีลูกค้าเอง — ต้อง token จากลูกค้า + app review
- Instagram / Facebook Group เชิงลึก — login wall
- Shopee/Lazada — anti-bot หนัก
- Lead Detect + บรอดแคสต์ — ตรวจจับได้ แต่ส่งจริงติดข้อจำกัด LINE/อีเมล

### จากชีต Business OS — สิ่งที่ยังไม่มีในแอป (เทียบ code ปัจจุบัน 2026-11)

มีแล้ว: items/sources/trends, charts, หน้า Ads (โฆษณาคู่แข่ง fbads/ttads), หน้า Ideas (แนะนำคอนเทนต์จาก items ที่เก็บ, ยังไม่ใช้ AI), collectors ข่าว GDELT/GNews + TikTok/ads

ยังไม่มี:

- Competitor Watch แบบเจาะจง: มุมมอง 3 ช่องเรียงเทียบคู่แข่ง + Top Content of Competitor + AI Conclusion (ตอนนี้ items ปนกันทุกแหล่ง ไม่มี view แยกตามคู่แข่ง)
- AI Conclusion / AI Suggestion Highlight: ชั้น AI สรุปประเด็น/ความเสี่ยง/แนะนำการลงมือทำ (Ideas ตอนนี้ rule-based ล้วน)
- Alert & Noti: แจ้งเตือนแคมเปญมีปัญหา/คู่แข่งมาแรง ส่งเข้า LINE หรือ email — เหตุผลที่ยังไม่ทำ: email ฟรีแต่ยังไม่มีโครง alert; ฝั่ง LINE ต้องมี OA + ลูกค้าแอด + โควตาข้อความ/เดือน (Notify ปิดแล้ว) และการ scout ตามเวลาขัดกฎ manual-only collection ต้องได้ owner approval ก่อนเพิ่ม scheduler
- Overall/Highlight Performance โฆษณาของบัญชีลูกค้าเอง — เหตุผล: หน้า Ads ปัจจุบันเก็บโฆษณาคู่แข่งเท่านั้น; ผลบัญชีลูกค้า scrape ฟรีไม่ได้ ต้องขอ token จากบัญชีลูกค้า + ผ่าน Meta/TikTok app review เป็นงาน onboarding ไม่ใช่ช่องทางฟรี
- Channel Growth / Top Content ข้ามช่องทาง: Instagram, Google, Shopee, Lazada — เหตุผล: IG ติด login wall แทบปิดตายช่องทางฟรี; Google Trends เป็น endpoint ไม่ทางการ เปราะบาง; Shopee/Lazada anti-bot หนักไม่คุ้มเป็นอันดับแรก; ทุกช่องทางใหม่ต้องได้ owner approval ก่อนเพิ่ม collector
- Top New Engage of Facebook Group — เหตุผล: กลุ่มส่วนใหญ่ปิด/ต้อง login ถึงเห็นโพสต์และ engagement; scrape กลุ่มสาธารณะได้แต่เปราะบางและเสี่ยง ToS ของ Meta
- สร้างคอนเทนต์จริงจากแผน + เลือกสไตล์เขียน (Ideas แนะนำรูปแบบแต่ไม่เจนเนื้อหา)
- Content plan flow F1–F3: กลยุทธ์ AI → Pillar/ตัวอย่างเนื้อหา/ภาพ → Content Calendar
- SWOT / STP / Chart of Product (Business Opportunities)
- Lead Detect + รวม leads ตกหล่นแล้วบรอดแคสต์ — เหตุผล: ตรวจจับ intent จากข้อมูลสาธารณะได้ แต่ส่งบรอดแคสต์จริงติดโควตา LINE/ความยินยอมอีเมล (PDPA); นิยาม "lead" เป็น business decision ที่ต้องถาม owner
- Business Center: ให้ลูกค้าเลือก 3 สิ่งที่อยากให้ AI จัดการ
- ปลดล็อกฟีเจอร์ (AI Suggest Implementation ต้องปลดล็อก — ระบบ monetization/gating)
- เชื่อม Agent n8n → บัญชี GPT / LINE ให้ลูกค้าถามผลหรือรับ Noti ได้ — เหตุผล: n8n self-host ฟรีแต่เป็น dependency/infra ใหม่ต้องได้ owner approval; บัญชี GPT มีค่าใช้จ่าย; ฝั่ง LINE ติดข้อจำกัด OA เดียวกับ Alert

## Business OS (Package)

เรียบเรียงจากแผ่นงาน Business OS (Google Sheets, เผยแพร่ 2026-11) — แผนแพ็กเกจ AI Agent ช่วยธุรกิจ SME

Source: https://docs.google.com/spreadsheets/d/e/2PACX-1vRqj0yF8J7X1a0-6TKnO4ftZAIpIr5-EpBcWsQ4A0OQT5RT8wUjBjJic-ZTK5U88acatPOJetbX0rsF/pubhtml

### โมดูลหลัก 5 ส่วน

| Module | Overview                                                                                                                              | Content Monitoring                                                                                                                         | Digital Marketing Monitoring                                                                                                                                                                   | Business Opportunities                                                                                   | Action                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| สาระ   | 3 ประเด็นที่ Agent ทำให้ / ความเสี่ยงที่ AI ตรวจจับ / สิ่งที่ควรรู้ (เช่น คู่แข่งทำโปรโมชั่น) / AI Suggestion Highlight / Competitor Watch / Trends & News | All Channel Growth / Top Content All Channel / Trends & Social talk / AI Suggestion / Channel Pain Analyze / Competitor Content Monitoring | Overall Performance (กล่องผลลัพธ์โฆษณา) / Highlight Performance (เลือกแพลตฟอร์มเด่น แคมเปญที่ดี) / Alert (แคมเปญมีปัญหา vs แคมเปญคู่แข่งมาแรง) / ช่องทาง: Facebook, Instagram, Google, TikTok, Shopee, Lazada | ข่าวในวงการไทยและระดับโลก / Top New Engage of Facebook Group / Trends สินค้า / SWOT / STP / Chart of Product | หน้านี้ของ่ายๆ — เลือกหมวดคอนเทนต์ โฆษณา และประสานงาน |

รายละเอียดเพิ่มเติม:

- **Overview**: AI Suggestion Highlight เช่น "ทำโพสต์ตามกระแสนี้"
- **Content Monitoring**: Competitor Content Monitoring — มี 3 ช่องเรียงเห็นคู่แข่ง + Top Content of Competitor + AI Conclusion
- **Digital Marketing Monitoring**: Competitor Content Monitoring (3 ช่องเรียงเห็นคู่แข่ง) + Top Ads Performance & Result + AI Conclusion
- **Action**:
  - สร้างคอนเทนต์ตามแผนที่ทำมา เจนได้ เลือกสไตล์เขียนได้
  - สร้างโฆษณา มี AI Op (อนาคต — ตอนนี้ "ติดต่อเรา" ก่อน; ยังไม่มีบริการ AI op กรุณาติดต่อทีมยิงโฆษณา)
  - การออกบูธหรือประกวดราคา (แชร์ไปที่เมล์/ไลน์ที่มีได้)
  - ประสานงาน — ยังคิดไม่ออก
- **Business Center**: เลือกมา 3 สิ่งที่ต้องการให้ AI ช่วยจัดการ
- **AI Suggest Implementation**: ต้องปลดล็อก (ทั้งฝั่ง Content และ Digital Marketing)

### Content plan flow (ขายต่อได้)

1. **F1** เริ่มวางแผนกลยุทธ์คอนเทนต์ AI (แนะนำ or สัมภาษณ์)
2. **F2** Pillar / ตัวอย่างเนื้อหา / ตัวอย่างภาพแต่ละ Pillar
3. **F3** if ok → วางแผน Content Calendar

- จุดขายวิดีโอต่อได้ และขายคอนเทนต์ต่อได้

### Module in the future

- AI Agent Content Implementation
- AI Ads Implementation
- Marketing Solution
- Business Monitoring
- Office Tracking
- Business Problem Solving

### Open questions / ข้อคิดที่ยังไม่ตกผลึก

- อาจต้องเชื่อม Agent n8n เพื่อต่อไปยังบัญชี GPT หรือ LINE — ให้ลูกค้าถามขอผลแต่ละอัน หรือรับ Noti ได้
- ขาดระบบ Lead Detect
- ยังไม่มั่นใจ: เป็นแพลตฟอร์ม หรือสื่อสารยังไง (อาจต้องเป็นการจัดระบบให้เขาผสมแพลตฟอร์ม)
- อาจต้องมี Customer Royalty Program
- Leads ตกหล่น → Detect รวมแล้วบรอดแคสต์
- ต้องเจาะวงการเขาจริงๆ เช่น รถ ฯลฯ
- "แล้วบริการ workflow หายไปไหน"

### การสื่อสาร / positioning

- บริการติดตั้ง AI Agent ช่วยธุรกิจคุณ
- บริการติดตั้ง AI Agent ทำการตลาดให้คุณ เริ่มต้น 599
- Marketing Engine

### Market evidence

ผลสำรวจ SME ไทย เผยแพร่ 10 พฤศจิกายน 2026 กลุ่มตัวอย่างผู้ประกอบการและผู้บริหาร 541 คน — ตลาดมี Pain Point เรื่องนี้จริง:

| ปัญหา                              | สัดส่วน  |
| --------------------------------- | ------ |
| ยังประสบปัญหาเพิ่มยอดขาย              | 50.10% |
| หาลูกค้าใหม่ได้ยาก                    | 46.20% |
| ต้องการการสนับสนุนด้านการตลาดเพื่อเติบโต | 40.10% |
