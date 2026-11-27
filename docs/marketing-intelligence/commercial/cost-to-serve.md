# Cost to Serve

**Status:** Model with missing inputs. No provider bills or usage records were available. Prices below are reference assumptions to verify, not actual costs.

## Cost drivers

- **Vercel hosting/functions:** plan fee + function invocations/duration + bandwidth. Reference: Vercel Pro is publicly listed around US$20/user/month plus usage; verify the current plan and usage.
- **Supabase:** plan fee + database compute/storage + bandwidth + auth MAU + storage. Reference: Supabase Pro is publicly listed around US$25/month plus usage; verify.
- **Gemini API:** per input/output token; 20 calls/day/workspace cap. The current model is Gemini 3.1 Flash Lite (`lib/ai/provider.ts`); price per 1M tokens must be pulled from the current price sheet. Missing.
- **Agent Reach/Exa web search:** per search/result; contract pricing missing. A signed private function mediates access.
- **Playwright worker:** runs on the owner's machine; no cloud bill, but hardware, electricity, session maintenance, and support time are real costs.
- **Storage:** thumbnails and items; the `workspace_usage` RPC estimates bytes. Cost is small at pilot volume but grows with images/ads.
- **Email:** Supabase auth emails; marketing email tool not selected. Missing.
- **Payments (future):** Thai gateway/Stripe fees; not selected. Missing.
- **Support:** founder time per pilot; the largest hidden cost at low volume.
- **Legal/compliance:** terms, privacy, PDPA review, ad-source terms. Missing.

## Per-workspace monthly model

Formula:

`cost = hosting_allocation + supabase_allocation + ai_cost + web_search_cost + storage_cost + support_cost + payment_fee`

Where:

- `hosting_allocation` = plan + usage ÷ active workspaces.
- `supabase_allocation` = plan + usage ÷ active workspaces.
- `ai_cost` = calls × avg input tokens × input price + calls × avg output tokens × output price.
- `web_search_cost` = searches × price per search.
- `storage_cost` = GB × storage price.
- `support_cost` = support minutes × loaded hourly rate.
- `payment_fee` = revenue × fee % + fixed fee.

## Scenario inputs (assumptions, not facts)

- 20 AI calls/day × 30 = 600 calls/workspace/month (cap; actual likely lower).
- 10 web searches/workspace/month (hypothesis).
- 50 MB storage/workspace/month (hypothesis).
- 30 minutes of support/workspace/month in the first 3 months (hypothesis).
- Hosting/Supabase fixed costs divided across 20-100 workspaces.

## What is missing

- Actual Vercel/Supabase invoices and usage.
- Gemini token counts and price sheet.
- Exa/Agent Reach contract.
- Storage per workspace from production.
- Support time logs.
- Payment provider fees.
- Legal/compliance cost.

## Conclusion

At a ฿990-2,990 price, infrastructure is unlikely to be the constraint at pilot volume; support and founder time are. Do not claim a gross margin until the bills and token counts are collected. Use the formula above with real numbers after the first month.

## Guardrail

Do not present reference prices as actual costs. Label every number as ASSUMPTION or VERIFIED and date it.
