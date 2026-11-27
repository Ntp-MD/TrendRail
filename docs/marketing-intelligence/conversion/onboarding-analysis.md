# Onboarding Analysis

**Current state:** A get-started checklist, empty states, a source picker, and a mockup. No activation event or onboarding email.

## First-run path

1. Login → workspace selected (or none).
2. Dashboard: overview, get-started, Search Now.
3. Search Now: keyword/profile, sources, freshness, run.
4. Job progress → items.
5. Items → analysis → plan → share.

## What helps

- The get-started checklist gives a sequence.
- Empty states explain what to do next.
- The mockup gives a safe preview.
- The default source is YouTube (one source; low setup).
- Progress overlay and toast reduce uncertainty during collection.
- Thai copy is familiar to the target team.

## What is missing

- No explicit activation definition or first-value moment in the product.
- No guided "first collection" wizard; the user must understand sources, profiles, and freshness.
- No explanation of source reliability or what "worker/session" means for TikTok/FB ads.
- No sample workspace for a new user; the mockup is separate.
- No email welcome, reminder, or "your first share" nudge.
- No time-to-value measurement.
- No role-based onboarding (owner vs editor vs viewer).

## Recommended activation

**Primary activation:** first collection completed.
**Quality bar:** first analysis saved with at least 3 selected evidence items.
**Wow moment:** first client share viewed.

Use a 7-day window for activation. Do not count a login or a page view.

## Onboarding sequence (proposed)

1. **Welcome:** one screen: "เลือกคำที่จะค้นหา" + 3 example keywords from the business profile.
2. **First collection:** pre-select 2 sources (Google News + YouTube) and 7 days; explain the tradeoff.
3. **First evidence:** open the top item; show source/date; mark as read.
4. **First finding:** select 3 items; write one sentence; show the business action field.
5. **First share:** create a 7-day read-only link; show the client view.
6. **Follow-up:** after 24h, a short email or in-app note: "run this again next month."

## Friction to remove

- Make the source picker explain inline vs worker in plain Thai.
- Default to a representative source set; do not start with all sources.
- Pre-fill a keyword from the business profile or the first workspace name.
- Put "สร้างลิงก์แชร์" next to a saved analysis, not buried in settings.
- Show a sample item if a source returns nothing, with a clear "sample" label.

## Measurement

- First collection within 24h/7d.
- Time from login to first collection.
- First analysis within 7d.
- First share within 30d.
- Support questions per step.

## What not to do

- Do not auto-run a collection without consent.
- Do not hide the manual nature; users must know they started it.
- Do not claim "real-time insights" in onboarding.
- Do not add a long product tour before the first value.
