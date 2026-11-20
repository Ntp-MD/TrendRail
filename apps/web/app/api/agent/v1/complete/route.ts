import { createMachineRoute } from "@/lib/agent/route-factory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Fails closed with 503 until a durable transactional completion store exists.
export const POST = createMachineRoute("complete");
