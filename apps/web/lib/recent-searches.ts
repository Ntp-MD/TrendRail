/**
 * Client-side recents for the Overview Search Now form. Stored in localStorage so
 * the list survives reloads; nothing here touches the server.
 */

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type RecentSearch = { keyword: string; at: string };

const STORAGE_KEY = "trendrail-recent-searches";
const MAX_RECENTS = 10;

function browserStorage(): StorageLike | null {
  try {
    return (globalThis as { localStorage?: StorageLike }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function readRecentSearches(store: StorageLike | null = browserStorage()): RecentSearch[] {
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (row): row is RecentSearch =>
          typeof row === "object" &&
          row !== null &&
          typeof (row as { keyword?: unknown }).keyword === "string" &&
          (row as { keyword: string }).keyword.trim().length > 0 &&
          typeof (row as { at?: unknown }).at === "string" &&
          Boolean(Date.parse((row as { at: string }).at)),
      )
      .map((row) => ({ keyword: row.keyword.trim(), at: row.at }))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export function recordRecentSearch(
  keyword: string,
  store: StorageLike | null = browserStorage(),
): RecentSearch[] {
  const trimmed = keyword.trim();
  const read = readRecentSearches(store);
  if (!trimmed) return read;
  const next = [
    { keyword: trimmed, at: new Date().toISOString() },
    ...read.filter((row) => row.keyword !== trimmed),
  ].slice(0, MAX_RECENTS);
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage may be full or blocked; recents are best effort.
  }
  return next;
}

export function formatRecentAge(at: string, now: number = Date.now()): string {
  const diffMs = now - (Date.parse(at) || 0);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "1 นาที";
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม.`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} วัน`;
  return `${Math.ceil(days / 30)} เดือน`;
}
