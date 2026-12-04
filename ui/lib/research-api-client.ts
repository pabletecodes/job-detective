import { ashbyPostingAt } from "../../src/core/ats/ashby.js";
import type { Opportunity, ResearchRunRef } from "@/service/data-directory";
import type { OpportunitySummary, OpportunityView, ResearchRequest } from "@/service/opportunities";
import type { SearchHealth } from "@/service/search-health";

// What the pages use to call the JSON API in `app/api/`. Takes `fetch` so a test can answer with the route handlers.

/** What the New research modal sends: the URL, and the posting's text and Extra Context as typed. */
export type ResearchForm = { url: string; pageText: string; extraContext: string };

/**
 * What came of starting a Research Run: it `started`; the URL already belongs to an Opportunity (`exists`);
 * there is no Profile yet (`profile-needed`); or the Opportunity to re-run is gone (`not-found`).
 */
export type StartAnswer =
  | { outcome: "started"; opportunity: Opportunity; run: ResearchRunRef }
  | { outcome: "exists"; opportunity: Opportunity }
  | { outcome: "profile-needed" }
  | { outcome: "not-found" };

export type ResearchApiClient = ReturnType<typeof researchApiClient>;

/** How often the pages poll while a Research Run is Running: about every 3 seconds. */
export const runningRefetchMs = 3_000;

/** The refetch interval for a page showing these Research Run states: on only while one is Running. */
export function refetchIntervalFor(states: readonly (string | null)[] | undefined): number | false {
  return states?.includes("running") ? runningRefetchMs : false;
}

/** Whether the posting's text is needed for this URL: always, unless it is an Ashby posting, which is read from Ashby. */
export function pageTextNeeded(url: string): boolean {
  try {
    return ashbyPostingAt(url) === null;
  } catch {
    return true;
  }
}

/** The New research form pre-filled from a Research Run, for Re-run. */
export function formFromRun(run: Pick<OpportunityView["runs"][number], "input" | "extraContextText">): ResearchForm {
  return { url: run.input.url, pageText: run.input.pageText ?? "", extraContext: run.extraContextText };
}

const requestOf = ({ pageText, extraContext }: ResearchForm): ResearchRequest => ({
  pageText: pageText.trim() ? pageText : undefined,
  extraContext: extraContext.trim() ? extraContext : undefined,
});

class ApiError extends Error {}

export function researchApiClient(fetchFn: typeof fetch = (...args) => fetch(...args)) {
  async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    const response = await fetchFn(`/api/${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json };
  }

  // The answer's JSON, or an Error with the API's message when it answers anything but success.
  async function ok<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { status, json } = await call(method, path, body);
    if (status >= 200 && status < 300) return json as T;
    throw new ApiError(errorOf(json) ?? `The app answered ${status}.`);
  }

  // Starting answers with an outcome on 201, 200, 404 and 409; anything else is an error.
  async function start(path: string, body: ResearchRequest & { url?: string }): Promise<StartAnswer> {
    const { status, json } = await call("POST", path, body);
    if ([200, 201, 404, 409].includes(status) && hasOutcome(json)) return json as StartAnswer;
    throw new ApiError(errorOf(json) ?? `The app answered ${status}.`);
  }

  return {
    listOpportunities: () => ok<OpportunitySummary[]>("GET", "opportunities"),
    getOpportunity: (id: string) => ok<OpportunityView>("GET", `opportunities/${encodeURIComponent(id)}`),
    startResearch: (form: ResearchForm) => start("opportunities", { url: form.url.trim(), ...requestOf(form) }),
    rerun: (opportunityId: string, form: ResearchForm) =>
      start(`opportunities/${encodeURIComponent(opportunityId)}/runs`, requestOf(form)),
    getProfile: async () => (await ok<{ profile: string | null }>("GET", "profile")).profile,
    saveProfile: async (profile: string) => (await ok<{ profile: string }>("PUT", "profile", { profile })).profile,
    searchHealth: () => ok<SearchHealth>("GET", "health"),
  };
}

const errorOf = (json: unknown): string | undefined =>
  typeof json === "object" && json !== null && "error" in json && typeof json.error === "string" ? json.error : undefined;

const hasOutcome = (json: unknown): boolean => typeof json === "object" && json !== null && "outcome" in json;

/** The client the pages use, calling this app's own JSON API. */
export const api = researchApiClient();

/** TanStack Query keys, so a page can refresh what another one shows. */
export const queryKeys = {
  opportunities: ["opportunities"] as const,
  opportunity: (id: string) => ["opportunities", id] as const,
  profile: ["profile"] as const,
  health: ["health"] as const,
};
