import { rerun } from "@/service/opportunities";
import { bodyOf, ResearchRequestBody, respond, startResponse } from "../../../respond";

// Re-runs an Opportunity with the current Profile and new page text and Extra Context.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return respond(async ({ dataDir, env }) => {
    const body = await bodyOf(request, ResearchRequestBody);
    return startResponse(await rerun(dataDir, env, (await params).id, body));
  });
}
