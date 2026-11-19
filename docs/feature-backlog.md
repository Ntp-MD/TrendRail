## Stall pending

- landing page for presentaion platform include pricing
- select one or multi items content and let analyzed by preset direct
- Generate content from a plan and choose a writing style, plus content plan flow F1–F3 — shipped and exercised end-to-end on 2026-11-18: content generation lives in Content ideas (`apps/web/app/live/(shell)/ideas/page.tsx`) and the F1–F3 plan in Content plan (`apps/web/app/live/(shell)/plan/page.tsx`).
- SWOT / STP / Chart of Product — SWOT shipped and exercised end-to-end on 2026-11-18 in the Overview SWOT action (`apps/web/lib/ai/actions.ts`); STP and Chart of Product remain pending.
- Business Center (pick three things for AI to handle) and feature-unlock gating — engineering work only.
- Monitor a specific target seeking คู่แข่งเราอาจจะใส่ link web for scout at intervals such as every 30 minutes; on update, alert and send the detail link.
- Alerts and notifications to email — free SMTP.

Free but fragile (accept the risk before building):

- Facebook pages and public groups via Playwright — frequent login walls, HTML changes constantly, ToS risk. Start with public pages using URL scout.
- Google Trends — unofficial free endpoint, no guarantee.
- LINE alerts — LINE Notify shut down on 31 Mar 2025. Use LINE OA Messaging API instead: free but with a monthly message limit, and customers must add the OA.

Not free (rights, not money — on hold):

- Results from the customer's own ad accounts — requires a customer token plus app review.
- Deep Instagram / Facebook Group access — login walls.
- Shopee/Lazada — heavy anti-bot.
- Lead Detect plus broadcast — detection is possible, but actual sending is limited by LINE and email constraints.

### From the Business OS sheet — missing from the app (compared with current code, 2026-11)

Already present: items/sources/trends, charts, Ads page (competitor fbads/ttads), Ideas page (content ideas from collected items and AI content generation), GDELT/GNews news collectors plus TikTok and ads.

Missing:

- Dedicated Competitor Watch: three channels side by side, Top Content of Competitor, and AI Conclusion. Items are currently mixed across all sources with no per-competitor view.
- AI Conclusion / AI Suggestion Highlight: an AI layer that summarizes issues, risks, and recommended actions — shipped and exercised end-to-end on 2026-11-18 as the Overview summary (`apps/web/app/live/(shell)/page.tsx`).
- Alerts and notifications: warn about a campaign in trouble or a competitor gaining traction, sent to LINE or email. Not built yet because email is free but has no alert structure; LINE needs an OA, the customer must add it, and there is a monthly message quota (Notify is shut down). Time-based scouting conflicts with the manual-only collection rule and needs owner approval before a scheduler is added.
- Overall/Highlight Performance for the customer's own ad accounts. The Ads page only holds competitor ads. Customer account results cannot be scraped for free; they require a token from the customer and Meta/TikTok app review, which is onboarding work, not a free channel.
- Channel Growth / Top Content across channels: Instagram, Google, Shopee, Lazada. Instagram is almost closed by login walls; Google Trends is an unofficial, fragile endpoint; Shopee/Lazada have heavy anti-bot. None is worth doing first. Every new channel needs owner approval before a collector is added.
- Top New Engage of Facebook Group. Most groups are closed or require login to see posts and engagement. Public groups can be scraped but it is fragile and risks Meta ToS.
- Generating real content from a plan and choosing a writing style — shipped and exercised end-to-end on 2026-11-18 in Content ideas (`apps/web/app/live/(shell)/ideas/page.tsx`).
- Content plan flow F1–F3: AI strategy → pillars / sample content / sample image → Content Calendar — shipped and exercised end-to-end on 2026-11-18 in Content plan (`apps/web/app/live/(shell)/plan/page.tsx`).
- SWOT / STP / Chart of Product (Business Opportunities) — SWOT shipped and exercised end-to-end on 2026-11-18 in the Overview SWOT action (`apps/web/lib/ai/actions.ts`); STP and Chart of Product remain pending.
- Lead Detect plus collection of missed leads and broadcast. Intent can be detected from public data, but actual broadcasting is limited by LINE quotas and email consent (PDPA). Defining "lead" is a business decision that must be asked of the owner.
- Business Center: let the customer pick three things they want AI to handle.
- Feature unlocking. AI Suggest Implementation needs unlocking — a monetization/gating system.
- Connect an n8n Agent to GPT or LINE accounts so customers can ask for results or receive notifications. n8n self-hosting is free but adds a dependency and infrastructure that needs owner approval; GPT accounts cost money; LINE has the same OA limits as alerts.

