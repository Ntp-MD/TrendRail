import "server-only";

import { supabaseAdmin } from "@/lib/supabase/server";

export const REFRESH_VIEW_LIMIT = 12;
const concurrentReads = 4;
const maxPageBytes = 4 * 1024 * 1024;
const validVideoId = /^[A-Za-z0-9_-]{11}$/;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

type RefreshItem = {
  id: string;
  url: string;
  views: number | null;
  score: number;
  metric: string | null;
  updated_at: string;
};

export type ViewRefreshResult = {
  updated: number;
  unchanged: number;
  unavailable: number;
};

export function youtubeVideoId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password) {
    return null;
  }

  const path = url.pathname.split("/");
  let id: string | undefined;
  if (url.hostname === "youtu.be" && path.length === 2) {
    id = path[1];
  } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
    const ids = url.searchParams.getAll("v");
    if (url.pathname === "/watch" && ids.length === 1) id = ids[0];
    if (path.length === 3 && ["shorts", "live", "embed"].includes(path[1])) id = path[2];
  }
  return id && validVideoId.test(id) ? id : null;
}

function parseViewCount(html: string, id: string): number | null {
  const script = html.match(
    /(?:^|[>;])\s*(?:var\s+)?ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script\s*>/,
  );
  if (!script) return null;
  try {
    const { playabilityStatus, videoDetails } = JSON.parse(script[1]);
    const raw = videoDetails?.viewCount;
    if (
      playabilityStatus?.status !== "OK" ||
      videoDetails?.videoId !== id ||
      typeof raw !== "string" ||
      !/^\d+$/.test(raw)
    ) {
      return null;
    }
    const count = Number(raw);
    return Number.isSafeInteger(count) ? count : null;
  } catch {
    return null;
  }
}

async function readYoutubeViews(id: string, signal: AbortSignal): Promise<number | null> {
  if (signal.aborted) return null;
  try {
    const url = new URL("https://www.youtube.com/watch");
    url.searchParams.set("v", id);
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal,
      headers: { "Accept-Language": "en-US,en;q=0.9" },
    });
    if (
      !response.ok ||
      !response.body ||
      !/^text\/html(?:;|$)/i.test(response.headers.get("content-type") ?? "") ||
      Number(response.headers.get("content-length")) > maxPageBytes
    ) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = "";
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return parseViewCount(html + decoder.decode(), id);
      bytes += value.byteLength;
      if (bytes > maxPageBytes) {
        await reader.cancel();
        return null;
      }
      html += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
}

export async function refreshYoutubeViews(
  workspaceId: string,
  ids: string[],
): Promise<ViewRefreshResult> {
  const selected = [...new Set(ids)];
  const result = { updated: 0, unchanged: 0, unavailable: selected.length };
  if (
    !workspaceId ||
    selected.length > REFRESH_VIEW_LIMIT ||
    selected.some((id) => !uuid.test(id))
  ) {
    throw new Error("Invalid view refresh scope");
  }
  if (!selected.length) return result;

  const db = supabaseAdmin();
  const { data, error } = await db
    .from("items")
    .select("id,url,views,score,metric,updated_at")
    .eq("workspace_id", workspaceId)
    .eq("source", "youtube")
    .is("deleted_at", null)
    .is("archived_at", null)
    .in("id", selected)
    .abortSignal(AbortSignal.timeout(3_000));
  if (error) throw error;

  const rows = (data ?? []) as RefreshItem[];
  const byItem = new Map(rows.map((item) => [item.id, youtubeVideoId(item.url)]));
  const videoIds = [...new Set([...byItem.values()].filter((id) => id !== null))];
  const counts = new Map<string, number | null>();
  const signal = AbortSignal.timeout(8_000);

  for (let cursor = 0; cursor < videoIds.length; cursor += concurrentReads) {
    await Promise.all(
      videoIds.slice(cursor, cursor + concurrentReads).map(async (id) => {
        counts.set(id, await readYoutubeViews(id, signal));
      }),
    );
  }

  const writeSignal = AbortSignal.timeout(3_000);
  await Promise.all(
    rows.map(async (item) => {
      const id = byItem.get(item.id);
      const views = id ? counts.get(id) : null;
      if (views == null) return;
      if (item.views === views && item.score === views && item.metric === "views") {
        result.unchanged++;
        result.unavailable--;
        return;
      }
      try {
        const { data: updated, error: writeError } = await db
          .from("items")
          .update({ views, score: views, metric: "views" })
          .eq("id", item.id)
          .eq("workspace_id", workspaceId)
          .eq("source", "youtube")
          .eq("updated_at", item.updated_at)
          .is("deleted_at", null)
          .is("archived_at", null)
          .select("id")
          .abortSignal(writeSignal)
          .maybeSingle();
        if (!writeError && updated) {
          result.updated++;
          result.unavailable--;
        }
      } catch {
        // Keep the saved metric when an individual write cannot finish.
      }
    }),
  );
  return result;
}
