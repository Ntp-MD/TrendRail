/** Rebuild a local list URL from filter parameters supplied to the editor. */
export function itemReturnHref(id: string, view: string): string {
  const query = new URLSearchParams(view).toString();
  return `/live/items${query ? `?${query}` : ""}#item-${encodeURIComponent(id)}`;
}
