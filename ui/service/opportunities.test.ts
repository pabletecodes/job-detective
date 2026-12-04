import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AgentEvent, JobInput, ResearchResult } from "../../src/core/contract.js";
import { readProfile, saveProfile } from "./data-directory";
import { getOpportunity, listOpportunities, rerun, type StartOutcome, startResearch } from "./opportunities";

const fixtures = resolve(import.meta.dirname, "../../test/fixtures");
const url = "https://acmepayments.example/careers/senior-backend-engineer";
const id = "acmepayments-example-careers-senior-backend-engineer";
const profile = "Backend engineer looking for payments roles.";
const posting = readFileSync(join(fixtures, "job-posting.txt"), "utf8");
const teamPage = readFileSync(join(fixtures, "web", "acme-team.html"), "utf8");

// The web a Research Run reads: Acme's team page, which names a Contact, so the Report can be Ok.
// While `holding`, a page fetch waits in `held` until the test lets it go.
let web: Server;
let holding = false;
const held: (() => void)[] = [];
// The fake LLM fetches the team page, then submits the recorded Report.
let env: Record<string, string>;
let repliesDir: string;
let dataDir: string;

beforeAll(async () => {
  web = createServer((_req, res) => {
    const answer = () => res.setHeader("content-type", "text/html").end(teamPage);
    if (holding) held.push(answer);
    else answer();
  });
  await new Promise<void>((done) => web.listen(0, "127.0.0.1", done));
  const teamUrl = `http://127.0.0.1:${(web.address() as AddressInfo).port}/team`;
  const [submitReport] = JSON.parse(readFileSync(join(fixtures, "llm-replies.submit-report.json"), "utf8"));
  const fetchTeam = { toolCalls: [{ id: "call-0", name: "web_fetch", input: { url: teamUrl } }], inputTokens: 10, outputTokens: 10 };
  repliesDir = await mkdtemp(join(tmpdir(), "ui-service-replies-"));
  await writeFile(join(repliesDir, "replies.json"), JSON.stringify([fetchTeam, submitReport]));
  env = { LLM_MODEL: `fake:${join(repliesDir, "replies.json")}` };
});
afterAll(async () => {
  web.closeAllConnections();
  await new Promise((done) => web.close(done));
  await rm(repliesDir, { recursive: true, force: true });
});

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "ui-service-"));
});
afterEach(async () => {
  holding = false;
  await rm(dataDir, { recursive: true, force: true });
});

const read = (...path: string[]) => readFile(join(dataDir, ...path), "utf8");

function started(outcome: StartOutcome) {
  if (outcome.outcome !== "started") throw new Error(`Expected a started Research Run, got ${outcome.outcome}`);
  return outcome;
}

describe("starting a Research Run", () => {
  it("writes its input, Profile, Trace and Research Result, and the list shows it Ok with the Report's company and role", async () => {
    await saveProfile(dataDir, profile);

    const outcome = started(
      await startResearch(dataDir, env, { url, pageText: posting, extraContext: "Hiring team: Ana" }),
    );
    await outcome.finished;

    const dir = ["opportunities", id, "runs", outcome.run.runId];
    expect((await readdir(join(dataDir, ...dir))).sort()).toEqual(["input.json", "profile.md", "result.json", "trace.jsonl"]);
    expect(JobInput.parse(JSON.parse(await read(...dir, "input.json")))).toEqual({
      jobId: id,
      url,
      pageText: posting,
      extraContext: [{ source: expect.any(String), text: "Hiring team: Ana" }],
    });
    expect(await read(...dir, "profile.md")).toBe(`${profile}\n`);
    const trace = (await read(...dir, "trace.jsonl")).trimEnd().split("\n").map((l) => AgentEvent.parse(JSON.parse(l)));
    expect(trace[0]?.type).toBe("started");
    expect(trace.at(-1)?.type).toBe("finished");
    const result = ResearchResult.parse(JSON.parse(await read(...dir, "result.json")));
    expect(result.status).toBe("ok");

    expect(await listOpportunities(dataDir)).toEqual([
      expect.objectContaining({ id, url, state: "ok", company: "Acme Payments", role: "Senior Backend Engineer" }),
    ]);
    const opportunity = await getOpportunity(dataDir, id);
    expect(opportunity?.runs).toEqual([
      expect.objectContaining({ runId: outcome.run.runId, state: "ok", result, extraContextText: "Hiring team: Ana" }),
    ]);
  });

  it("is Running while in progress", async () => {
    await saveProfile(dataDir, profile);
    holding = true;

    const outcome = started(await startResearch(dataDir, env, { url, pageText: posting }));
    while (held.length === 0) await new Promise((wait) => setTimeout(wait, 10));

    expect((await listOpportunities(dataDir))[0]?.state).toBe("running");
    expect((await getOpportunity(dataDir, id))?.runs[0]?.state).toBe("running");

    for (const answer of held.splice(0)) answer();
    await outcome.finished;
    expect((await listOpportunities(dataDir))[0]?.state).toBe("ok");
  });

  it("still writes its Research Result when the Trace can't be written", async () => {
    await saveProfile(dataDir, profile);
    holding = true;

    const outcome = started(await startResearch(dataDir, env, { url, pageText: posting }));
    while (held.length === 0) await new Promise((wait) => setTimeout(wait, 10));
    // A folder where trace.jsonl was makes every later append fail.
    const trace = join(dataDir, "opportunities", id, "runs", outcome.run.runId, "trace.jsonl");
    await rm(trace, { force: true });
    await mkdir(trace);

    for (const answer of held.splice(0)) answer();
    await outcome.finished;
    expect((await listOpportunities(dataDir))[0]?.state).toBe("ok");
  });

  it("returns the existing Opportunity for a URL already researched, and starts no new Research Run", async () => {
    await saveProfile(dataDir, profile);
    const first = started(await startResearch(dataDir, env, { url, pageText: posting }));
    await first.finished;

    const second = await startResearch(dataDir, env, { url: `${url}/`, pageText: posting });

    expect(second).toEqual({ outcome: "exists", opportunity: first.opportunity });
    expect(await readdir(join(dataDir, "opportunities", id, "runs"))).toEqual([first.run.runId]);
  });

  it("starts nothing without a Profile", async () => {
    expect(await startResearch(dataDir, env, { url, pageText: posting })).toEqual({ outcome: "profile-needed" });
    expect(await listOpportunities(dataDir)).toEqual([]);
  });

  it("runs two Research Runs started together to the end", async () => {
    await saveProfile(dataDir, profile);
    const other = "https://example.com/jobs/platform-engineer";

    const outcomes = (
      await Promise.all([
        startResearch(dataDir, env, { url, pageText: posting }),
        startResearch(dataDir, env, { url: other, pageText: posting }),
      ])
    ).map(started);
    await Promise.all(outcomes.map((o) => o.finished));

    const listed = await listOpportunities(dataDir);
    expect(listed.map((o) => o.state)).toEqual(["ok", "ok"]);
    expect(listed.map((o) => o.url).sort()).toEqual([other, url].sort());
  });
});

