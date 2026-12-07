import { getJob, getQueueActivity } from "@/lib/data/jobs";
import { slimFeedbackJob } from "@/lib/job-feedback";
import { isWritable } from "@/lib/variant";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isWritable()) {
    return Response.json(
      { error: "read_only" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return Response.json(
      { error: "invalid_job_id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const [data, activity] = await Promise.all([getJob(Number(id)), getQueueActivity()]);
    return Response.json(
      { ...data, job: slimFeedbackJob(data.job), activity },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error("Failed to load job", id, err);
    return Response.json(
      { error: "job_unavailable" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
