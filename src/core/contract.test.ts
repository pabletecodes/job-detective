import { describe, expect, it } from "vitest";
import { z } from "zod";
import findings from "../../test/fixtures/findings.json" with { type: "json" };
import events from "../../test/fixtures/agent-events.json" with { type: "json" };
import failedResult from "../../test/fixtures/research-result.failed.json" with { type: "json" };
import okResult from "../../test/fixtures/research-result.ok.json" with { type: "json" };
import partialResult from "../../test/fixtures/research-result.partial.json" with { type: "json" };
import { AgentEvent, Employer, Finding, JobInput, Profile, ResearchResult } from "./contract.js";

describe("Research Result contract", () => {
  it.each([
    ["Ok", okResult],
    ["Partial", partialResult],
    ["Failed", failedResult],
  ])("accepts a %s Research Result", (_status, fixture) => {
    expect(ResearchResult.safeParse(fixture).success).toBe(true);
  });

  it("rejects an Ok Research Result without a Report", () => {
    expect(ResearchResult.safeParse({ ...okResult, report: null }).success).toBe(false);
  });

  it("rejects a Failed Research Result that carries a Report", () => {
    const result = { ...failedResult, report: okResult.report };
    expect(ResearchResult.safeParse(result).success).toBe(false);
  });

  it("rejects a Contact of an unknown kind", () => {
    const [contact] = okResult.report.people;
    const result = {
      ...okResult,
      report: { ...okResult.report, people: [{ ...contact, kind: "ceo" }] },
    };
    expect(ResearchResult.safeParse(result).success).toBe(false);
  });

  it("rejects Evidence without a URL", () => {
    const [contact] = okResult.report.people;
    const result = {
      ...okResult,
      report: {
        ...okResult.report,
        people: [{ ...contact, evidence: [{ source: "companySite", fetched: true }] }],
      },
    };
    expect(ResearchResult.safeParse(result).success).toBe(false);
  });
});

describe("Research Run input contract", () => {
  it("accepts one Finding of each kind", () => {
    expect(z.array(Finding).safeParse(findings).success).toBe(true);
  });

  it("rejects a page Finding whose Evidence was not fetched", () => {
    const page = findings.find((f) => f.kind === "page");
    const finding = { ...page, evidence: { ...page?.evidence, fetched: false } };
    expect(Finding.safeParse(finding).success).toBe(false);
  });

  it("accepts an Employer with only the company", () => {
    expect(Employer.safeParse({ company: "Acme Payments" }).success).toBe(true);
  });

  it("accepts a JobInput with page text and Extra Context", () => {
    const input = {
      jobId: "acme-payments-senior-backend",
      url: "https://jobs.ashbyhq.com/acme-payments/1234",
      pageText: "Senior Backend Engineer, Payments Platform. Madrid, hybrid.",
      extraContext: [{ source: "linkedin", text: "Meet the hiring team: Lucía Romero" }],
    };
    expect(JobInput.safeParse(input).success).toBe(true);
  });

  it("rejects a JobInput without a URL", () => {
    expect(JobInput.safeParse({ jobId: "x" }).success).toBe(false);
  });

  it("accepts a free-text Profile and rejects an empty one", () => {
    expect(Profile.safeParse("Backend engineer, 6 years, payments. No relocation.").success).toBe(true);
    expect(Profile.safeParse("  ").success).toBe(false);
  });
});

describe("Trace event contract", () => {
  it("accepts every kind of AgentEvent", () => {
    const parsed = z.array(AgentEvent).parse(events);
    expect(new Set(parsed.map((e) => e.type))).toEqual(
      new Set(["started", "source_run", "llm_call", "tool_call", "verification", "budget_hit", "finished"]),
    );
  });

  it("accepts an llm_call with unknown cost", () => {
    const llmCall = events.find((e) => e.type === "llm_call");
    expect(AgentEvent.safeParse({ ...llmCall, costUsd: null }).success).toBe(true);
  });

  it.each(["ts", "jobId"])("rejects an AgentEvent without %s", (field) => {
    const event: Record<string, unknown> = { ...events[0] };
    delete event[field];
    expect(AgentEvent.safeParse(event).success).toBe(false);
  });

  it("rejects an unknown event type", () => {
    expect(AgentEvent.safeParse({ ...events[0], type: "applied" }).success).toBe(false);
  });
});
