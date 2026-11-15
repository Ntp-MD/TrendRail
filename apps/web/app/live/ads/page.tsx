import { ItemRows } from "@/components/live/item-rows";
import { queryItems } from "@/lib/data/items-query";

export const dynamic = "force-dynamic";

export default async function AdsPage() {
  const [fb, tt] = await Promise.all([
    queryItems({ source: "fbads", pageSize: 100 }),
    queryItems({ source: "ttads", pageSize: 100 }),
  ]);
  const total = fb.total + tt.total;
  const ads = [...fb.items, ...tt.items];
  const saved = ads
    .map((item) => Date.parse(item.created_at || ""))
    .filter((value) => Number.isFinite(value));
  const latest = saved.length ? Math.max(...saved) : 0;
  const ageHours = latest ? Math.max(0, Math.round((Date.now() - latest) / 3_600_000)) : null;
  const ageLabel =
    ageHours === null
      ? "no save timestamp yet"
      : ageHours < 24
        ? `${ageHours}h ago`
        : `${Math.round(ageHours / 24)}d ago`;
  const stale = ageHours !== null && ageHours > 48;

  return (
    <section className="page active" id="page-ads">
      <h2 className="visually-hidden">Ads manager</h2>
      <div className="card">
        <div className="card-head">
          <h3>Collected ads ({total.toLocaleString("en-US")})</h3>
          <span className="chart-note">
            FB Ads {fb.total} · TikTok Ads {tt.total}
          </span>
        </div>
        {total ? (
          <p className={`ad-note${stale ? " stale" : ""}`}>
            <b>{stale ? "Ads may be stale" : "Ads are manual-only"}</b>
            {" · "}
            last saved {ageLabel}. Auto collection is off: refresh on prod with Search Now (FB Ads /
            TikTok Ads); the live view is read-only.
          </p>
        ) : null}
        <div className="tbl-scroll">
          {total ? (
            <ItemRows items={[...fb.items, ...tt.items]} />
          ) : (
            <div className="empty">No ads collected yet.</div>
          )}
        </div>
      </div>
    </section>
  );
}
