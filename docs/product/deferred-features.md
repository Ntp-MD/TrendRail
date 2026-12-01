# Deferred features

See the [Rail knowledge rollout runbook](../rail-knowledge-rollout.md) for current modes, private-read eligibility, feature flags, and search approval.

## Raily

- **Internal document retrieval.** Raily does not search private workspace documents as answer sources.
- **Cross-chat memory evidence.** Stored workspace memory is not used as evidence in Raily answers across conversations.

Revisit these capabilities when the owner approves a specific question and source contract.

## Collection coverage

- **Browser-only collection.** TikTok, Facebook Ads, TikTok Ads, and other browser-session paths
  stay out of hosted Search Now. Revisit each channel when a supported source can run on Vercel
  and Supabase and produce useful workspace-scoped results there.
- **Reliable YouTube view coverage.** Hosted refresh preserves the saved count when a public page
  is unreadable. The production check reached that fallback. Revisit full coverage when a
  supported YouTube data path consistently returns counts on Vercel.
- **Cross-device read state and notifications.** The delivered price checks expose results on
  Overview. Revisit read-state synchronization and alerts after a product decision.
