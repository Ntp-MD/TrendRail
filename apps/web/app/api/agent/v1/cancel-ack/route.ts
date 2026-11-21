import { createMachineRoute } from "@/lib/agent/route-factory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The agent confirms it stopped after a cancellation request; the job becomes terminal.
export const POST = createMachineRoute("cancelAck");
