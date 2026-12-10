import { z } from "zod";
import type { StartOutcome } from "@/service/opportunities";
import { SettingsError, type UiSettings, uiSettings } from "@/service/settings";

// What the route handlers share: reading the settings, parsing request bodies and shaping responses.

class BadRequest extends Error {}

// Runs a route handler with the settings. A bad request answers 400; a missing setting or anything
// else that goes wrong answers 500. Every error answers `{ error }` with a message for the job seeker.
export async function respond(handle: (settings: UiSettings) => Promise<Response>): Promise<Response> {
  try {
    return await handle(await uiSettings());
  } catch (error) {
    const status = error instanceof BadRequest ? 400 : 500;
    if (status === 500 && !(error instanceof SettingsError)) console.error(error);
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status });
  }
}

// The request's JSON body, checked against `schema`.
export async function bodyOf<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new BadRequest("The request body is not JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequest(z.prettifyError(parsed.error));
  return parsed.data;
}

export const ResearchRequestBody = z.object({
  pageText: z.string().optional(),
  extraContext: z.string().optional(),
});

// Starting a Research Run answers with what happened: `started` (201) with the Opportunity and the new
// Research Run, `exists` (200) with the Opportunity the URL already belongs to, `profile-needed` (409)
// or `not-found` (404).
export function startResponse(outcome: StartOutcome): Response {
  switch (outcome.outcome) {
    case "started":
      return Response.json({ outcome: "started", opportunity: outcome.opportunity, run: outcome.run }, { status: 201 });
    case "exists":
      return Response.json(outcome);
    case "profile-needed":
      return Response.json(
        { outcome: "profile-needed", error: "Write your Profile before starting a Research Run." },
        { status: 409 },
      );
    case "not-found":
      return Response.json({ outcome: "not-found", error: "There is no such Opportunity." }, { status: 404 });
  }
}
