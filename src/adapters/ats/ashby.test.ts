import { describe, expect, it } from "vitest";
import ashbyBoard from "../../../test/fixtures/ashby/n8n.job-board.json" with { type: "json" };
import ashbyOrganization from "../../../test/fixtures/ashby/n8n.organization.json" with { type: "json" };
import type { JsonClient } from "../../core/web.js";
import { ashby } from "./ashby.js";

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

describe("the Ashby ATS", () => {
  it("handles postings on an Ashby job board, and nothing else", () => {
    expect(ashby.handles(productEngineer)).toBe(true);
    expect(ashby.handles("https://jobs.ashbyhq.com/n8n")).toBe(false);
    expect(ashby.handles("https://boards.greenhouse.io/acme/jobs/1234")).toBe(false);
  });

  it("reads the role, salary ranges and description included", async () => {
    const role = await ashby.readRole(productEngineer, recordedAshby());

    expect(role).toEqual({
      title: "Senior Product Engineer (TS/NodeJS/Vue)",
      team: "Engineering",
      locations: expect.arrayContaining(["Germany", "Spain", "Greece"]),
      workMode: "remote",
      salary: expect.stringMatching(/^€72\.8K – €144\.4K • Offers Equity • Multiple Ranges \(Western\/ Northern Europe: €91K – €125\.7K/),
      description: expect.stringContaining("n8n is the open workflow orchestration platform"),
    });
  });

  it("reads a hybrid posting's work mode and city, and no salary when the posting gives none", async () => {
    const role = await ashby.readRole(salesRep, recordedAshby());

    expect(role).toMatchObject({ locations: ["Berlin, Germany"], workMode: "hybrid" });
    expect(role).not.toHaveProperty("salary");
  });

  it("leaves out the salary when Ashby says the posting doesn't show it", async () => {
    const hidden = { jobs: ashbyBoard.jobs.map((job) => ({ ...job, shouldDisplayCompensationOnJobPostings: false })) };

    const role = await ashby.readRole(productEngineer, recordedAshby({ getJson: async () => hidden }));

    expect(role).not.toHaveProperty("salary");
  });

  it("reads the company behind the job board, with its homepage link", async () => {
    expect(await ashby.readCompany(productEngineer, recordedAshby())).toEqual({ name: "n8n", website: "https://n8n.io/" });
  });

  it("asks Ashby with the abort signal it is given", async () => {
    const http = recordedAshby();
    const { signal } = new AbortController();

    await ashby.readRole(productEngineer, http, { signal });
    await ashby.readCompany(productEngineer, http, { signal });

    expect(http.signals).toEqual([signal, signal]);
  });

  it.each([
    ["Ashby answers 404 for the job board", "https://jobs.ashbyhq.com/acme-payments/1234", /404 Not Found/],
    ["the job board doesn't list the posting", "https://jobs.ashbyhq.com/n8n/0000-closed", /doesn't list posting 0000-closed/],
  ])("says why it can't read the role when %s", async (_case, url, why) => {
    await expect(ashby.readRole(url, recordedAshby())).rejects.toThrow(
      new RegExp(`^Couldn't read the Job Posting from Ashby: .*${why.source}`),
    );
  });

  it("says why it can't read the company when Ashby blocks the organization query", async () => {
    const blocked = async (url: string) => {
      throw new Error(`POST ${url} failed: it answered 403 Forbidden`);
    };

    await expect(ashby.readCompany(productEngineer, recordedAshby({ postJson: blocked }))).rejects.toThrow(
      /^Couldn't read the Job Posting from Ashby: .*403 Forbidden/,
    );
  });
});
