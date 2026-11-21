import { getActiveJob } from "@/lib/data/jobs";
import { slimFeedbackJob } from "@/lib/job-feedback";
import { isWritable } from "@/lib/variant";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isWritable()) return Response.json({ job: null });
  try {
    return Response.json({ job: slimFeedbackJob(await getActiveJob()) });
  } catch (err) {
    return Response.json(
      { job: null, error: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    );
  }
}
