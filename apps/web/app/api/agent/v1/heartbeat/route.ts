import { createMachineRoute } from "@/lib/agent/route-factory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = createMachineRoute("heartbeat");
