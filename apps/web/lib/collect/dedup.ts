/**
 * Dedup helpers ported from `backend/services/items.py` so the Vercel inline collector
 * deduplicates exactly like the local Python path: canonical URL, normalized title, and
 * near-duplicate title trigrams (organic sources only).
 */

/** Param-name prefixes stripped from URLs (UTM, click-ids, share junk). */
const TRACKING_KEYS = [
  "utm_",
  "fbclid",
  "gclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "ref",
  "si",
  "feature",
  "share_",
  "is_from_webapp",
  "sender_device",
  "sender_web_id",
  "oc",
];

const NEAR_DUP_THRESHOLD = 0.9;

/** Parse a URL defensively; returns null instead of throwing on junk input. */
function safeUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/** Stable identity for a link: drops tracking params, unifies share/short forms. */
export function canonicalUrl(url: string): string {
  const raw = (url ?? "").trim();
  if (!raw) return "";
  const parts = safeUrl(raw);
  if (!parts) return raw;

  let host = (parts.hostname || "").toLowerCase();
  for (const prefix of ["www.", "m."]) {
    if (host.startsWith(prefix)) host = host.slice(prefix.length);
  }
  const path = parts.pathname.replace(/\/+$/, "") || "/";
  const query = [...parts.searchParams.entries()].filter(
    ([key]) => !TRACKING_KEYS.some((prefix) => key.toLowerCase().startsWith(prefix)),
  );

  if (host === "youtu.be") {
    const vid = path.replace(/^\/+/, "").split("/")[0];
    if (vid) return `https://www.youtube.com/watch?v=${vid}`;
  }
  if (host === "youtube.com") {
    const v = parts.searchParams.get("v");
    if (v) return `https://www.youtube.com/watch?v=${v}`;
    const shorts = path.match(/\/(?:shorts|live|embed)\/([^/]+)/);
    if (shorts) return `https://www.youtube.com/watch?v=${shorts[1]}`;
  }
  if (host === "facebook.com" && path.startsWith("/ads/library")) {
    const id = parts.searchParams.get("id");
    if (id) return `https://www.facebook.com/ads/library/?id=${id}`;
  }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    const video = path.match(/\/video\/(\d+)/);
    if (video) return `https://www.tiktok.com/video/${video[1]}`;
  }

  const cleanQuery = new URLSearchParams(
    query.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  ).toString();
  const out = new URL(`https://${host || parts.host.toLowerCase()}${path}`);
  out.search = cleanQuery;
  return out.toString();
}

/** Case/punctuation/space-insensitive title used for duplicate checks. */
export function normTitle(title: string): string {
  const text = (title ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    // Keep unicode letters/numbers/underscore/space; drop punctuation like Python's [^\w\s].
    .replace(/[^\p{L}\p{N}_\s]/gu, " ");
  return text.split(/\s+/).filter(Boolean).join(" ");
}

/** Character trigrams of a normalized title (spaces removed). */
export function titleTrigrams(norm: string): Set<string> {
  const flat = norm.replace(/ /g, "");
  if (flat.length < 3) return new Set([flat]);
  const grams = new Set<string>();
  for (let i = 0; i <= flat.length - 3; i++) grams.add(flat.slice(i, i + 3));
  return grams;
}

/** Jaccard trigram near-duplicate test against a pool of prior titles. */
export function nearDup(
  norm: string,
  pool: Set<string>[],
  threshold = NEAR_DUP_THRESHOLD,
): boolean {
  if (norm.length < 20) return false;
  const grams = titleTrigrams(norm);
  for (const other of pool) {
    let inter = 0;
    for (const gram of grams) {
      if (other.has(gram)) inter++;
    }
    if (!inter) continue;
    const union = grams.size + other.size - inter;
    if (union && inter / union >= threshold) return true;
  }
  return false;
}
