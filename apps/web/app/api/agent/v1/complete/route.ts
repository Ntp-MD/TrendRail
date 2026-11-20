import { createMachineRoute } from "@/lib/agent/route-factory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Durable, fenced completion through one Postgres transaction.
export const POST = createMachineRoute("complete");
