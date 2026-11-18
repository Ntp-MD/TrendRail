# Core business

Draft for review — summary from the current code and `docs/feature-backlog.md` as of 2026-11-18.

## Summary

TrendRail is a dashboard for tracking and researching content. Collection is manual-only. Data is split into one workspace per team or client, then turned into AI conclusions, content ideas, and plans that can be sent to clients as read-only links.

## Who the customer is

- Thai SMEs and marketing teams that need to watch competitors across several channels.
- Agencies managing multiple clients. One workspace equals one team or one client, and data does not cross between them.
- Only the owner issues account invites, and email must be verified before setting a password.
- End clients need no account. They get a read-only share link with keyword scope, an expiry date, and instant revoke.

## Problems it solves

- Checking news, content, and competitor ads across channels by hand takes time and has no system.
- Collected data is not turned into conclusions that can drive content work.
- Sending reports to clients is hard, and the scope of what they see cannot be controlled.

## Core value

- Bring several channels into one place: YouTube, Google News, TikTok, Facebook Ads, TikTok Ads, and GDELT.
- Turn items into AI conclusions, SWOT, content ideas, and an F1–F3 content plan.
- Deliver results as a read-only link, scoped per workspace and expiring on a set date.

## What exists in code

- Manual-only collection with no scheduler. Enabled collectors are `gdelt_doc` and `gnews_search`; writes reach the database only when `COLLECTOR_WRITE_ENABLED=1`.
- Pages for Items, Sources, Terms, Ads, Archive, Ideas, Plan, Settings, and an overview with Search Now.
- Workspaces, roles (admin/editor/viewer), invites, share links, quota, and usage tracking.
- Seven AI output kinds: conclusion, content, plan, usage, profile, quota, swot. Quota is 20 calls per workspace per day.
- JSON/CSV export, Thai/English i18n, light/dark mode.
- Prod is the only writable deployment; mockup uses fixtures; live is retired.

## Monetization signals

Already in code:

- Workspace cap: 3 owned and 2 shared.
- AI quota: 20 calls per workspace per day.
- Share links expire in 3, 7, 15, or 30 days, with downloads toggleable.
- Accounts are invite-only through the owner.

Missing:

- No payment or gating system. No Stripe, checkout, subscription, or billing code exists.
- The "starting at 599" figure in `docs/feature-backlog.md` is positioning only, not a price the system charges.
- Business Center (pick three things for AI to handle) and unlocking AI Suggest Implementation are both stalled.

## Not built yet, per the feature backlog

- Dedicated Competitor Watch: three channels side by side, Top Content of Competitor, and AI Conclusion. Items are currently mixed across all sources with no per-competitor view.
- Alerts for campaigns in trouble or competitors gaining traction, sent through LINE or email.
- Results from the customer's own ad accounts. The Ads page only holds competitor ads.
- New channels: Instagram, Google Trends, Shopee, Lazada. Each needs owner approval before a collector is added.
- Generating real content from a plan (Ideas is rule-based) and the full F1–F3 content-plan flow.
- STP, Chart of Product, Lead Detect, and n8n integration. A partial AI SWOT output exists, but STP does not.

## Questions for review

- permission to use pc user when want to use playwright local search for gathering
- หรือจะให้ user ที่ใช้งานหน้าเว็บยิง task งานที่ใช้ playwright โดยใช้ pc owner website collect data and save to database ของ account ผู้ใช้ที่ไม่ใช่ owner (optional) ถ้าเราจะใช้ api key กลาง ที่เชื่อมอยู่แล้วแค่แบ่ง
- Who pays: SMEs or agencies? Per workspace or per seat?
- Does 599 mean a one-time setup fee or a monthly service?
- Should gating start at AI Suggest Implementation or at the quota?
- Which channel matters most if a new collector needs owner approval?
- Should alerts go through LINE OA or email first? Both have OA and quota limits.

## Note

`docs/feature-backlog.md` is still a business plan more than a description of working software. If this document is used to pitch customers, keep "available now" separate from "planned" so the product does not overpromise.
