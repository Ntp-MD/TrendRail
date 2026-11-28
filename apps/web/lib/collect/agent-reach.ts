import "server-only";

import { createHmac } from "node:crypto";
import type { CollectedItem } from "./sources";

// The private Python function is served by Vercel alongside the Next application.
// In local prod dev, `scripts/dev.mjs` runs `apps/web/api/reach_youtube.py` on loopback
// and passes `REACH_YOUTUBE_LOCAL_URL` (ignored when deployed on Vercel).
function reachYoutubeEndpoint(): string {
  if (!process.env.VERCEL && process.env.REACH_YOUTUBE_LOCAL_URL) {
    let parsed: URL;
    try {
      parsed = new URL(process.env.REACH_YOUTUBE_LOCAL_URL);
    } catch {
      throw new Error("Invalid local function URL");
    }
    if (
      parsed.protocol !== "http:" ||
      (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") ||
      parsed.pathname !== "/api/reach_youtube" ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("Invalid local function URL");
    }
    return parsed.toString();
  }
  const host =
    process.env.VERCEL_ENV === "preview"
      ? process.env.VERCEL_URL
      : (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "trendrail.vercel.app");
  if (!host || !/^[a-z0-9.-]+$/i.test(host)) throw new Error("Invalid function host");
  return `https://${host}/api/reach_youtube`;
}

async function signedReachPost(
  channel: "youtube" | "web",
  keyword: string,
  timeoutMs = 35_000,
  externalSignal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Agent Reach signing key unavailable");
  const endpoint = reachYoutubeEndpoint();
  const body = JSON.stringify({ keyword });
  const stamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac("sha256", key)
    .update(`${channel}-search:${stamp}:${body}`)
    .digest("hex");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Reach-Time": stamp,
    "X-Reach-Signature": signature,
  };
  if (channel === "web") headers["X-Reach-Channel"] = "web";
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body,
    redirect: "error",
    cache: "no-store",
    signal: externalSignal
      ? AbortSignal.any([externalSignal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Agent Reach HTTP ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

export async function collectReachYoutube(keyword: string) {
  const { videos } = await signedReachPost("youtube", keyword);
  if (!Array.isArray(videos)) throw new Error("Invalid Agent Reach response");
  const items: CollectedItem[] = videos.map((video) => {
    if (
      typeof video?.id !== "string" ||
      !/^[\w-]{11}$/.test(video.id) ||
      typeof video.title !== "string" ||
      !video.title.trim()
    )
      throw new Error("Invalid Agent Reach video");
    const views = Number.isSafeInteger(video.views) && video.views >= 0 ? video.views : null;
    return {
      url: `https://www.youtube.com/watch?v=${video.id}`,
      title: video.title,
      source: "youtube",
      keyword,
      author: typeof video.author === "string" ? video.author : "",
      body: typeof video.body === "string" ? video.body : "",
      channel_url: "",
      score: views ?? 0,
      views,
      metric: views === null ? "none" : "views",
      created: "",
      published: "",
      created_at: new Date().toISOString(),
      asset: null,
    };
  });
  return { items, errors: [] };
}

export async function collectReachWeb(keyword: string, timeoutMs = 35_000, signal?: AbortSignal) {
  const { items: rawItems } = await signedReachPost("web", keyword, timeoutMs, signal);
  if (!Array.isArray(rawItems)) throw new Error("Invalid Agent Reach response");
  const now = new Date().toISOString();
  const items: CollectedItem[] = rawItems.map((entry) => {
    if (typeof entry?.url !== "string" || typeof entry?.title !== "string" || !entry.title.trim()) {
      throw new Error("Invalid Agent Reach web item");
    }
    let parsed: URL;
    try {
      parsed = new URL(entry.url);
    } catch {
      throw new Error("Invalid Agent Reach web URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Invalid Agent Reach web URL");
    }
    const published =
      typeof entry.published === "string" &&
      entry.published.trim() &&
      !Number.isNaN(Date.parse(entry.published))
        ? new Date(entry.published).toISOString()
        : "";
    return {
      url: parsed.toString(),
      title: entry.title.trim(),
      source: "web",
      keyword,
      author:
        typeof entry.author === "string" && entry.author.trim()
          ? entry.author.trim()
          : parsed.hostname,
      body: typeof entry.body === "string" ? entry.body : "",
      channel_url: parsed.origin,
      score: 0,
      views: null,
      metric: "none",
      created: "",
      published,
      created_at: now,
      asset: null,
    };
  });
  return { items, errors: [] };
}
