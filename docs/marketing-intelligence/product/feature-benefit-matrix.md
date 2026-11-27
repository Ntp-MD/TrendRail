# Feature-Benefit Matrix

**Purpose:** Map each commercially relevant feature to the customer benefit it can support, the proof available, and the claim status. A feature without proof cannot carry a headline claim.

**Claim status:** PROVEN (product behavior verified), QUALIFIED (true with a condition), HYPOTHESIS (benefit expected, not measured), NOT A CLAIM (internal or unsupported).

## Access and account

- **F-01 Email sign-in** → secure, controlled access. PROVEN. Claim: invite-only access, no public signup.
- **F-02 Google sign-in** → faster login. NOT A CLAIM until enabled; observed unavailable.
- **F-03 Invite-only access** → a controlled beta and client confidentiality. PROVEN.
- **F-04 Password reset** → self-service recovery. PROVEN; email deliverability unverified.
- **F-05 Thai/English** → a Thai team can work in its own language. PROVEN; translation coverage not exhaustively audited.
- **F-06 Light/dark** → comfortable long sessions. PROVEN; low commercial weight.

## Workspaces and access

- **F-07 Workspaces (3 owned + 2 shared)** → separate brands and clients without data mixing. PROVEN.
- **F-08 Switcher** → fast context switching for agencies. PROVEN.
- **F-09 Roles and permissions** → let a creator work without owner risk. PROVEN; custom roles are delegable but not owner-only.
- **F-10 Invites** → add a teammate without sharing a password. PROVEN.
- **F-11 Share links** → client-ready evidence without a client seat. PROVEN; expiry/scoping verified in code and tests.
- **F-12 Workspace lifecycle** → keep the account within caps and clean. PROVEN.

## Sources and collection

- **F-13 Source picker** → users know what runs and what needs setup. PROVEN.
- **F-14 Source health** → a failed source is visible, not silent. PROVEN; test coverage varies by source.
- **F-15 BYOK/session setup** → use the customer's own access where required. PROVEN; key encryption path is service-role only.
- **F-16 Availability limits** → honest expectations. PROVEN; this is a trust benefit, not a feature headline.
- **F-17 Search Now** → answer "what is being said now" in minutes. PROVEN workflow; time-to-value unmeasured.
- **F-18 Job progress** → confidence and cancel control. PROVEN.
- **F-19 YouTube** → video demand and competitor content. PROVEN collection; data quality unmeasured.
- **F-20 Google News** → fast news context. PROVEN collection.
- **F-21 Web search** → fills gaps beyond social/news. PROVEN conditional on the signed function/key.
- **F-22 Google Trends TH** → emerging Thai topics. QUALIFIED: daily trending RSS, not keyword interest.
- **F-23 Wikipedia TH** → public attention signal. QUALIFIED: top pages, 2-day lag.
- **F-24 TikTok search** → short-video trends. QUALIFIED: worker/session-dependent.
- **F-25 Facebook Ads** → competitor creative. QUALIFIED and fragile: 403 without session; no general commercial API.
- **F-26 TikTok Ads** → short-video ad inspiration. QUALIFIED and fragile: internal API denied without permission.
- **F-27 GDELT** → broader news. NOT A CLAIM: blocked/disabled.

## Items and signals

- **F-28 Overview** → orientation and a reason to return. PROVEN UI; retention effect unmeasured.
- **F-29 Items table** → triage at scale. PROVEN; performance at large volumes not benchmarked.
- **F-30 Item edit** → correct messy data. PROVEN.
- **F-31 Archive/trash** → safe cleanup. PROVEN; 7-day retention is code behavior.
- **F-32 New-since** → see what changed since last visit. PROVEN; per-browser, not per-user.
- **F-33 Terms** → category vocabulary. QUALIFIED: extraction quality varies.
- **F-34 Ads view** → one place for collected ads. QUALIFIED: only as good as the collectors.
- **F-35 CSV import/export** → escape hatch to spreadsheets. PROVEN; schema bounds apply.

## Analysis and content

- **F-36 Analysis workbench** → turn evidence into a defensible finding. PROVEN workflow; output quality is human.
- **F-37 AI conclusions/SWOT** → first draft and coverage gaps. QUALIFIED: model + fallback + 20/day.
- **F-38 AI content drafts** → beat the blank page. QUALIFIED; review required.
- **F-39 Content plan** → research becomes an executable plan. PROVEN workflow; no publishing/sync.
- **F-40 Client share** → deliver the answer, not a login. PROVEN.

## Settings, usage, operations

- **F-41 Settings** → control and recovery. PROVEN.
- **F-42 Usage/limits** → predictable shared service. PROVEN; no billing entitlement.
- **F-43 Device agent** → customer-network collection. NOT A CLAIM in prod (disabled).
- **F-44 Variants/health** → safe demo and operations. INTERNAL; supports trust, not a customer headline.

## Headline-safe claims

- "รวมเทรนด์ ข่าว โฆษณา และหลักฐานไว้ในเวิร์กสเปซเดียว" (QUALIFIED for ads: collected ads only).
- "เริ่มค้นหาเองได้ ไม่ต้องรอรอบ scheduler" (PROVEN: manual collection).
- "แชร์หลักฐานให้ลูกค้าแบบอ่านอย่างเดียว" (PROVEN).
- "ทีมเล็กจัดการสิทธิ์และหลายแบรนด์ได้" (PROVEN within 3+2 caps).
- "AI ช่วยร่างข้อค้นพบและคอนเทนต์" (QUALIFIED: 20/day, review required).

## Claims to retire or qualify

- "leads" — no leads feature. Retire.
- "real-time" — manual collection. Retire.
- "all platforms" — narrow coverage. Retire.
- "social intelligence" as the only category — invites enterprise comparison. Qualify with "for Thai SMB teams".
- "AI-powered insights" alone — the product is the workflow, AI is an aid. Qualify.
