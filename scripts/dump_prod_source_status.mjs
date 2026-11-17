// Read-only: dump source_status + collector_state to align Sources-page fixtures.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim();
const db = createClient(get("SUPABASE_URL"), get("SUPABASE_SERVICE_ROLE_KEY"));

const { data: status } = await db.from("source_status")
  .select("source,ok,error,checked_at,count").order("source");
console.log("SOURCE_STATUS", JSON.stringify(status));

const { data: cs } = await db.from("collector_state").select("connector_id,counters");
console.log("COLLECTOR_STATE", JSON.stringify(cs));
