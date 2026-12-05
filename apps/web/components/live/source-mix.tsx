import Link from "next/link";
import { sourceLabel } from "@/lib/data/sources";
import type { Lang } from "@/lib/i18n";
import type { Item } from "@/lib/types";

export function sourcesOnPage(items: Item[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.source, (counts.get(item.source) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function SourceMix({
  title,
  counts,
  lang,
  sourceHref,
  compare = false,
}: {
  title: string;
  counts: [string, number][];
  lang: Lang;
  sourceHref?: (source: string) => string;
  compare?: boolean;
}) {
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  if (!total) return null;
  const number = new Intl.NumberFormat(lang);
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  return (
    <section
      className={compare ? "source-mix source-mix-compare" : "source-mix"}
      aria-label={title}
    >
      <div className="mix-reading">
        <h3>{title}</h3>
        <strong>{number.format(total)}</strong>
      </div>
      <div className="mix-breakdown">
        {!compare && (
          <div className="mix-band" aria-hidden="true">
            {counts
              .filter(([, count]) => count > 0)
              .map(([source, count]) => (
                <i key={source} data-source={source} style={{ flexGrow: count }} />
              ))}
          </div>
        )}
        <ul className="mix-key">
          {counts.map(([source, count]) => {
            const share = count / total;
            const content = (
              <>
                {!compare && <i aria-hidden="true" data-source={source} />}
                <span>{sourceLabel(source)}</span>
                <b>{number.format(count)}</b>
                <small>{percent.format(share)}</small>
                {compare && (
                  <span className="mix-channel-track" aria-hidden="true">
                    <i data-source={source} style={{ inlineSize: `${share * 100}%` }} />
                  </span>
                )}
              </>
            );
            return (
              <li key={source}>
                {sourceHref ? (
                  <Link prefetch={false} href={sourceHref(source)}>
                    {content}
                  </Link>
                ) : (
                  <span>{content}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
