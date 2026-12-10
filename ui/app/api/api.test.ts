import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as health } from "./health/route";
import { GET as getOpportunity } from "./opportunities/[id]/route";
import { POST as rerun } from "./opportunities/[id]/runs/route";
import { GET as listOpportunities, POST as startResearch } from "./opportunities/route";
import { GET as getProfile, PUT as saveProfile } from "./profile/route";

// The JSON API, driven through its route handlers with plain Requests, as Next.js calls them.

const fixtures = resolve(import.meta.dirname, "../../../test/fixtures");
const url = "https://acmepayments.example/careers/senior-backend-engineer";
const id = "acmepayments-example-careers-senior-backend-engineer";
const posting = readFileSync(join(fixtures, "job-posting.txt"), "utf8");

let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "ui-api-"));
  vi.stubEnv("DATA_DIR", dataDir);
  vi.stubEnv("LLM_MODEL", `fake:${join(fixtures, "llm-replies.submit-report.json")}`);
  // Nothing listens on port 9, so web search fails at once.
  vi.stubEnv("SEARXNG_URL", "http://127.0.0.1:9");
  vi.stubEnv("SOURCES", "");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dataDir, { recursive: true, force: true });
});

const send = (method: string, body: unknown) =>
  new Request("http://127.0.0.1/api", {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const params = (value: string) => ({ params: Promise.resolve({ id: value }) });

async function whenFinished(): Promise<{ runs: { state: string }[] }> {
  for (let i = 0; i < 200; i++) {
    const opportunity = await (await getOpportunity(new Request("http://127.0.0.1"), params(id))).json();
    if (opportunity.runs.every((run: { state: string }) => run.state !== "running")) return opportunity;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error("The Research Run didn't finish");
}

it("saves the Profile and reads it back, and refuses an empty one", async () => {
  expect(await (await getProfile()).json()).toEqual({ profile: null });

  const saved = await saveProfile(send("PUT", { profile: "Backend engineer looking for payments roles." }));
  expect(saved.status).toBe(200);
  expect(await (await getProfile()).json()).toEqual({ profile: "Backend engineer looking for payments roles." });

  expect((await saveProfile(send("PUT", { profile: "  " }))).status).toBe(400);
  expect((await saveProfile(send("PUT", "not json"))).status).toBe(400);
});

it("answers Profile needed when starting a Research Run without a Profile", async () => {
  const response = await startResearch(send("POST", { url, pageText: posting }));

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ outcome: "profile-needed" });
  expect(await (await listOpportunities()).json()).toEqual([]);
});

it("starts a Research Run, lists it, answers with the existing Opportunity for a known URL, and re-runs it", async () => {
  await saveProfile(send("PUT", { profile: "Backend engineer looking for payments roles." }));

  const start = await startResearch(send("POST", { url, pageText: posting, extraContext: "Hiring team: Ana" }));
  expect(start.status).toBe(201);
  expect(await start.json()).toMatchObject({ outcome: "started", opportunity: { id, url }, run: { opportunityId: id } });
  const first = await whenFinished();
  expect(first.runs).toEqual([expect.objectContaining({ extraContextText: "Hiring team: Ana" })]);
  expect(await (await listOpportunities()).json()).toEqual([
    expect.objectContaining({ id, url, role: "Senior Backend Engineer", state: first.runs[0]?.state }),
  ]);

  const again = await startResearch(send("POST", { url }));
  expect(again.status).toBe(200);
  expect(await again.json()).toMatchObject({ outcome: "exists", opportunity: { id, url } });

  const rerunning = await rerun(send("POST", { pageText: posting }), params(id));
  expect(rerunning.status).toBe(201);
  expect((await whenFinished()).runs).toHaveLength(2);
});

it("refuses a start without a valid URL, and answers 404 for an unknown Opportunity", async () => {
  expect((await startResearch(send("POST", { url: "not a url" }))).status).toBe(400);
  expect((await getOpportunity(new Request("http://127.0.0.1"), params("nope"))).status).toBe(404);

  await saveProfile(send("PUT", { profile: "Backend engineer." }));
  expect((await rerun(send("POST", {}), params("nope"))).status).toBe(404);
});

it("tells whether web search is reachable", async () => {
  expect(await (await health()).json()).toMatchObject({ reachable: false, reason: expect.stringContaining("127.0.0.1:9") });
});

it("answers every request with a clear error when DATA_DIR is missing", async () => {
  vi.stubEnv("DATA_DIR", "");

  const response = await listOpportunities();

  expect(response.status).toBe(500);
  expect((await response.json()).error).toMatch(/DATA_DIR is not set/);
});
