# Customer Use Cases

These are evidence-grounded scenarios, not validated customer stories. Each names the question, the path through the product, the output, and the limitation. Personas are hypotheses until interviews confirm them.

## UC-01 — The owner checks a category before a promotion

**Question:** "คนกำลังพูดถึงเมนู/seafood ช่วงนี้ไหม และควรโพสต์อะไร?"
**Path:** Overview → Search Now (keyword, 7 days, Google Trends + Google News + YouTube + TikTok) → items table → terms → analysis canvas → content ideas → plan.
**Output:** A short evidence-backed angle list and 2-3 draft posts.
**Limitation:** Manual run; TikTok depends on the worker/session; Google Trends is daily trending, not keyword interest.

## UC-02 — The marketing lead builds a monthly evidence pack

**Question:** "เดือนนี้มีอะไรเกิดขึ้นในหมวดเรา และอะไรควรทำต่อ?"
**Path:** Saved profile → collect all inline sources → filter/sort → select evidence → analysis findings + business action → content plan → share/export.
**Output:** A reviewed analysis with source links and a monthly content plan.
**Limitation:** No scheduler; the lead must remember to run it; no automatic comparison to last month beyond the new-since badge.

## UC-03 — The agency account manager prepares a client review

**Question:** "ลูกค้าถามว่าคู่แข่งทำอะไร และเราควรตอบอย่างไร?"
**Path:** Client workspace → collect news/web/YouTube/ads → filter competitor names → analysis → share link with keyword scope and 7-day expiry.
**Output:** A read-only Thai summary the client can open without a seat.
**Limitation:** Ads are only as good as the session-based collectors; the share is read-only, not a collaborative portal.

## UC-04 — The content creator beats the blank page

**Question:** "จะทำคลิป/โพสต์เกี่ยวกับเรื่องนี้อย่างไรให้ต่าง?"
**Path:** Item → AI content draft (style/format) → copy/edit → plan calendar.
**Output:** A first draft grounded in a real item.
**Limitation:** AI output needs review; 20 calls/day; no publishing integration.

## UC-05 — The analyst checks an ad angle

**Question:** "คู่แข่งยิงแอดอะไรอยู่ และข้อความไหนน่าสนใจ?"
**Path:** Collect FB Ads/TikTok Ads with the worker → ads page → open Library/Creative Center links → analysis.
**Output:** A sampled view of competitor creative with snapshot links.
**Limitation:** Fragile; Meta returns 403 without a session and the official API excludes most commercial ads outside the EU/UK; TikTok Creative Center's internal API returned "no permission".

## UC-06 — The team onboards a new member

**Question:** "จะให้ฟรีแลนซ์ช่วยดูแลคอนเทนต์โดยไม่ให้แตะตั้งค่าหรือแชร์ลูกค้าได้อย่างไร?"
**Path:** Owner invites with editor role → member sees items/collect/sources/export but not members/shares/settings.
**Output:** Scoped access without a shared password.
**Limitation:** No per-seat billing; no client role inside the workspace; no audit log of member actions.

## UC-07 — The owner shares a read-only client update

**Question:** "จะส่งสรุปให้ลูกค้าดูโดยไม่ต้องเพิ่มบัญชีให้เขา?"
**Path:** Analysis → create share (keywords, expiry, downloads) → send link → view count.
**Output:** A Thai read-only summary.
**Limitation:** The link is bearer-token; anyone with it can view until expiry; no password or domain restriction.

## UC-08 — The team recovers from a bad collection

**Question:** "เก็บข้อมูลผิดคำหรือผิดช่วงเวลา ต้องทำอย่างไร?"
**Path:** Trash → restore or purge; archive to hide; edit item; rerun Search Now with corrected keyword/days.
**Output:** A clean working set without permanent loss inside 7 days.
**Limitation:** Purge is irreversible; trashed rows hold the unique slot; there is no bulk undo.

## UC-09 — The owner checks usage before inviting more work

**Question:** "โควตา AI และพื้นที่ workspace ยังพอไหม?"
**Path:** Topbar usage bar + Settings jobs/data → plan the month.
**Output:** Awareness of the 20/day AI cap and DB footprint.
**Limitation:** The bar is a byte estimate, not a billing meter; the AI cap is soft under concurrent clicks; no alerts.

## UC-10 — The founder demos the product safely

**Question:** "จะโชว์ продуктโดยไม่แตะข้อมูลจริงได้ไหม?"
**Path:** Mockup deployment (`trendrail-mockup.vercel.app`) → fixed fixtures, no login, writes blocked → audit script.
**Output:** A safe demo with realistic data.
**Limitation:** Fixtures can drift from prod; the mockup is not a sandbox for customer data.

## Cross-use-case observations

- The strongest repeatable loop is UC-02/UC-03: a monthly research-to-share cycle for a team or agency.
- UC-01/UC-04 are the easiest to demo but the weakest to monetize as a one-off.
- UC-05 is the most fragile promise and should be sold as sampled, not guaranteed.
- UC-06/UC-07 are the clearest paid differentiators versus a solo spreadsheet or ChatGPT workflow.
- No use case has been validated with a paying customer. Treat all as hypotheses for interview guides.
