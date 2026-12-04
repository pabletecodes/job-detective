import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { GET as getOpportunity } from "@/app/api/opportunities/[id]/route";
import { POST as rerun } from "@/app/api/opportunities/[id]/runs/route";
import { GET as listOpportunities, POST as startResearch } from "@/app/api/opportunities/route";
import { GET as getProfile, PUT as saveProfile } from "@/app/api/profile/route";
import { formFromRun, pageTextNeeded, refetchIntervalFor, researchApiClient } from "./research-api-client";

// The client the pages use, answered by the real route handlers over a temporary data directory and the fake LLM.

const fixtures = resolve(import.meta.dirname, "../../test/fixtures");
const url = "https://acmepayments.example/careers/senior-backend-engineer";
const id = "acmepayments-example-careers-senior-backend-engineer";
const posting = readFileSync(join(fixtures, "job-posting.txt"), "utf8");

// A fetch that routes `/api/…` to the route handlers, as Next.js does.
const routeHandlers: typeof fetch = async (input, init) => {
  const path = String(input);
  const request = new Request(new URL(path, "http://127.0.0.1"), init);
  const params = (value: string) => ({ params: Promise.resolve({ id: decodeURIComponent(value) }) });
  const method = request.method;
  let match: RegExpMatchArray | null;
  if (path === "/api/opportunities") return method === "POST" ? startResearch(request) : listOpportunities();
  if ((match = path.match(/^\/api\/opportunities\/([^/]+)\/runs$/))) return rerun(request, params(match[1]!));
  if ((match = path.match(/^\/api\/opportunities\/([^/]+)$/))) return getOpportunity(request, params(match[1]!));
  if (path === "/api/profile") return method === "PUT" ? saveProfile(request) : getProfile();
  if (path === "/api/health") return health();
  return new Response(null, { status: 404 });
};

const api = researchApiClient(routeHandlers);

let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "ui-client-"));
  vi.stubEnv("DATA_DIR", dataDir);
  vi.stubEnv("LLM_MODEL", `fake:${join(fixtures, "llm-replies.submit-report.json")}`);
  vi.stubEnv("SEARXNG_URL", "http://127.0.0.1:9");
  vi.stubEnv("SOURCES", "");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dataDir, { recursive: true, force: true });
});

async function whenFinished() {
  for (let i = 0; i < 200; i++) {
    const opportunity = await api.getOpportunity(id);
    if (refetchIntervalFor(opportunity.runs.map((run) => run.state)) === false) return opportunity;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error("The Research Run didn't finish");
}

it("refetches about every 3 seconds only while a Research Run is Running", () => {
  expect(refetchIntervalFor(["ok", "running", null])).toBe(3_000);
  expect(refetchIntervalFor(["ok", "partial", "failed", "interrupted", null])).toBe(false);
  expect(refetchIntervalFor([])).toBe(false);
  expect(refetchIntervalFor(undefined)).toBe(false);
});

it("needs the posting's text only when the URL isn't an Ashby posting", () => {
  expect(pageTextNeeded("https://jobs.ashbyhq.com/acme/1234")).toBe(false);
  expect(pageTextNeeded(url)).toBe(true);
  expect(pageTextNeeded("not a url")).toBe(true);
});

it("points to the Profile when there is none, then saves it", async () => {
  expect(await api.getProfile()).toBeNull();
  expect(await api.startResearch({ url, pageText: posting, extraContext: "" })).toMatchObject({
    outcome: "profile-needed",
  });

  expect(await api.saveProfile("Backend engineer looking for payments roles.")).toBe(
    "Backend engineer looking for payments roles.",
  );
  expect(await api.getProfile()).toBe("Backend engineer looking for payments roles.");
  await expect(api.saveProfile("  ")).rejects.toThrow();
});

it("starts a Research Run that shows Running at the top of the list, opens a known URL, and re-runs with the same input", async () => {
  await api.saveProfile("Backend engineer looking for payments roles.");

  const started = await api.startResearch({ url, pageText: posting, extraContext: "Hiring team: Ana" });
  expect(started).toMatchObject({ outcome: "started", opportunity: { id, url } });
  const [row] = await api.listOpportunities();
  expect(row).toMatchObject({ id, state: "running" });

  const finished = await whenFinished();
  const [first] = finished.runs;
  expect(first?.state).not.toBe("running");
  expect((await api.listOpportunities())[0]?.state).toBe(first?.state);

  expect(await api.startResearch({ url, pageText: "", extraContext: "" })).toMatchObject({
    outcome: "exists",
    opportunity: { id },
  });

  const form = formFromRun(first!);
  expect(form).toEqual({ url, pageText: posting, extraContext: "Hiring team: Ana" });
  expect(await api.rerun(id, form)).toMatchObject({ outcome: "started" });
  const rerun = await whenFinished();
  expect(rerun.runs).toHaveLength(2);
  expect(formFromRun(rerun.runs[0]!)).toEqual(form);
});

it("answers not found for an unknown Opportunity, and throws the API's error message", async () => {
  await api.saveProfile("Backend engineer.");
  expect(await api.rerun("nope", { url, pageText: "", extraContext: "" })).toEqual(
    expect.objectContaining({ outcome: "not-found" }),
  );
  await expect(api.getOpportunity("nope")).rejects.toThrow("There is no such Opportunity.");
  await expect(api.startResearch({ url: "not a url", pageText: "", extraContext: "" })).rejects.toThrow();
});

it("says when web search is unreachable", async () => {
  expect(await api.searchHealth()).toMatchObject({ reachable: false, reason: expect.stringContaining("127.0.0.1:9") });
});
