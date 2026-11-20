import { createMachineRoute } from "@/lib/agent/route-factory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Device-reported per-source readiness; workspace-wide connections stay untouched.
export const POST = createMachineRoute("sourceReady");
