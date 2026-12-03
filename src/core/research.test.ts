import { describe, expect, it } from "vitest";
import { z } from "zod";
import findings from "../../test/fixtures/findings.json" with { type: "json" };
import okResult from "../../test/fixtures/research-result.ok.json" with { type: "json" };
import { AgentEvent, Finding, type JobInput, ResearchResult } from "./contract.js";
import { type LLMClient, type LLMReply, replayLLM } from "./llm.js";
import { defaultBudget, research, type ResearchContext } from "./research.js";
import type { Source } from "./source.js";
import type { PageFetcher, SearchProvider } from "./web.js";

const noSearch: SearchProvider = {
  search: async () => {
    throw new Error("No search in this test");
  },
};

const noFetch: PageFetcher = {
  fetchPage: async (url) => {
    throw new Error(`No fetch in this test: ${url}`);
  },
};

const report = okResult.report;

const input: JobInput = {
  jobId: "acme-payments-senior-backend",
  url: "https://jobs.ashbyhq.com/acme-payments/1234",
  pageText: "Senior Backend Engineer at Acme Payments\nMadrid, hybrid. Payments Platform team.",
};

const submit = (reportInput: unknown, id = "call-1"): LLMReply => ({
  toolCalls: [{ id, name: "submit_report", input: reportInput }],
  inputTokens: 1000,
  outputTokens: 200,
});

const textOnly = (text: string): LLMReply => ({
  text,
  toolCalls: [],
  inputTokens: 500,
  outputTokens: 50,
});

function setup(replies: LLMReply[], overrides: Partial<ResearchContext> = {}) {
  const events: AgentEvent[] = [];
  const llm = replayLLM(replies);
  const ctx: ResearchContext = {
    profile: "Backend engineer, 6 years in payments. No relocation outside Spain.",
    llm,
    sources: [],
    search: noSearch,
    fetcher: noFetch,
    budget: defaultBudget,
    onEvent: (e) => events.push(e),
    ...overrides,
  };
  return { ctx, events, llm };
}

