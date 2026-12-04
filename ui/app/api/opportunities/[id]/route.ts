import { getOpportunity } from "@/service/opportunities";
import { respond } from "../../respond";

// One Opportunity with all its Research Runs, newest first, and their Research Results.
export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return respond(async ({ dataDir }) => {
    const opportunity = await getOpportunity(dataDir, (await params).id);
    if (opportunity === null) return Response.json({ error: "There is no such Opportunity." }, { status: 404 });
    return Response.json(opportunity);
  });
}
