import type { Item } from "@/lib/types";

type Evidence = Pick<Item, "url" | "title" | "body" | "published">;

/** Only explicitly public subjects may cross the provider boundary. */
export async function checkMarketQuestion(input: {
  publicSubject: string;
  thaiMarket: boolean;
  enabled: ReadonlySet<string>;
  recentEvidence: Evidence[];
  sufficient: boolean;
  authorize: () => Promise<void>;
  search: (source: "web" | "gnews", query: string) => Promise<Evidence[]>;
}) {
  await input.authorize();
  const evidence = [...input.recentEvidence];
  const attempts: { source: string; outcome: "found" | "empty" | "failed" }[] = [];
  const query = input.publicSubject.trim();
  if (!input.sufficient && query && query.length <= 256) {
    for (const source of ["web", "gnews"] as const) {
      if (!input.enabled.has(source) || (source === "gnews" && !input.thaiMarket)) continue;
      await input.authorize();
      try {
        const rows = await input.search(source, query);
        attempts.push({ source, outcome: rows.length ? "found" : "empty" });
        evidence.push(...rows);
        if (rows.length) break;
      } catch {
        attempts.push({ source, outcome: "failed" });
      }
    }
  }
  await input.authorize();
  return { evidence, attempts };
}

export function marketEvidence(products: string, audience: string, items: Evidence[]) {
  const segmenter = new Intl.Segmenter("th", { granularity: "word" });
  const terms = [
    ...new Set(
      [products, audience].flatMap((field) =>
        Array.from(segmenter.segment(field.toLowerCase()))
          .filter((part) => part.isWordLike && part.segment.length >= 2)
          .map((part) => part.segment),
      ),
    ),
  ];
  const seen = new Set<string>();
  return items
    .flatMap((item) => {
      let url: URL;
      try {
        url = new URL(item.url);
      } catch {
        return [];
      }
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return [];
      for (const key of [...url.searchParams.keys()]) {
        if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
      }
      const text = `${item.title} ${item.body}`.toLowerCase();
      const matches = terms.filter((word) => text.includes(word));
      const identity = JSON.stringify([url.href, item.title, item.body, item.published]);
      if (!matches.length || seen.has(identity)) return [];
      seen.add(identity);
      return [{ ...item, matches }];
    })
    .sort((a, b) => b.matches.length - a.matches.length)
    .slice(0, 6);
}
