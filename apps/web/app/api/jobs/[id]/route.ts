import { getJob } from "@/lib/data/jobs";
import { slimFeedbackJob } from "@/lib/job-feedback";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const data = await getJob(Number(id));
    return Response.json({ ...data, job: slimFeedbackJob(data.job) });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    );
  }
}