describe("the state of a Research Run", () => {
  it("is Interrupted when it has no Research Result and this server isn't running it", async () => {
    const runDir = join(dataDir, "opportunities", id, "runs", "2026-12-04T10-00-00-000Z-000");
    await mkdir(runDir, { recursive: true });
    await writeFile(join(dataDir, "opportunities", id, "opportunity.json"), JSON.stringify({ url, createdAt: "2026-12-04T10:00:00.000Z" }));
    await writeFile(join(runDir, "input.json"), JSON.stringify({ jobId: id, url }));
    await writeFile(join(runDir, "profile.md"), profile);

    expect(await listOpportunities(dataDir)).toEqual([
      expect.objectContaining({
        id,
        state: "interrupted",
        date: "2026-12-04T10:00:00.000Z",
        company: "acmepayments.example",
        role: url,
      }),
    ]);
    expect((await getOpportunity(dataDir, id))?.runs[0]?.state).toBe("interrupted");
  });
});

describe("re-running an Opportunity", () => {
  it("starts a second Research Run of its URL with the current Profile and the new inputs", async () => {
    await saveProfile(dataDir, profile);
    const first = started(await startResearch(dataDir, env, { url, pageText: posting, extraContext: "Old context" }));
    await first.finished;
    const edited = "Staff engineer now, payments only.";
    await saveProfile(dataDir, edited);

    const second = started(await rerun(dataDir, env, id, { pageText: `${posting}\nUpdated.`, extraContext: "Hiring team: Ana" }));
    await second.finished;

    const opportunity = await getOpportunity(dataDir, id);
    expect(opportunity?.runs.map((r) => r.runId)).toEqual([second.run.runId, first.run.runId]);
    expect(opportunity?.runs[0]).toMatchObject({
      state: "ok",
      input: { url, pageText: `${posting}\nUpdated.` },
      extraContextText: "Hiring team: Ana",
    });
    expect(await read("opportunities", id, "runs", second.run.runId, "profile.md")).toBe(`${edited}\n`);
    expect(await read("opportunities", id, "runs", first.run.runId, "profile.md")).toBe(`${profile}\n`);
  });

  it("starts nothing without a Profile, or for an unknown Opportunity", async () => {
    expect(await rerun(dataDir, env, id, {})).toEqual({ outcome: "profile-needed" });
    await saveProfile(dataDir, profile);
    expect(await rerun(dataDir, env, "nope", {})).toEqual({ outcome: "not-found" });
  });
});

describe("the Profile", () => {
  it("is saved and read back", async () => {
    expect(await readProfile(dataDir)).toBeNull();
    await saveProfile(dataDir, profile);
    expect(await readProfile(dataDir)).toBe(profile);
  });
});
