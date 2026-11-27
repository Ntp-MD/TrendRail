# Product Marketing Context

**Document version:** v1
**Last updated:** 2026-11-27
**Owner:** TrendRail owner (unapproved draft for review)
**Product revision:** 530ebeb + uncommitted working tree (audited 2026-11-27)

## Product Overview

**One-liner:** TrendRail is a Thai-first trend-to-content console that turns social, news, and ad signals into a reviewable analysis and a ready content plan.

**What it does:** Users pick keywords or a saved search profile, choose sources and a freshness window, and start a manual collection. TrendRail collects items from YouTube, Google News, TikTok, Facebook Ads, TikTok Ads, Google Trends Thailand, Wikipedia Thailand, and web search, then presents a workspace where a team can filter the evidence, annotate items, run an AI-assisted analysis, draft content, build a content plan, and share a read-only summary with a client. There is no scheduler; every collection is user-started.

**Product category:** Social and ads intelligence for Thai SMBs, positioned between enterprise social-listening suites and free single-source tools. The closest shelf is "social listening / trend research", but the workflow extends into content planning and client reporting.

**Product type:** B2B SaaS web application (Next.js on Vercel, Supabase), plus a local Python collector stack and an optional customer device agent runtime.

**Business model:** Invite-only, no paid plan yet. Workspace caps are 3 owned + 2 shared. AI usage is capped at 20 LLM calls per workspace per day. No billing, checkout, trial, or entitlement system exists in the repository. Pricing and packaging are proposals in this package, not current facts.

## Target Audience

**Target companies:** Thai SMBs and small agencies (roughly 3-50 staff) that publish content and run paid social ads: consumer brands, restaurants and hospitality, clinics and wellness, retail and e-commerce, education, local services, and marketing agencies serving those brands.

**Decision-makers:** Owner/founder, marketing lead, content lead, or agency account lead. The buyer is usually the person who owns the brand's monthly content and ad plan, not a data team.

**Primary use case:** "What are people saying about our category this week, what are competitors advertising, and what should we post or test next?" A user needs an answer fast, with sources they can show a client or boss.

**Jobs to be done:**
- Find what is trending in a category and which sources support it.
- See what competitors and adjacent brands are running as ads.
- Turn raw items into a small set of defensible findings.
- Produce a content plan or draft that a small team can execute.
- Show a client what was found without giving them dashboard access.

**Use cases:**
- A restaurant owner checks Thai Google Trends and TikTok for menu keywords before a promotion.
- A clinic marketing lead collects Google News and YouTube items about a treatment category and asks AI for risks and content angles.
- An agency account manager builds a monthly evidence pack for a client and shares a read-only link.
- A small brand compares its Facebook and TikTok ad presence with a competitor's saved ads.

## Personas

- **Owner-operator ("เจ้าของแบรนด์"):** cares about time saved and whether the answer is trustworthy; challenge is scattered sources and no analyst; promised value is one console and a short answer.
- **Marketing lead:** cares about a repeatable monthly plan and proof for management; challenge is turning research into a content calendar; promised value is evidence-to-plan in one workspace.
- **Content creator:** cares about hooks, keywords, and formats; challenge is starting from a blank page; promised value is AI drafts grounded in collected items.
- **Agency account manager:** cares about client-ready evidence and turnaround; challenge is rebuilding the same research per client; promised value is workspaces, roles, and read-only share links.
- **Analyst/researcher:** cares about sources, filters, and export; challenge is manual spreadsheets; promised value is a filterable item table, analysis canvas, and CSV export.

## Problems & Pain Points

**Core problem:** Thai SMBs know they should watch trends and competitor ads, but the evidence is spread across YouTube, TikTok, Facebook, news, Google Trends, and ad libraries, and the output is a pile of links rather than a decision.

**Why alternatives fall short:**
- Enterprise listening suites are priced and scoped for large teams, often weak on Thai-language nuance, and rarely cover ad libraries and content planning in one workflow.
- Native platform tools are single-source and not client-shareable.
- Free tools and manual scrolling produce no audit trail, no roles, and no repeatable monthly output.
- Agencies sell the interpretation, but the SMB cannot inspect the evidence.

