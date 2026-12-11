import Link from "next/link";
import { tr } from "@/lib/i18n";

export type MarketView = "items" | "terms";

/**
 * Accessible segmented switcher between the unified market views:
 * signal list (`/live/items`, default) and top terms (`?view=terms`).
 * Preserves the research scope (`keyword`, `profile`, `days`, `term`).
 */
export function MarketViewSwitcher({
  lang,
  current,
  keyword = "",
  profile = "",
  days = "",
  term = "",
}: {
  lang: "th" | "en";
  current: MarketView;
  keyword?: string;
  profile?: string;
  days?: string | number;
  term?: string;
}) {
  const preserved = new URLSearchParams();
  if (keyword) preserved.set("keyword", keyword);
  if (profile) preserved.set("profile", profile);
  if (days !== "" && days !== 0) preserved.set("days", String(days));
  if (term) preserved.set("term", term);

  const itemsParams = new URLSearchParams(preserved);
  itemsParams.set("view", "items");
  const termsParams = new URLSearchParams(preserved);
  termsParams.set("view", "terms");

  const itemsActive = current === "items";
  const termsActive = current === "terms";

  return (
    <nav className="tbl-tabs" aria-label={tr(lang, "มุมมองตลาด")}>
      <Link
        href={`/live/items?${itemsParams}`}
        className={itemsActive ? "active" : undefined}
        aria-current={itemsActive ? "true" : undefined}
      >
        {tr(lang, "รายการสัญญาณ")}
      </Link>
      <Link
        href={`/live/items?${termsParams}`}
        className={termsActive ? "active" : undefined}
        aria-current={termsActive ? "true" : undefined}
      >
        {tr(lang, "คำยอดนิยม")}
      </Link>
    </nav>
  );
}
