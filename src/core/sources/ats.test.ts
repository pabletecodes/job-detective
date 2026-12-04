import { describe, expect, it } from "vitest";
import ashbyBoard from "../../../test/fixtures/ashby/n8n.job-board.json" with { type: "json" };
import ashbyOrganization from "../../../test/fixtures/ashby/n8n.organization.json" with { type: "json" };
import { Finding } from "../contract.js";
import type { SourceDeps } from "../source.js";
import type { JsonClient } from "../web.js";
import { atsSource } from "./ats.js";

const n8n = { company: "n8n", domain: "n8n.io", role: "Senior Product Engineer (TS/NodeJS/Vue)", team: "Engineering" };
const productEngineer = "https://jobs.ashbyhq.com/n8n/896c58a8-0388-4037-b265-82b15633a568";
const salesRep = "https://jobs.ashbyhq.com/n8n/dbc78a40-2efd-43ca-bb33-fb7cb0583cb8";

const boardUrl = "https://api.ashbyhq.com/posting-api/job-board/n8n?includeCompensation=true";

const notFound = (method: string, url: string) => new Error(`${method} ${url} failed: it answered 404 Not Found`);

// Answers Ashby's posting API and its job board's organization query with the recorded n8n responses.
function recordedAshby(overrides: Partial<JsonClient> = {}): JsonClient & { signals: (AbortSignal | undefined)[] } {
  const signals: (AbortSignal | undefined)[] = [];
  return {
    signals,
    getJson: async (url, options) => {
      signals.push(options?.signal);
      if (url === boardUrl) return ashbyBoard;
      throw notFound("GET", url);
    },
    postJson: async (url, body, options) => {
      signals.push(options?.signal);
      const board = (body as { variables?: { organizationHostedJobsPageName?: string } }).variables?.organizationHostedJobsPageName;
      if (url.startsWith("https://jobs.ashbyhq.com/api/non-user-graphql") && board === "n8n") return ashbyOrganization;
      throw notFound("POST", url);
    },
    ...overrides,
  };
}

const noUse = async () => {
  throw new Error("The ats Source doesn't search or fetch pages");
};

function deps(http: JsonClient, signal = new AbortController().signal): SourceDeps {
  return { search: { search: noUse }, fetcher: { fetchPage: noUse }, http, signal };
}

const facts = (findings: Finding[]) =>
  Object.fromEntries(findings.flatMap((f) => (f.kind === "fact" ? [[`${f.about}.${f.field}`, f.value]] : [])));

describe("the ats Source", () => {
  it("returns the role and company facts and the description an Ashby posting gives, with Evidence pointing at the posting", async () => {
    const { findings, issues } = await atsSource.run(n8n, productEngineer, deps(recordedAshby()));

    expect(issues).toEqual([]);
    expect(findings.map((f) => Finding.parse(f))).toEqual(findings);
    expect(facts(findings)).toEqual({
      "role.title": "Senior Product Engineer (TS/NodeJS/Vue)",
      "role.team": "Engineering",
      "role.location": expect.stringMatching(/^Germany, Romania, Norway, .*Spain, Greece$/),
      "role.workMode": "remote",
      "role.salary": expect.stringMatching(/^€72\.8K – €144\.4K • Offers Equity • Multiple Ranges \(Western\/ Northern Europe: €91K – €125\.7K/),
      "company.name": "n8n",
      "company.website": "https://n8n.io/",
    });
    expect(findings).toContainEqual({
      kind: "page",
      need: "role",
      title: "Senior Product Engineer (TS/NodeJS/Vue)",
      text: expect.stringContaining("n8n is the open workflow orchestration platform"),
      evidence: { source: "ats", url: productEngineer, fetched: true },
    });
    expect(findings.every((f) => f.evidence.source === "ats" && f.evidence.url === productEngineer && f.evidence.fetched)).toBe(true);
  });

  it("leaves out the salary when the posting gives none, and reads a hybrid posting's work mode and city", async () => {
    const { findings } = await atsSource.run(n8n, salesRep, deps(recordedAshby()));

    expect(facts(findings)).toMatchObject({ "role.location": "Berlin, Germany", "role.workMode": "hybrid" });
    expect(facts(findings)).not.toHaveProperty("role.salary");
  });

  it("asks Ashby with the abort signal it is given", async () => {
    const http = recordedAshby();
    const { signal } = new AbortController();

    await atsSource.run(n8n, productEngineer, deps(http, signal));

    expect(http.signals).toEqual([signal, signal]);
  });

  it.each([
    ["Ashby answers 404 for the job board", "https://jobs.ashbyhq.com/n8n/896c58a8-0388-4037-b265-82b15633a568", {
      getJson: async (url: string) => {
        throw notFound("GET", url);
      },
    }, /role.*404 Not Found/],
    ["the job board doesn't list the posting", "https://jobs.ashbyhq.com/n8n/0000-closed", {}, /role.*doesn't list posting 0000-closed/],
  ])("keeps the company facts and returns an Issue, without throwing, when %s", async (_case, url, overrides, why) => {
    const { findings, issues } = await atsSource.run(n8n, url, deps(recordedAshby(overrides)));

    expect(facts(findings)).toEqual({ "company.name": "n8n", "company.website": "https://n8n.io/" });
    expect(issues).toEqual([expect.stringMatching(why)]);
  });

  it("keeps the role facts and returns an Issue when Ashby blocks the organization query", async () => {
    const blocked = async (url: string) => {
      throw new Error(`POST ${url} failed: it answered 403 Forbidden`);
    };
    const { findings, issues } = await atsSource.run(n8n, productEngineer, deps(recordedAshby({ postJson: blocked })));

    expect(facts(findings)).toHaveProperty("role.title", "Senior Product Engineer (TS/NodeJS/Vue)");
    expect(facts(findings)).not.toHaveProperty("company.name");
    expect(issues).toEqual([expect.stringMatching(/company.*403 Forbidden/)]);
  });

  it("returns nothing, and asks nothing, for a Job Posting on no supported ATS", async () => {
    const http = recordedAshby();
    const url = "https://acmepayments.example/careers/senior-backend-engineer";

    const result = await atsSource.run({ company: "Acme Payments" }, url, deps(http));

    expect(result).toEqual({ findings: [], issues: [] });
    expect(http.signals).toEqual([]);
  });

  it("leaves out the salary when Ashby says the posting doesn't show it", async () => {
    const hidden = {
      jobs: ashbyBoard.jobs.map((job) => ({ ...job, shouldDisplayCompensationOnJobPostings: false })),
    };
    const http = recordedAshby({ getJson: async () => hidden });

    const { findings } = await atsSource.run(n8n, productEngineer, deps(http));

    expect(facts(findings)).not.toHaveProperty("role.salary");
  });
});
