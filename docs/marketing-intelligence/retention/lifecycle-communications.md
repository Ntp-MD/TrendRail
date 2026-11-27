# Lifecycle Communications

**Current state:** No email, SMS, in-app messaging, or newsletter system exists. The product sends only Supabase auth emails (reset/invite) when configured. The following is a proposed manual-assisted program for the pilot; do not automate without consent and a tool.

## Principles

- Send only what helps the next step.
- One message, one action.
- Thai first; short.
- Stop when the user replies or acts.
- Do not claim outcomes the product has not delivered.

## Flow 1 — Access request received

- **Trigger:** access-request form.
- **Message:** "ได้รับคำขอแล้ว — นี่คือเดโม 3 นาที และ 3 คำถามที่เราจะถามในคอลล์ 15 นาที."
- **Action:** book a call.
- **Owner:** founder.
- **Tool:** manual email.

## Flow 2 — Invite accepted, no first collection (day 1)

- **Message:** "ยินดีต้อนรับ — เริ่มจากคำถามเดียว: เดือนนี้ธุรกิจคุณอยากรู้เรื่องอะไร?"
- **Action:** run one collection (link to Search Now).
- **Guardrail:** do not send a product tour.

## Flow 3 — First collection completed (day 0)

- **Message:** "เก็บได้ X รายการ — เลือก 3 รายการที่สำคัญที่สุด แล้วบันทึกข้อค้นพบแรก."
- **Action:** save an analysis.
- **Proof:** link to the items.

## Flow 4 — Analysis saved, no share (day 3)

- **Message:** "สร้างลิงก์แชร์อ่านอย่างเดียว 7 วัน — ส่งให้ลูกค้า/หัวหน้าดูได้เลย."
- **Action:** create a share.
- **Guardrail:** explain the token/expiry.

## Flow 5 — Monthly ritual (day ~30)

- **Message:** "เดือนใหม่แล้ว — ใช้โปรไฟล์เดิมค้นอีกรอบ แล้วเทียบกับเดือนก่อน."
- **Action:** second collection.
- **Owner:** founder for the pilot; product reminder later.

## Flow 6 — No activity for 30 days

- **Message:** "มีอะไรที่ทำให้ไม่ได้กลับมาใช้ไหม? ตอบสั้น ๆ ได้เลย."
- **Action:** reply / 10-minute call.
- **Purpose:** churn research, not a discount.

## Flow 7 — Churn / cancellation (future billing)

- **Message:** "ก่อนปิดบัญชี ขอเหตุผล 1 ข้อ และสิ่งที่ควรมีเพื่อให้กลับมา."
- **Action:** exit survey.
- **Save offer:** pause or downgrade only if the reason is price; do not discount blindly.

## Consent and privacy

- Transactional messages (invite, reset, first-run help) are allowed for the pilot with a clear notice.
- Marketing/newsletter requires explicit opt-in under PDPA.
- Keep a suppression list; honor replies immediately.
- Do not upload contact data to a tool without a DPA.

## Tooling

- No email tool exists. Use the founder's email for the first 10 pilots and a spreadsheet.
- When volume justifies it, choose a Thai-friendly ESP with consent management and a DPA.
- Do not build an in-app messaging system before retention is proven.

## Metrics

- Message → action rate per flow.
- Reply rate for churn research.
- Unsubscribe/complaint rate.
- Second-run rate after the monthly nudge.

## Draft subject lines (Thai)

- "เริ่มจากคำถามเดียว"
- "3 รายการที่ควรดูก่อนประชุม"
- "แชร์ให้ลูกค้าใน 2 นาที"
- "เดือนใหม่ — ลองค้นอีกรอบไหม?"
- "ขอเหตุผล 1 ข้อก่อนปิดบัญชี"