describe("research", () => {
  it("is Ok with the Report the agent submits when the Employer is identified", async () => {
    const { ctx } = setup([submit(report)]);

    const result = await research(input, ctx);

    expect(ResearchResult.parse(result)).toEqual(result);
    expect(result.status).toBe("ok");
    expect(result.report).toEqual(report);
    expect(result.issues).toEqual([]);
    expect(result.meta).toMatchObject({
      jobId: input.jobId,
      model: "fake",
      sources: [],
      steps: 1,
      inputTokens: 1000,
      outputTokens: 200,
      costUsd: 0,
    });
    expect(result.meta.durationMs).toBeGreaterThanOrEqual(0);
  });

  it.each([
    // Claude Sonnet 5.5: $2 in / $10 out per million tokens, so 1000 in + 200 out is $0.002 + $0.002.
    ["a priced model", "anthropic:claude-sonnet-5-5", 0.004],
    ["a local model", "ollama:qwen3:8b", 0],
    ["an unknown Anthropic model", "anthropic:claude-unreleased-9", null],
    ["a model behind an OpenAI-compatible server", "openai-compatible:some-model", null],
  ])("records the cost of %s in meta and the llm_call events", async (_case, model, costUsd) => {
    const replies = [submit({ role: {} }), submit(report, "call-2")];
    const { ctx, events } = setup([], { llm: replayLLM(replies, model) });

    const result = await research(input, ctx);

    const costOfSteps = (steps: number) => (costUsd === null ? null : expect.closeTo(costUsd * steps, 10));
    expect(result.meta).toMatchObject({ model, steps: 2, inputTokens: 2000, outputTokens: 400, costUsd: costOfSteps(2) });
    expect(events.filter((e) => e.type === "llm_call")).toEqual([
      expect.objectContaining({ step: 1, costUsd: costOfSteps(1) }),
      expect.objectContaining({ step: 2, costUsd: costOfSteps(1) }),
    ]);
  });

  it.each([
    ["a 'Company:' line", "Senior Backend Engineer\nCompany: Acme Payments\nMadrid, hybrid."],
    ["an 'About' heading", "Senior Backend Engineer\nMadrid, hybrid.\n\nAbout Acme Payments\nWe move money."],
  ])("identifies the Employer from %s and asks the agent about it", async (_case, pageText) => {
    const { ctx, llm } = setup([submit(report)]);

    const result = await research({ ...input, pageText }, ctx);

    expect(result.status).toBe("ok");
    expect(llm.requests[0]?.messages[0]).toMatchObject({ role: "user", text: expect.stringContaining("Acme Payments") });
  });

  it("sends an invalid Report back to the agent with the validation error", async () => {
    const { ctx, llm } = setup([submit({ role: { title: "Engineer" } }), submit(report, "call-2")]);

    const result = await research(input, ctx);

    expect(result.status).toBe("ok");
    expect(result.meta.steps).toBe(2);
    expect(llm.requests[1]?.messages.at(-1)).toMatchObject({
      role: "tool",
      results: [{ toolCallId: "call-1", toolName: "submit_report", output: expect.stringMatching(/invalid/i) }],
    });
  });

  it("records why a submitted Report is invalid in its tool_call event", async () => {
    const { ctx, events, llm } = setup([submit({ role: { title: "Engineer" } }), submit(report, "call-2")]);

    await research(input, ctx);

    const [rejected, accepted] = events.filter((e) => e.type === "tool_call");
    expect(rejected).toMatchObject({ step: 1, tool: "submit_report", ok: false, error: expect.stringMatching(/company/) });
    expect(accepted).toMatchObject({ step: 2, ok: true });
    expect(accepted).not.toHaveProperty("error");
    const sentBack = llm.requests[1]?.messages.at(-1);
    expect(sentBack).toMatchObject({ role: "tool", results: [{ output: rejected?.error }] });
  });

  it.each([
    ["stops without calling a tool", [submit({ role: {} }), textOnly("I couldn't finish the Report.")], defaultBudget],
    ["runs out of steps", [submit({ role: {} }), submit({ role: {} }, "call-2")], { ...defaultBudget, maxSteps: 2 }],
  ])("is Failed when the agent %s without a valid Report", async (_case, replies, budget) => {
    const { ctx } = setup(replies, { budget });

    const result = await research(input, ctx);

    expect(ResearchResult.parse(result)).toEqual(result);
    expect(result.status).toBe("failed");
    expect(result.report).toBeNull();
    expect(result.issues).toEqual([expect.stringMatching(/report/i)]);
    expect(result.meta.steps).toBe(2);
  });

  it("emits started, llm_call, tool_call and finished events for the Job Posting", async () => {
    const { ctx, events } = setup([submit(report)]);

    await research(input, ctx);

    expect(z.array(AgentEvent).parse(events)).toEqual(events);
    expect(events.map((e) => e.type)).toEqual(["started", "llm_call", "tool_call", "finished"]);
    expect(events.every((e) => e.jobId === input.jobId)).toBe(true);
    expect(events).toEqual([
      expect.objectContaining({ type: "started", url: input.url, model: "fake", sources: [] }),
      expect.objectContaining({ type: "llm_call", step: 1, inputTokens: 1000, outputTokens: 200, costUsd: 0 }),
      expect.objectContaining({ type: "tool_call", step: 1, tool: "submit_report", ok: true }),
      expect.objectContaining({ type: "finished", status: "ok" }),
    ]);
  });

  it("emits started and finished when the Employer can't be identified", async () => {
    const { ctx, events } = setup([]);

    await research({ ...input, pageText: undefined }, ctx);

    expect(events).toEqual([
      expect.objectContaining({ type: "started" }),
      expect.objectContaining({ type: "finished", status: "failed" }),
    ]);
  });

  it("is Failed with an Issue naming the Task and the LLM's error when the LLM call fails", async () => {
    const llm: LLMClient = {
      model: "fake",
      generate: async () => {
        throw new Error("rate limited");
      },
    };
    const { ctx, events } = setup([], { llm });

    const result = await research(input, ctx);

    expect(ResearchResult.parse(result)).toEqual(result);
    expect(result.status).toBe("failed");
    expect(result.issues).toEqual([expect.stringMatching(/stopped during \w+.*The LLM call failed: rate limited/)]);
    expect(events.at(-1)).toMatchObject({ type: "finished", status: "failed" });
  });

  it("still returns a Research Result when recording a Trace event fails", async () => {
    const source: Source = { id: "companySite", provides: ["company"], run: async () => [] };
    const { ctx } = setup([submit(report)], {
      sources: [source],
      onEvent: () => {
        throw new Error("disk full");
      },
    });

    const result = await research(input, ctx);

    expect(result.status).toBe("ok");
    expect(result.issues).toEqual([expect.stringMatching(/Trace.*disk full/)]);
  });

  it("carries on with an Issue naming the Source when a Source fails", async () => {
    const broken: Source = {
      id: "companySite",
      provides: ["company"],
      run: async () => {
        throw new Error("403 Forbidden");
      },
    };
    const { ctx, events } = setup([submit(report)], { sources: [broken] });

    const result = await research(input, ctx);

    expect(result.status).toBe("ok");
    expect(result.issues).toEqual([expect.stringMatching(/companySite.*403 Forbidden/)]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "source_run", source: "companySite", findings: 0, issue: result.issues[0] }),
    );
  });

  it("emits a source_run event for each Source in use", async () => {
    const [page] = findings.filter((f) => f.kind === "page");
    const source: Source = { id: "companySite", provides: ["people"], run: async () => [Finding.parse(page)] };
    const { ctx, events } = setup([submit(report)], { sources: [source] });

    const result = await research(input, ctx);

    expect(result.meta.sources).toEqual(["companySite"]);
    expect(events).toContainEqual(expect.objectContaining({ type: "source_run", source: "companySite", findings: 1 }));
  });

  it("gives the Sources the search and fetch in ctx", async () => {
    const teamPage = "https://acmepayments.example/equipo";
    const search: SearchProvider = {
      search: async (query) => [{ title: "Equipo", url: teamPage, snippet: `About ${query}` }],
    };
    const fetcher: PageFetcher = {
      fetchPage: async (url) => ({ url, title: "Equipo", text: "Lucía Romero, Head of Payments Platform", truncated: false }),
    };
    const source: Source = {
      id: "companySite",
      provides: ["people"],
      run: async (employer, deps) => {
        const [hit] = await deps.search.search(`${employer.company} team`, { maxResults: 1 });
        const page = await deps.fetcher.fetchPage(hit!.url);
        return [
          Finding.parse({
            kind: "page",
            need: "people",
            title: page.title,
            text: page.text,
            evidence: { source: "companySite", url: page.url, fetched: true },
          }),
        ];
      },
    };
    const { ctx, llm } = setup([submit(report)], { sources: [source], search, fetcher });

    await research(input, ctx);

    expect(llm.requests[0]?.messages[0]).toMatchObject({
      role: "user",
      text: expect.stringContaining("Lucía Romero, Head of Payments Platform"),
    });
  });

  it.each([
    ["page text that names no company", "We're hiring! Great perks, apply today."],
    ["no page text", undefined],
  ])("is Failed with an Issue, without calling the LLM, given %s", async (_case, pageText) => {
    const { ctx, llm } = setup([submit(report)]);

    const result = await research({ ...input, pageText }, ctx);

    expect(ResearchResult.parse(result)).toEqual(result);
    expect(result.status).toBe("failed");
    expect(result.report).toBeNull();
    expect(result.issues).toEqual([expect.stringMatching(/company/i)]);
    expect(llm.requests).toHaveLength(0);
  });
});
