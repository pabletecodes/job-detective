import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentEvent, JobInput, Profile, ResearchResult } from "../../src/core/contract.js";
import agentEvents from "../../test/fixtures/agent-events.json";
import okResult from "../../test/fixtures/research-result.ok.json";
import {
  appendTraceEvent,
  createOpportunity,
  createResearchRun,
  findOpportunity,
  listOpportunities,
  readOpportunity,
  readProfile,
  saveProfile,
  writeResearchResult,
} from "./data-directory";

const url = "https://jobs.ashbyhq.com/acme/payments-1234";
const id = "jobs-ashbyhq-com-acme-payments-1234";
const profile = Profile.parse("Backend engineer looking for payments roles.");
const input = JobInput.parse({
  jobId: id,
  url,
  pageText: "Senior Backend Engineer, Payments.",
  extraContext: [{ source: "linkedin", text: "Hiring team: Ana Pérez" }],
});
const events = AgentEvent.array().parse(agentEvents);
const result = ResearchResult.parse(okResult);

let dataDir: string;
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "data-dir-"));
});
afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

const readJson = async (...path: string[]) => JSON.parse(await readFile(join(dataDir, ...path), "utf8"));

describe("the Profile", () => {
  it("is nothing when none has been saved yet", async () => {
    expect(await readProfile(dataDir)).toBeNull();
  });

  it("round-trips through profile.md", async () => {
    await saveProfile(dataDir, profile);

    expect(await readFile(join(dataDir, "profile.md"), "utf8")).toBe(`${profile}\n`);
    expect(await readProfile(dataDir)).toBe(profile);
  });

  it("refuses an empty Profile", async () => {
    await expect(saveProfile(dataDir, "   ")).rejects.toThrow();
  });
});

describe("an Opportunity", () => {
  it("is not found before it is created", async () => {
    expect(await findOpportunity(dataDir, url)).toBeNull();
  });

  it("is written to opportunity.json and found again by its URL", async () => {
    const created = await createOpportunity(dataDir, url, new Date("2026-12-04T10:00:00.000Z"));

    expect(created.id).toBe(id);
    expect(await readJson("opportunities", id, "opportunity.json")).toEqual({
      url,
      createdAt: "2026-12-04T10:00:00.000Z",
    });
    expect(await findOpportunity(dataDir, `${url}/`)).toEqual(created);
  });
});

describe("a Research Run", () => {
  it("holds its input and the Profile it used, then its Trace and Research Result", async () => {
    await createOpportunity(dataDir, url);
    const run = await createResearchRun(dataDir, id, input, profile);
    const dir = join("opportunities", id, "runs", run.runId);

    expect(await readJson(dir, "input.json")).toEqual(input);
    expect(await readFile(join(dataDir, dir, "profile.md"), "utf8")).toBe(`${profile}\n`);

    for (const event of events) await appendTraceEvent(dataDir, run, event);
    const lines = (await readFile(join(dataDir, dir, "trace.jsonl"), "utf8")).trimEnd().split("\n");
    expect(lines.map((line) => JSON.parse(line))).toEqual(events);

    await writeResearchResult(dataDir, run, result);
    expect(await readJson(dir, "result.json")).toEqual(result);
  });

  it("gets its own sortable runId even when two start in the same millisecond", async () => {
    await createOpportunity(dataDir, url);
    const now = new Date("2026-12-04T10:00:00.000Z");

    const first = await createResearchRun(dataDir, id, input, profile, now);
    const second = await createResearchRun(dataDir, id, input, profile, now);

    expect(first.runId).not.toBe(second.runId);
    expect(first.runId < second.runId).toBe(true);
  });
});

describe("reading the history", () => {
  it("reads an Opportunity with its Research Runs, newest first", async () => {
    await createOpportunity(dataDir, url);
    const older = await createResearchRun(dataDir, id, input, profile, new Date("2026-12-04T10:00:00.000Z"));
    await writeResearchResult(dataDir, older, result);
    const rerun = JobInput.parse({ jobId: id, url, extraContext: [] });
    const newer = await createResearchRun(dataDir, id, rerun, profile, new Date("2026-12-04T11:00:00.000Z"));

    const opportunity = await readOpportunity(dataDir, id);

    expect(opportunity?.url).toBe(url);
    expect(opportunity?.runs.map((r) => r.runId)).toEqual([newer.runId, older.runId]);
    expect(opportunity?.runs[0]).toEqual({ opportunityId: id, runId: newer.runId, input: rerun, result: null });
    expect(opportunity?.runs[1]).toMatchObject({ result, input });
  });

  it("reads nothing for an unknown Opportunity", async () => {
    expect(await readOpportunity(dataDir, "nope")).toBeNull();
  });

  it("lists no Opportunities in an empty data directory", async () => {
    expect(await listOpportunities(dataDir)).toEqual([]);
  });

  it("lists every Opportunity, newest first", async () => {
    await createOpportunity(dataDir, "https://example.com/jobs/a", new Date("2026-12-01T10:00:00.000Z"));
    await createOpportunity(dataDir, "https://example.com/jobs/c", new Date("2026-12-03T10:00:00.000Z"));
    await createOpportunity(dataDir, "https://example.com/jobs/b", new Date("2026-12-02T10:00:00.000Z"));

    const listed = await listOpportunities(dataDir);

    expect(listed.map((o) => o.id)).toEqual(["example-com-jobs-c", "example-com-jobs-b", "example-com-jobs-a"]);
  });
});
