import { MarketViewSwitcher } from "@/components/live/market-view-switcher";
import { loadTopTermsData, TopTermsPanel } from "@/components/live/top-terms-panel";

export const dynamic = "force-dynamic";

/**
 * `/live/terms` — compatibility route for the unified market hub.
 * Renders the shared Top Terms panel plus the view switcher back to the
 * signal list at `/live/items`.
 */
export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    keyword?: string;
    profile?: string;
    days?: string;
    term?: string;
  }>;
}) {
  const sp = await searchParams;
  const loaded = await loadTopTermsData(sp);

  return (
    <section className="page active" id="page-terms">
      <MarketViewSwitcher
        lang={loaded.lang}
        current="terms"
        keyword={sp.keyword ?? sp.q ?? ""}
        profile={sp.profile ?? ""}
        days={sp.days ?? ""}
        term={sp.term ?? ""}
      />
      <TopTermsPanel {...loaded} />
    </section>
  );
}
