import { z } from "zod";
import { listOpportunities, startResearch } from "@/service/opportunities";
import { bodyOf, ResearchRequestBody, respond, startResponse } from "../respond";

// Every Opportunity, newest first, with its latest Research Run's state, company, role and date.
export function GET(): Promise<Response> {
  return respond(async ({ dataDir }) => Response.json(await listOpportunities(dataDir)));
}

const StartBody = ResearchRequestBody.extend({ url: z.url() });

// Starts a Research Run of a Job Posting URL. It runs on after the response.
export function POST(request: Request): Promise<Response> {
  return respond(async ({ dataDir, env }) => {
    const body = await bodyOf(request, StartBody);
    return startResponse(await startResearch(dataDir, env, body));
  });
}