**What it costs them:** hours of manual collection, missed category trends, content produced without evidence, and slower client reporting.

**Emotional tension:** fear of posting the wrong thing, doubt about AI answers, and embarrassment when a client asks for the source.

## Competitive Landscape

**Direct:** Brand24, Awario, Mention, Brandwatch, Meltwater, Talkwalker, Sprout Social, YouScan, BrandMentions. They win on source coverage, always-on monitoring, sentiment at scale, and enterprise reporting. They are weak for TrendRail's buyer on price, Thai-first workflow, ad-library plus content-plan combination, and small-team setup.

**Thai specialists:** Wisesight (Zocial Eye), Mandala AI, PRPlus+, Iconic Research, and agency research teams. They win on Thai-language analysis, local consulting, and enterprise relationships. They are heavier and service-led; a small SMB may not be ready for the engagement.

**Secondary:** Native tools (YouTube search, Google Trends, Meta Ad Library, TikTok Creative Center, Google News), Google Alerts, Feedly, spreadsheets, and free ad-library viewers. They are free or cheap but single-purpose and manual.

**Indirect:** An agency retainer, an internal intern, or the owner's own daily scrolling. These are the real default and the habit to beat.

## Differentiation

**Key differentiators:**
- Thai-first copy, Thai/English interface, and Google Trends Thailand plus Thai Wikipedia signals.
- One evidence trail from source item to analysis finding to content plan to client share.
- Workspace roles, invite-only access, and read-only client links built for small teams and agencies.
- Manual, inspectable collection instead of an opaque always-on monitor.
- BYOK/session setup for fragile ad sources instead of pretending all sources are equal.

**How we do it differently:** TrendRail does not claim to monitor the whole internet. It collects a bounded, user-started sample, keeps the source visible, and turns it into a reviewable decision. The product is a research workspace, not a firehose.

**Why that is better:** A small team can understand where an answer came from, correct it, and reuse the evidence. The tradeoff is coverage and freshness; the product must be honest about both.

**Why customers choose us:** If validated, because it is faster than manual research, cheaper than enterprise listening, and more accountable than a generic AI chat. These are hypotheses until customer interviews confirm them.

## Objections

- **"Does it cover Instagram, LINE, Pantip, or X?"** No verified coverage for those platforms. Answer honestly; position as a focused sample, not full coverage.
- **"Is the data real-time?"** No. Collection is manual and bounded; freshness depends on when the user runs it.
- **"Can I trust the AI?"** It is a drafting aid with a daily cap and rule-based fallback; every output should be reviewed against the cited items.
- **"Why not use free tools?"** Free tools are single-source and leave no evidence trail, roles, or client share. TrendRail is the workflow around the sources.
- **"Is my data safe?"** Workspace-scoped access, RLS, service-role-only jobs, and invite-only accounts are implemented. No security certification or third-party audit is verified.
- **"Why pay?"** No price is set. The value case must be proven with a paid pilot before a public price.

**Anti-persona:** Large enterprise PR and crisis teams needing always-on, multi-language, full-platform monitoring; brands whose audience lives on Instagram, LINE, Pantip, or X; teams that want a fully automated monitor with no human review; buyers who need guaranteed ad-spend estimates or competitor revenue.

## Switching Dynamics

**Push:** Manual research takes too long; links are scattered; the team cannot prove why a content decision was made; agency reports are opaque.

**Pull:** One workspace, Thai context, visible sources, AI assistance, a content plan, and a client-ready share link.

**Habit:** The owner already scrolls TikTok and Facebook daily; the team already has a spreadsheet; the agency already sends a monthly deck.

**Anxiety:** Source coverage gaps, data freshness, AI accuracy, switching cost, and whether a small team will actually use another dashboard.

## Customer Language

**How they describe the problem:** No verified customer interviews are available. Do not invent quotes. Working hypotheses to test: "ไม่รู้ว่าจะทำคอนเทนต์อะไร", "อยากรู้ว่าคู่แข่งยิงแอดอะไร", "รวบรวมข้อมูลไม่ทัน", "ต้องเอาข้อมูลไปรายงานลูกค้า".

