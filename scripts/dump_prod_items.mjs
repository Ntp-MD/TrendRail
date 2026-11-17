// Read-only: dump prod active items to a JSON payload for fixture regeneration.
// Run: node scripts/dump_prod_items.mjs   (writes scripts/prod-snapshot.json as UTF-8)
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim();
const db = createClient(get("SUPABASE_URL"), get("SUPABASE_SERVICE_ROLE_KEY"));

const { data, error } = await db
  .from("items")
  .select("id,keyword,source,url,canonical_url,title,body,author,score,metric,views,created_at,published,channel_url")
  .is("deleted_at", null)
  .is("archived_at", null)
  .order("created_at", { ascending: false })
  .limit(3000);
if (error) throw new Error(error.message);
writeFileSync(
  new URL("./prod-snapshot.json", import.meta.url),
  JSON.stringify({ dumped_at: new Date().toISOString(), count: data.length, items: data }, null, 2),
  "utf8",
);
console.log(`wrote scripts/prod-snapshot.json count=${data.length}`);
