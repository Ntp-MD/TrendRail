/** Research windows use the collection timestamp. Carry it alongside the display
 * range so older publications collected recently remain visible on the items page. */
export function researchItemsHref(
  scope: URLSearchParams,
  filters: Record<string, string> = {},
  now = Date.now(),
) {
  const params = new URLSearchParams(scope);
  const days = Number(params.get("days"));
  const since = new Date(now - days * 86_400_000);
  if (days > 0 && Number.isFinite(since.getTime())) params.set("savedSince", since.toISOString());
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return `/live/items${params.size ? `?${params}` : ""}`;
}