**How they describe us:** Only the product's own copy is verified: "Every signal. One rail." and "เทรนด์ คอนเทนต์ โฆษณา และลีดสำหรับแบรนด์ไทย — รวมอยู่ในคอนโซลเดียว พร้อมสำหรับก้าวต่อไป".

**Words to use:** หลักฐาน, แหล่งที่มา, เทรนด์, โฆษณา, แผนคอนเทนต์, ภาพรวม, ข้อค้นพบ, แชร์ให้ลูกค้า, ทีม, เวิร์กสเปซ.

**Words to avoid:** real-time, ครอบคลุมทุกแพลตฟอร์ม, การันตีผล, ลีด (until a leads feature exists), ล้ำสมัย, AI แม่นยำ 100%.

**Glossary:**
- Workspace: the isolated team/brand container for items, sources, analyses, and settings.
- Profile: a saved keyword/source configuration used to start a collection.
- Search Now: the manual collection flow.
- Item: one collected record with source, URL, title, body, score, and dates.
- Analysis: the workbench document with evidence, findings, and output.
- Share: a read-only, expiring client link scoped to keywords.
- Plan: the content plan (strategy, pillars, calendar), not a subscription plan.

## Brand Voice

- **Calm and evidence-led:** states what is known, what is missing, and what to do next. Does not mean vague or academic. Example: "ข้อค้นพบจาก 25 รายการใน 7 วัน".
- **Thai-first, not translated:** uses familiar business Thai and keeps English only for product terms. Does not mean informal slang everywhere. Example: "เริ่มค้นหา" rather than "Start Search Now".
- **Practical:** every screen points to an action. Does not mean pushy. Example: "เลือกหลักฐานแล้วสร้างข้อค้นพบ".
- **Transparent about limits:** names source and freshness. Does not mean apologetic. Example: "แหล่งข้อมูล: Google News · เก็บเมื่อ 27 พ.ย. 2026".

**Tone by context:**
- Support: patient, specific, no blame.
- Launch: confident, one promise, one action.
- Errors: what happened, what to do, what is safe.
- Sales: evidence and tradeoffs, no hype.
- Social: short observations with a source, not engagement bait.

**Terms we own:** TrendRail, trend-to-content console, evidence trail, workspace, share link.

**Never use (and why):** "real-time" (manual collection), "all platforms" (narrow verified coverage), "leads" (no leads module), "guaranteed" (no outcome evidence), "AI-powered" as the only claim (AI is an aid, not the product).

## Proof Points

**Metrics:** 8 Search Now sources (5 inline, 3 Playwright/worker), 7-day trash retention, 20 AI calls/workspace/day, 3 owned + 2 shared workspaces, 7 delegable permissions, 3 system roles, share expiry options 3/7/15/30 days. These are product facts, not customer outcomes.

**Customers:** No verified customer logos or case studies. Do not invent.

**Testimonials:** No verified testimonials. Do not invent.

**Value themes:**
- Faster evidence gathering: supported by the item table, filters, and manual collection flow; outcome unmeasured.
- Better content decisions: supported by findings, AI assist, and content plan; outcome unmeasured.
- Client-ready reporting: supported by share links and exports; outcome unmeasured.

## Goals

**Business goal:** Convert the invite-only v0.8 into a paid pilot with a small set of Thai SMBs or agencies, then validate willingness to pay. This is a recommendation, not an owner-confirmed goal.

**Conversion action:** Request an invite / book a walkthrough (the current product only offers "ask the owner for an invite" and a mockup link). No public signup or checkout exists.

**Current metrics:** No product analytics, no funnel, no revenue data. All acquisition, activation, retention, and revenue metrics are UNKNOWN.

## Paid Ads (optional)

**Status:** Not running. No pixel, CAPI, GTM, GA4, or ad account integration exists in the repository. Do not claim ad performance.

## Learnings

No verified marketing learnings yet. The first paid pilot and the first five customer interviews should populate this section.

## Changelog

- v1 (2026-11-27) — Initial context drafted from the repository and live login surface; all customer, pricing, and demand statements marked as hypotheses.
