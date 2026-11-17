import "server-only";

import { listProfiles } from "@/lib/data/live";
import type { Profile } from "@/lib/types";
import { appVariant, isWritable } from "@/lib/variant";

export type ScopeInput = {
  keyword?: string;
  q?: string;
  profile?: string;
  days?: string;
};

export type Scope = {
  /** Exact keyword filter. */
  keyword: string;
  /** Free-text search (Items only). */
  q: string;
  days: number;
  profile: Profile | null;
  profiles: Profile[];
  /** Profile keyword set used when no single keyword is selected. */
  keywords: string[];
  params: URLSearchParams;
  query: string;
  label: string;
  rangeLabel: string;
};

const RANGE_LABELS: Record<number, string> = { 7: "7 วัน", 30: "30 วัน", 0: "ทั้งหมด" };

/** One URL-persisted scope shared by the research pages. */
export async function resolveScope(input: ScopeInput): Promise<Scope> {
  let profiles: Profile[] = [];
  if (isWritable() || appVariant() === "mockup") {
    try {
      profiles = await listProfiles();
    } catch {
      // Profiles are optional: keyword-only scope still works.
    }
  }
  const profile =
    profiles.find((row) => String(row.id) === input.profile || row.name === input.profile) ?? null;
  const keyword = (input.keyword ?? "").trim();
  const q = (input.q ?? "").trim();
  const days = Math.max(0, Number(input.days) || 0);
  const keywords = keyword ? [] : (profile?.keywords ?? []);

  const params = new URLSearchParams();
  if (keyword) params.set("keyword", keyword);
  if (q) params.set("q", q);
  if (days) params.set("days", String(days));
  if (profile) params.set("profile", String(profile.id ?? profile.name));
  const query = params.size ? `?${params}` : "";

  return {
    keyword,
    q,
    days,
    profile,
    profiles,
    keywords,
    params,
    query,
    label: keyword || profile?.name || "ทุกคีย์เวิร์ด",
    rangeLabel: RANGE_LABELS[days] ?? "ทั้งหมด",
  };
}
