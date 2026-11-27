# Marketing Claims Registry

**Rule:** a claim may ship only if it is PROVEN or explicitly QUALIFIED with the condition visible. This file is the human-readable companion to `data/marketing-claims.csv`.

## Claim statuses

- **PROVEN:** directly supported by product behavior and tests/runtime evidence.
- **QUALIFIED:** true with a named condition or limitation.
- **HYPOTHESIS:** expected benefit, not measured.
- **RETIRED:** false, misleading, or unsupported; do not use.

## Approved claims

### C-01 — "เก็บเทรนด์ ข่าว และโฆษณาไว้ในเวิร์กสเปซเดียว"
- Status: QUALIFIED
- Condition: ads are collected only through worker/session-dependent sources; the sample may be incomplete.
- Evidence: source registry, collectors, ads page.
- Use: landing page, demo, one-pager, with the qualifier near the claim.

### C-02 — "เริ่มค้นหาเองได้ ไม่ต้องรอรอบ"
- Status: PROVEN
- Evidence: Search Now, jobs, manual-only design.
- Use: all surfaces.

### C-03 — "แชร์หลักฐานให้ลูกค้าแบบอ่านอย่างเดียว"
- Status: PROVEN
- Condition: link expiry and keyword scope; anyone with the link can view.
- Evidence: share route, `workspace_shares`, tests.
- Use: agency messaging, sales.

### C-04 — "ทีมเล็กจัดการสิทธิ์และหลายแบรนด์ได้"
- Status: PROVEN
- Condition: 3 owned + 2 shared workspace caps; roles as implemented.
- Evidence: limits, roles, invites.
- Use: agency/team messaging.

### C-05 — "AI ช่วยร่างข้อค้นพบและคอนเทนต์"
- Status: QUALIFIED
- Condition: 20 calls/workspace/day; Gemini + fallback; human review required.
- Evidence: AI provider, quota.
- Use: product pages, with "ช่วยร่าง" not "วิเคราะห์อัตโนมัติ".

### C-06 — "มีหลักฐานแหล่งที่มาให้ตรวจสอบ"
- Status: PROVEN
- Condition: source and dates are shown; some sources are samples.
- Evidence: items table, analysis, share.
- Use: trust messaging.

### C-07 — "ภาษาไทยและอังกฤษ"
- Status: PROVEN
- Condition: translation coverage is broad but not exhaustive.
- Evidence: i18n.
- Use: product page.

### C-08 — "ทดลองดูได้ผ่านเดโม"
- Status: PROVEN
- Condition: the mockup uses fixed fixtures, not the customer's data.
- Evidence: mockup deployment, audit.
- Use: CTA.

## Qualified claims requiring a visible condition

- "8 แหล่งข้อมูล" — 5 inline, 3 worker-dependent; do not imply all are always available.
- "โฆษณา Facebook/TikTok" — collected sample; no spend estimates.
- "Google Trends" — Thailand daily trending, not arbitrary keyword history.
- "AI" — drafting aid with a daily cap.
- "ไม่ต้องติดตั้ง" — the web app is hosted; the Playwright worker requires a local machine for some sources. Do not use.

## Retired claims (do not use)

- **C-09 "ลีด"** — no leads feature. Evidence: only a hero string; no leads module.
- **C-10 "เรียลไทม์"** — manual collection. Evidence: manual-only architecture.
- **C-11 "ครอบคลุมทุกแพลตฟอร์ม"** — no Instagram/LINE/Pantip/X. Evidence: source registry.
- **C-12 "แม่นยำ 100%"** — no accuracy evidence; AI fallback exists.
- **C-13 "ฟรี"** — no free plan. Evidence: invite-only, no billing.
- **C-14 "ประหยัดเวลา 80%"** — no measured outcome. HYPOTHESIS until a pilot measures it.

## Claim review process

1. Every new public claim gets an ID and an owner.
2. Link the claim to a feature ID and evidence ID.
3. If the evidence is a hypothesis, either remove the claim or add a visible qualifier.
4. Re-review claims after any source, AI, or pricing change.
5. Keep the CSV and this file in sync.

## Current risk

The login hero says "Trends, content, ads and leads for Thai brands". "Leads" is unsupported. Replace it with "plans" or "reports" before the next public change. This is a copy change, not an application change; it is recommended in the master plan.