## Business OS (Package)

Compiled from the Business OS sheet (Google Sheets, published 2026-11) — an AI Agent package plan for Thai SMEs.

Source: https://docs.google.com/spreadsheets/d/e/2PACX-1vRqj0yF8J7X1a0-6TKnO4ftZAIpIr5-EpBcWsQ4A0OQT5RT8wUjBjJic-ZTK5U88acatPOJetbX0rsF/pubhtml

### Five main modules

- **Overview** — three things the Agent handles / risks AI detects / things worth knowing (for example a competitor promotion) / AI Suggestion Highlight / Competitor Watch / Trends & News.
- **Content Monitoring** — All Channel Growth / Top Content All Channel / Trends & Social talk / AI Suggestion / Channel Pain Analyze / Competitor Content Monitoring.
- **Digital Marketing Monitoring** — Overall Performance (ad results box) / Highlight Performance (best platform and campaign) / Alert (campaign in trouble versus competitor gaining traction) / channels: Facebook, Instagram, Google, TikTok, Shopee, Lazada.
- **Business Opportunities** — Thai and global industry news / Top New Engage of Facebook Group / product trends / SWOT / STP / Chart of Product.
- **Action** — keep this page simple: choose content and ad categories, and coordinate work.

Further detail:

- **Overview** — AI Suggestion Highlight, for example "make a post following this trend".
- **Content Monitoring** — Competitor Content Monitoring: three channels side by side, Top Content of Competitor, and AI Conclusion.
- **Digital Marketing Monitoring** — Competitor Content Monitoring (three channels side by side) plus Top Ads Performance & Result and AI Conclusion.
- **Action**
  - Generate content from the plan. Generation and writing-style selection are supported.
  - Create ads with an AI Op. This is future work — for now show "contact us"; there is no AI op service, contact the media buying team.
  - Booth exhibitions or bid submissions (share to email or LINE where available).
  - Coordination — not decided yet.
- **Business Center** — pick three things the customer wants AI to handle.
- **AI Suggest Implementation** — needs unlocking on both the Content and Digital Marketing sides.

### Content plan flow (resellable)

1. **F1** — start AI content strategy planning, by recommendation or interview.
2. **F2** — pillars, sample content, and a sample image for each pillar.
3. **F3** — if approved, build a Content Calendar.

Video can be resold, and so can the content.

### Modules in the future

- AI Agent Content Implementation
- AI Ads Implementation
- Marketing Solution
- Business Monitoring
- Office Tracking
- Business Problem Solving

### Open questions / unsettled thinking

- May need to connect an n8n Agent to GPT or LINE accounts so customers can ask for each result or receive notifications.
- No Lead Detect system.
- Unclear whether this is a platform or how to communicate it. It may need to be a system that lets customers mix platforms.
- May need a Customer Royalty Program.
- Missed leads → detect, collect, then broadcast.
- Need to enter real industries, such as automotive.
- "Where did the workflow service go?"

### Communication / positioning

- AI Agent installation service to help your business.
- AI Agent installation service for your marketing, starting at 599.
- Marketing Engine.

### Market evidence

A survey of Thai SMEs published on 10 November 2026 sampled 541 business owners and executives. The market has real pain points:

- Still struggling to grow sales — 50.10%.
- Hard to find new customers — 46.20%.
- Need marketing support for growth — 40.10%.
