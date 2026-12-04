# Raily v1

A business owner opening TrendRail in the morning should learn what changed for their business since the last check, see where that information came from, and decide what to do about it. A quiet morning is a valid result. A broken source is a different result.

## The first morning and the next

The owner enters a business URL or describes their offer, buyers, price range and market. They confirm competitors and topics to exclude. Raily builds a dated baseline. On later mornings, each new or updated finding explains why it matters to those buyers, how strong the evidence is, what would change the interpretation, and the trade-off in acting now. Conflicting prices stay attached to their original dates, channels and offer terms.

The daily dashboard belongs to the scan. An owner can ask a hypothetical question in chat and choose which idea to pin. Opening yesterday’s brief while the worker is offline should show the observation time and the option to queue another check.

## Available in the local daily monitor

The onboarding and scheduled scans record coverage for Google News and YouTube. An empty response triggers a control search. Control articles never enter the business brief. A receipt lists the outcome for each source, including failures after the result limit has been reached. An empty run creates no action items.

The scheduled monitor compares observations with the previous seven days of workspace briefs. It suppresses identical text and tracked copies of a known URL, and labels changed text at a known URL as updated. It preserves the latest observation so a price reversal can be detected. Historical briefs contribute only the highlights they retained. A text change still needs human or semantic review to establish business significance.

Daily synthesis checks the headline citation against the URLs supplied to the model. Every generated suggestion and task must cite at least one of those URLs. Owners can open the evidence beside each action. The source name and date come from the collected record. If a citation is missing or unsupported, the monitor uses the original collected headline, summary and a linked review task. Verifying that the publisher supports every factual claim is a separate release check.

## Remaining release work

1. Let the owner edit `excluded_topics` in the Search profiles UI with the v1 count caps, and render a filter drawer with per-item reasons plus one-click rescue. The synthesis gate already drops matching signals and logs them in `evidenceGaps`.
2. Separate system-generated radar entries and owner-pinned directions. Exercise both chat surfaces with a hypothetical question and confirm that the dashboard does not change until the owner chooses an action.
3. Run the heavy collectors on an outbound-only worker. Reuse existing queue and worker code where it meets the lease, heartbeat and retry contracts. Show the last successful check during an outage. Record source health across runs, enforce per-workspace daily limits, and isolate each workspace's authenticated sources.
4. Connect official competitor pages, feeds and owner-supplied evidence. Add material-change checks, embedding-based cross-language story grouping (same-language near-reprints already collapse), and dated conflict reporting. Keep an auditable relationship between each recommendation and its underlying observations.
5. Run the five reference cases and the real-business trial below. Keep public demo data separate from private business credentials pending the owner's production access decision.

## Release evidence

The five reference cases cover excluded audiences, fabricated values or citations, failed collection mistaken for a quiet day, syndicated stories, and hypothetical advice that promises leads. Record actual outputs and fixture inputs for each.

The real-business trial runs for three to five consecutive days with one or two consenting businesses. Time the first baseline (target under five minutes), open every citation and verify the claim it supports (100%), have the owner rate relevance (at least 85%), and compare subsequent days for unchanged repeats (zero). Also record unsupported promises and advice without a concrete direction (zero). A local test with example data cannot establish these numbers.

## The owner's five design references

- [System flow diagrams](https://share.gemini.google/YZtRKtVsnhnR)
- [Module architecture](https://share.gemini.google/ODaRpo5WOhiV)
- [Technical and functional specification](https://share.gemini.google/6Bn4gCOCJTRs)
- [Prompt, output contract and evaluation cases](https://share.gemini.google/LKsk7dtXjNfZ)
- [Implementation plan and ship runbook](https://share.gemini.google/yY13ZNCZlVhw)
