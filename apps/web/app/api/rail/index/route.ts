import { timingSafeEqual } from "node:crypto";
import { processRailIndexBatch, RAIL_INDEX_BATCH_LIMIT } from "@/lib/rail/index-worker";
import { appVariant } from "@/lib/variant-core";

export const maxDuration = 60;

function authorized(request: Request): boolean {
  const expected = process.env.RAIL_INDEX_SECRET?.trim();
  const provided = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || !provided) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(provided);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  if (appVariant() !== "prod" || !authorized(request)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  try {
    const result = await processRailIndexBatch(RAIL_INDEX_BATCH_LIMIT);
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "index_batch_failed" }, { status: 500 });
  }
}
