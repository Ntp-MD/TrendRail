import { loadDiscoveryDocs } from "../../../project-discovery/docs";

export const dynamic = "force-static";

export function GET() {
  return Response.json(
    { docs: loadDiscoveryDocs() },
    {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    },
  );
}
