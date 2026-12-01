# Active plans — TrendRail engineering

รวม plan ที่ยังไม่เสร็จหรือยังไม่ทำไว้กองเดียว ตัด plan ที่สร้างเสร็จแล้วออก (ดูรายละเอียดเต็มได้ที่ไฟล์ต้นทางที่ลิงก์ไว้ท้ายแต่ละหัวข้อ)

## สถานะรวม

| Plan | สถานะ | ขั้นถัดไปที่ต้องตัดสิน/ทำ |
| --- | --- | --- |
| Raily focus-workspace toggle | พร้อมทำ (spec + plan task-by-task) | ส่งให้ทีมลงมือตาม task |
| Overview & competitor monitoring rework | กำลังทำ — ค้างที่ mockup offline | ปลดล็อกขั้น 1 (fixture-only mockup) ให้จบ |
| Raily chat UX | proposed (หลัง audit commit `25ae4ea`) | เลือกว่าจะทำหรือรอ |
| Passive chat search | Phase 1 ไม่มีบรรทัดสถานะชัด | ยืนยันว่า phase 1 เสร็จหรือยัง |

ทั้ง 4 อยู่ใต้ product เดียว: ให้ Raily ตอบจาก workspace ก่อน และค้นเว็บภายนอกได้เมื่อผู้ใช้อนุมัติเท่านั้น โดยไม่เดาคำตอบ

---

## 1. Raily focus-workspace toggle — พร้อมทำ

เพิ่ม toggle (off by default) สลับโหมด global ↔ workspace ใน Raily chat โหมด workspace อ่านของ workspace ที่ sign-in ก่อน ถ้าไม่พบหลักฐานจะถามอนุญาตก่อนค้นเว็บ ถ้ายังไม่ได้คำตอบให้ปฏิเสธอย่างมืออาชีพ ไม่เดา

- Architecture: ต่อยอด `lib/rail/contracts.ts` เพิ่ม `mode`, `webDecision`, `approvalFor` + event `permission_request` หนึ่งอัน; handler เพิ่ม focus branch คู่กับ private-turn stage เดิม
- Global mode ต้อง byte-for-byte ไม่เปลี่ยน; `RAIL_KNOWLEDGE_ENABLED` ยัง off; mockup fixture-only ผ่าน `npm run audit:mockup` ไม่มี backend call
- มี 4 task พร้อม acceptance test ทุก task: protocol contract → handler focus branch → client toggle/Yes-No chips → mockup fixture
- Review focus: ปิด default path ไม่พัง, ไม่ค้นเว็บเงียบ ๆ, `webDecision` ต้องมี `approvalFor`, viewer/flag-off ไม่อ่านข้อมูลส่วนตัว

Spec: `docs/superpowers/specs/2026-11-30-raily-focus-workspace-design.md`

---

## 2. Overview & competitor monitoring rework — กำลังทำ

ทำ Overview ให้ตอบคำถามเจ้าของ: "เปลี่ยนอะไรตั้งแต่ครั้งก่อน สำคัญกับธุรกิจฉันยังไง ลองทำอะไรได้" ใช้ business context เลือกคำถามและแหล่งที่เหมาะ เจ้าของตรวจหลักฐานและแก้ focus ได้โดยไม่ต้องตั้ง query เอง

Product decisions หลัก:
- เริ่มจากลิงก์ธุรกิจสาธารณะหนึ่งอัน หรือคำอธิบายสั้น ๆ; เปิดให้ตอบ "ไม่แน่ใจ" ได้
- แสดง market summary แก้ไขได้ แยก owner-confirmed / public observation / hypothesis; เสนอคู่แข่งพร้อมเหตุผล overlap ให้ confirm/dismiss/add
- "What's new" เป็นจุดกลับเข้าหลัก จัดอันดับตามความเกี่ยวข้องกับธุรกิจ เก็บ read state ต่อ account+workspace
- คง Facebook/TikTok connector เดิมไว้นอก flow ใหม่; Meta Ad Library ยังไม่รวมจนกว่าจะมีช่องทางที่ได้รับอนุญาตสำหรับโฆษณาไทย

Delivery order: (1) fixture-only Overview mockup ← **กำลังอยู่ตรงนี้** → (2) manual pilot บน Vercel+Supabase → (3) migrate/retire legacy workers → (4) qualify scheduled checks

ของที่ active ตอนนี้: Overview mockup offline — สาธิต first-time owner เริ่มจากลิงก์/คำอธิบาย เห็นตำแหน่งธุรกิจ confirm คู่แข่ง 1 ราย ใช้ competitor menu URL สมมุติ baseline THB 99 → 119 พร้อมหลักฐานเก่า/ใหม่; สาธิต return, unchanged check ต้องไม่สร้าง finding ใหม่, failed check ต้องคงผลล่าสุดไว้

---

## 3. Raily chat UX — proposed

ปรับ UX แชทตาม audit ของ commit `25ae4ea` คง chat panel, Global default และ Focus Workspace เฉพาะ member 5 หัวข้อ:

1. **ทำ external search consent มีความหมาย** — ตัด fallback ใช้คำถามเดิมเมื่อสร้าง public query ไม่ได้; แสดง search terms ที่จะใช้ข้างปุ่มอนุญาต; ผูก approval กับคำถาม+terms นั้น
2. **คำตอบ workspace มีประโยชน์แม้หลักฐานไม่เต็ม** — ส่ง topic เข้า reader, แยก access denied / read failure / ไม่มี record / record ไม่ตอบคำถาม
3. **คุยธรรมดาอยู่บนเรื่อง** — แยก "ช่วยเขียน copy" กับ "ทำนายผล"; วาง boundary goals/forecast เดิมไว้
4. **ชี้โหมดและ next action ใน panel** — โหมดมองเห็นใกล้ composer, เริ่มแชทใหม่ = Global, reset Focus บนเปลี่ยน account/workspace
5. **ตรวจ conversation เต็มก่อน rollout** — fixture ครบทุก scenario, เดิน 2 ภาษา บน mockup port 3000, assert zero backend call

---

## 4. Passive chat search — Phase 1

ให้ guest และ member ใช้แหล่งความรู้เดียวกัน 2 อัน: product guidance ที่ review แล้ว + เว็บสาธารณะ ตัด toggle เว็บออกแล้วให้ระบบตัดสินอัตโนมัติ ของส่วนตัว (account/workspace) ยังเลื่อนไป phase ที่อนุมัติแยก

Sequence: fixture tests นิยาม decision → enforce boundary ฝั่ง server → ใช้ model ระบุ "หลักฐานอะไรจะเปลี่ยนคำตอบ" → bound public lookup (เริ่ม ≤1 external call/turn, query จาก public terms เท่านั้น) → ลบ toggle control + mirror ใน Mockup

ประเด็นอื่นในไฟล์เดียวกัน: keep long-reply opening in view, dock conversation beside report, end turn เมื่อตอบครบ, จัดการ sensitive request + unsupported answers

---

## ข้อตกลงร่วมทุก plan

- ทำบน `main` single working tree ไม่แตก branch/worktree
- Mockup fixture-only ห้ามยิง Supabase/API/เครือข่าย
- ไม่ write production DB, ไม่ deploy, ไม่ commit นอกจากเจ้าของสั่ง
- การเปลี่ยน schema/RLS/auth/API contract/deployment ต้องขออนุมัติเจ้าของก่อน
- `RAIL_KNOWLEDGE_ENABLED` เป็น master switch ของ private read และ default off
