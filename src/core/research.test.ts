import { describe, expect, it } from "vitest";
import { z } from "zod";
import findings from "../../test/fixtures/findings.json" with { type: "json" };
import ashbyBoard from "../../test/fixtures/ashby/n8n.job-board.json" with { type: "json" };
import ashbyOrganization from "../../test/fixtures/ashby/n8n.organization.json" with { type: "json" };
import okResult from "../../test/fixtures/research-result.ok.json" with { type: "json" };
import { AgentEvent, Finding, type JobInput, ResearchResult } from "./contract.js";
import { type LLMClient, type LLMReply, replayLLM } from "./llm.js";
import { defaultBudget, defaultSourceTimeoutMs, research, type ResearchContext } from "./research.js";
import type { Source } from "./source.js";
import { atsSource } from "./sources/ats.js";
import type { JsonClient, PageFetcher, SearchProvider } from "./web.js";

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

const noHttp: JsonClient = {
  getJson: async (url) => {
    throw new Error(`No HTTP in this test: ${url}`);
  },
  postJson: async (url) => {
    throw new Error(`No HTTP in this test: ${url}`);
  },
};

// The Contacts the agent submits by default: Lucía Romero, named on the team page the default Source reads.
const report = { ...okResult.report, people: okResult.report.people.slice(0, 1) };

const teamPage = Finding.parse(findings.find((f) => f.kind === "page"));

const teamSite: Source = { id: "companySite", provides: ["people"], run: async () => ({ findings: [teamPage], issues: [] }) };

const input: JobInput = {
  jobId: "acme-payments-senior-backend",
  url: "https://acmepayments.example/careers/senior-backend-engineer",
  pageText: "Senior Backend Engineer at Acme Payments\nMadrid, hybrid. Payments Platform team.",
};

const submit = (reportInput: unknown, id = "call-1"): LLMReply => ({
  toolCalls: [{ id, name: "submit_report", input: reportInput }],
  inputTokens: 1000,
  outputTokens: 200,
});

const callTool = (name: string, toolInput: unknown, id: string): LLMReply => ({
  toolCalls: [{ id, name, input: toolInput }],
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
    sources: [teamSite],
    search: noSearch,
    fetcher: noFetch,
    http: noHttp,
    budget: defaultBudget,
    sourceTimeoutMs: defaultSourceTimeoutMs,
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
      sources: ["companySite"],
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
    [
      "stops without calling a tool",
      [submit({ role: {} }), textOnly("I couldn't finish the Report.")],
      defaultBudget,
      /stopped without submitting a valid Report/,
    ],
    [
      "runs out of steps",
      [submit({ role: {} }), submit({ role: {} }, "call-2")],
      { ...defaultBudget, maxSteps: 2 },
      /Budget ran out \(all 2 Steps were used\) before the agent submitted a valid Report/,
    ],
  ])("is Failed when the agent %s without a valid Report", async (_case, replies, budget, issue) => {
    const { ctx } = setup(replies, { budget });

    const result = await research(input, ctx);

    expect(ResearchResult.parse(result)).toEqual(result);
    expect(result.status).toBe("failed");
    expect(result.report).toBeNull();
    expect(result.issues).toEqual([expect.stringMatching(issue)]);
    expect(result.meta.steps).toBe(2);
  });

  it("emits started, source_run, llm_call, tool_call, verification and finished events for the Job Posting", async () => {
    const { ctx, events } = setup([submit(report)]);

    await research(input, ctx);

    expect(z.array(AgentEvent).parse(events)).toEqual(events);
    expect(events.map((e) => e.type)).toEqual(["started", "source_run", "llm_call", "tool_call", "verification", "finished"]);
    expect(events.every((e) => e.jobId === input.jobId)).toBe(true);
    expect(events).toEqual([
      expect.objectContaining({ type: "started", url: input.url, model: "fake", sources: ["companySite"] }),
      expect.objectContaining({ type: "source_run", source: "companySite", findings: 1 }),
      expect.objectContaining({ type: "llm_call", step: 1, inputTokens: 1000, outputTokens: 200, costUsd: 0 }),
      expect.objectContaining({ type: "tool_call", step: 1, tool: "submit_report", ok: true }),
      expect.objectContaining({ type: "verification", contact: "Lucía Romero", outcome: "verified" }),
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
    const { ctx } = setup([submit(report)], {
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
      id: "ats",
      provides: ["role"],
      run: async () => {
        throw new Error("403 Forbidden");
      },
    };
    const { ctx, events } = setup([submit(report)], { sources: [broken, teamSite] });

    const result = await research(input, ctx);

    expect(result.status).toBe("ok");
    expect(result.issues).toEqual([expect.stringMatching(/ats.*403 Forbidden/)]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "source_run", source: "ats", findings: 0, issue: result.issues[0] }),
    );
  });

  it("adds the Issues a Source returns to the Research Result, keeping its Findings", async () => {
    const blockedPage = "The companySite Source couldn't read https://acmepayments.example/blog: it answered 403 Forbidden.";
    const source: Source = { ...teamSite, run: async () => ({ findings: [teamPage], issues: [blockedPage] }) };
    const { ctx, events, llm } = setup([submit(report)], { sources: [source] });

    const result = await research(input, ctx);

    expect(result.issues).toEqual([blockedPage]);
    expect(events).toContainEqual(expect.objectContaining({ type: "source_run", source: "companySite", findings: 1 }));
    expect(llm.requests[0]?.messages[0]).toMatchObject({ text: expect.stringContaining(teamPage.evidence.url) });
  });

  it("gives up on a Source that runs out of time with an Issue naming it and the limit, aborts its requests, and carries on", async () => {
    let aborted: AbortSignal | undefined;
    const slow: Source = {
      id: "ats",
      provides: ["role"],
      run: (_employer, _postingUrl, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            aborted = signal;
            reject(new Error("The request was aborted"));
          });
        }),
    };
    const { ctx, events } = setup([submit(report)], { sources: [slow, teamSite], sourceTimeoutMs: 20 });

    const result = await research(input, ctx);

    expect(result.status).toBe("ok");
    expect(aborted?.aborted).toBe(true);
    expect(result.issues).toEqual(["The ats Source ran out of time after 0.02s, so its Findings are missing."]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "source_run", source: "ats", findings: 0, issue: result.issues[0] }),
    );
    expect(events).toContainEqual(expect.objectContaining({ type: "source_run", source: "companySite", findings: 1 }));
  });

  it("emits a source_run event for each Source in use", async () => {
    const [page] = findings.filter((f) => f.kind === "page");
    const source: Source = {
      id: "companySite",
      provides: ["people"],
      run: async () => ({ findings: [Finding.parse(page)], issues: [] }),
    };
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
      run: async (employer, _postingUrl, deps) => {
        const [hit] = await deps.search.search(`${employer.company} team`, { maxResults: 1 });
        const page = await deps.fetcher.fetchPage(hit!.url);
        const finding = Finding.parse({
          kind: "page",
          need: "people",
          title: page.title,
          text: page.text,
          evidence: { source: "companySite", url: page.url, fetched: true },
        });
        return { findings: [finding], issues: [] };
      },
    };
    const { ctx, llm } = setup([submit(report)], { sources: [source], search, fetcher });

    await research(input, ctx);

    expect(llm.requests[0]?.messages[0]).toMatchObject({
      role: "user",
      text: expect.stringContaining("Lucía Romero, Head of Payments Platform"),
    });
  });

  describe("web tools", () => {
    const teamPage = "https://acme-payments.example/team";
    const search: SearchProvider = {
      search: async (query) => [{ title: "Acme Payments team", url: teamPage, snippet: `Results for ${query}` }],
    };
    const fetcher: PageFetcher = {
      fetchPage: async (url) => ({ url, title: "Our team", text: "Lucía Romero, Head of Payments Platform", truncated: true }),
    };

    it("offers web_search and web_fetch next to submit_report and sends their results back to the agent", async () => {
      const replies = [
        callTool("web_search", { query: "Acme Payments engineering team" }, "call-1"),
        callTool("web_fetch", { url: teamPage }, "call-2"),
        submit(report, "call-3"),
      ];
      const { ctx, events, llm } = setup(replies, { search, fetcher });

      const result = await research(input, ctx);

      expect(result.status).toBe("ok");
      expect(llm.requests[0]?.tools.map((t) => t.name)).toEqual(["web_search", "web_fetch", "submit_report"]);
      expect(llm.requests[1]?.messages.at(-1)).toMatchObject({
        role: "tool",
        results: [
          {
            toolCallId: "call-1",
            toolName: "web_search",
            output: expect.stringMatching(/Acme Payments team[\s\S]*acme-payments\.example\/team[\s\S]*Results for Acme Payments engineering team/),
          },
        ],
      });
      expect(llm.requests[2]?.messages.at(-1)).toMatchObject({
        role: "tool",
        results: [
          {
            toolCallId: "call-2",
            toolName: "web_fetch",
            output: expect.stringMatching(/Our team[\s\S]*truncated[\s\S]*Lucía Romero, Head of Payments Platform/i),
          },
        ],
      });
      expect(events.filter((e) => e.type === "tool_call")).toEqual([
        expect.objectContaining({
          step: 1,
          tool: "web_search",
          input: { query: "Acme Payments engineering team" },
          ok: true,
          summary: "1 hit",
        }),
        expect.objectContaining({
          step: 2,
          tool: "web_fetch",
          input: { url: teamPage },
          ok: true,
          summary: '"Our team", 39 chars, truncated',
        }),
        expect.objectContaining({ step: 3, tool: "submit_report", ok: true }),
      ]);
    });

    it("sends a failing search or fetch back to the agent as that tool call's error and carries on", async () => {
      const replies = [
        callTool("web_search", { query: "Acme Payments team" }, "call-1"),
        callTool("web_fetch", { url: teamPage }, "call-2"),
        submit(report, "call-3"),
      ];
      const { ctx, events, llm } = setup(replies); // noSearch and noFetch throw

      const result = await research(input, ctx);

      expect(result.status).toBe("ok");
      const [searched, fetched] = events.filter((e) => e.type === "tool_call");
      expect(searched).toMatchObject({ tool: "web_search", ok: false, error: expect.stringContaining("No search in this test") });
      expect(fetched).toMatchObject({ tool: "web_fetch", ok: false, error: expect.stringContaining(`No fetch in this test: ${teamPage}`) });
      expect(llm.requests[1]?.messages.at(-1)).toMatchObject({ role: "tool", results: [{ output: searched?.error }] });
      expect(llm.requests[2]?.messages.at(-1)).toMatchObject({ role: "tool", results: [{ output: fetched?.error }] });
    });

    describe("when web search keeps returning nothing", () => {
      const emptyIssue = "Web search returned nothing for the last 3 searches; SearXNG may be rate-limited.";
      const hit = { title: "Acme Payments team", url: "https://acme-payments.example/team", snippet: "Our team" };
      const searching = (n: number) => callTool("web_search", { query: `Acme Payments query ${n}` }, `call-${n}`);
      const searchOutput = (llm: { requests: { messages: unknown[] }[] }, n: number) => {
        const message = llm.requests[n]?.messages.at(-1) as { results: { output: string }[] };
        return message.results[0]?.output;
      };

      it("records an Issue once and tells the agent to stop searching after 3 empty searches in a row", async () => {
        const replies = [searching(1), searching(2), searching(3), searching(4), submit(report, "call-5")];
        const { ctx, llm } = setup(replies, { search: { search: async () => [] } });

        const result = await research(input, ctx);

        expect(result.issues.filter((issue) => issue === emptyIssue)).toHaveLength(1);
        expect(searchOutput(llm, 2)).not.toMatch(/stop searching/i);
        expect(searchOutput(llm, 3)).toMatch(/stop searching and work with what you have/i);
        expect(searchOutput(llm, 4)).toMatch(/stop searching and work with what you have/i);
      });

      it("starts the count over after a search with hits", async () => {
        const replies = [searching(1), searching(2), searching(3), searching(4), searching(5), submit(report, "call-6")];
        const search: SearchProvider = { search: async (query) => (query.endsWith(" 3") ? [hit] : []) };
        const { ctx, llm } = setup(replies, { search });

        const result = await research(input, ctx);

        expect(result.issues).not.toContain(emptyIssue);
        expect(searchOutput(llm, 5)).toBe('No results for "Acme Payments query 5".');
      });

      it("records the Issue once even when web search goes quiet a second time", async () => {
        const replies = [...[1, 2, 3, 4, 5, 6, 7].map(searching), submit(report, "call-8")];
        const search: SearchProvider = { search: async (query) => (query.endsWith(" 4") ? [hit] : []) };
        const { ctx, llm } = setup(replies, { search });

        const result = await research(input, ctx);

        expect(result.issues.filter((issue) => issue === emptyIssue)).toHaveLength(1);
        expect(searchOutput(llm, 7)).toMatch(/stop searching/i);
      });
    });
  });

  describe("Budget", () => {
    const search: SearchProvider = { search: async () => [] };
    const searching = (id: string) => callTool("web_search", { query: "Acme Payments team" }, id);

    it("offers only submit_report on the last Step, asks for the Report, and keeps a Report submitted then as Partial", async () => {
      const replies = [searching("call-1"), searching("call-2"), submit(report, "call-3")];
      const { ctx, events, llm } = setup(replies, { search, budget: { ...defaultBudget, maxSteps: 3 } });

      const result = await research(input, ctx);

      expect(ResearchResult.parse(result)).toEqual(result);
      expect(result.status).toBe("partial");
      expect(result.report).toEqual(report);
      expect(result.issues).toEqual([expect.stringMatching(/Budget ran out/)]);
      expect(llm.requests.map((r) => r.tools.map((t) => t.name))).toEqual([
        ["web_search", "web_fetch", "submit_report"],
        ["web_search", "web_fetch", "submit_report"],
        ["submit_report"],
      ]);
      expect(llm.requests[2]?.messages.at(-1)).toMatchObject({ role: "user", text: expect.stringMatching(/submit_report/) });
      expect(events.filter((e) => e.type === "budget_hit")).toEqual([
        expect.objectContaining({ exceeded: "steps", steps: 3, costUsd: 0 }),
      ]);
    });

    it("makes the Step after the cost reaches maxCostUsd the last, and is Failed when no Report comes of it", async () => {
      // Claude Sonnet 5.5 at 1000 in + 200 out tokens costs $0.004 a Step, so two Steps reach $0.008.
      const llm = replayLLM([searching("call-1"), searching("call-2"), searching("call-3")], "anthropic:claude-sonnet-5-5");
      const { ctx, events } = setup([], { llm, search, budget: { maxSteps: 30, maxCostUsd: 0.008 } });

      const result = await research(input, ctx);

      expect(ResearchResult.parse(result)).toEqual(result);
      expect(result.status).toBe("failed");
      expect(result.report).toBeNull();
      expect(result.issues).toEqual([expect.stringMatching(/Budget ran out.*cost/)]);
      expect(llm.requests.at(-1)?.tools.map((t) => t.name)).toEqual(["submit_report"]);
      expect(events.filter((e) => e.type === "budget_hit")).toEqual([
        expect.objectContaining({ exceeded: "cost", steps: 3, costUsd: expect.closeTo(0.012, 10) }),
      ]);
      expect(events.filter((e) => e.type === "tool_call").at(-1)).toMatchObject({ step: 3, tool: "web_search", ok: false });
    });

    it("applies only the step limit when the model's cost is unknown", async () => {
      const replies = [searching("call-1"), searching("call-2"), submit(report, "call-3")];
      const llm = replayLLM(replies, "anthropic:claude-unreleased-9");
      const { ctx, events } = setup([], { llm, search, budget: { maxSteps: 3, maxCostUsd: 0.000001 } });

      const result = await research(input, ctx);

      expect(result.status).toBe("partial");
      expect(llm.requests.map((r) => r.tools.length)).toEqual([3, 3, 1]);
      expect(events.filter((e) => e.type === "budget_hit")).toEqual([
        expect.objectContaining({ exceeded: "steps", steps: 3, costUsd: null }),
      ]);
    });
  });

  describe("Verify Contacts", () => {
    const [lucia, daniel] = okResult.report.people;
    const withPeople = (people: unknown[]) => ({ ...report, people });
    const pageSource = (text: string): Source => ({
      id: "companySite",
      provides: ["people"],
      run: async () => ({
        findings: [
          Finding.parse({
            kind: "page",
            need: "people",
            text,
            evidence: { source: "companySite", url: "https://acme-payments.example/team", fetched: true },
          }),
        ],
        issues: [],
      }),
    });
    const verificationEvents = (events: AgentEvent[]) => events.filter((e) => e.type === "verification");

    it("Verifies a Contact named on a page Finding together with the company", async () => {
      const contact = { ...lucia, verification: undefined };
      const source = pageSource("Acme Payments — our team. Lucía Romero, Engineering Manager, Payments Platform.");
      const { ctx, events } = setup([submit(withPeople([contact]))], { sources: [source] });

      const result = await research(input, ctx);

      expect(result.report?.people).toEqual([{ ...lucia, verification: "verified" }]);
      expect(verificationEvents(events)).toEqual([
        expect.objectContaining({ contact: "Lucía Romero", outcome: "verified" }),
      ]);
    });

    it("Verifies a Contact named on a page the agent fetched together with the company, whatever the case, accents or spacing", async () => {
      const teamPage = "https://acme-payments.example/team";
      const fetcher: PageFetcher = {
        fetchPage: async (url) => ({ url, title: "ACME PAYMENTS", text: "Meet LUCIA   romero, our EM.", truncated: false }),
      };
      const contact = { ...lucia, verification: undefined };
      const replies = [callTool("web_fetch", { url: teamPage }, "call-1"), submit(withPeople([contact]), "call-2")];
      const { ctx } = setup(replies, { sources: [], fetcher });

      const result = await research(input, ctx);

      expect(result.report?.people).toEqual([{ ...lucia, verification: "verified" }]);
    });

    it("marks a Contact Unverified when only search snippets name them together with the company", async () => {
      const search: SearchProvider = {
        search: async () => [
          { title: "Daniel Ortiz", url: "https://www.linkedin.com/in/daniel-ortiz-example", snippet: "Technical Recruiter – Acme Payments" },
        ],
      };
      const contact = { ...daniel, verification: "verified" };
      const replies = [callTool("web_search", { query: "Acme Payments recruiter" }, "call-1"), submit(withPeople([contact]), "call-2")];
      const { ctx, events } = setup(replies, { search });

      const result = await research(input, ctx);

      expect(result.report?.people).toEqual([{ ...daniel, verification: "unverified" }]);
      expect(verificationEvents(events)).toEqual([
        expect.objectContaining({ contact: "Daniel Ortiz", outcome: "unverified" }),
      ]);
    });

    it("drops a Contact that appears nowhere the run looked, with an Issue and a verification event", async () => {
      const source = pageSource("Acme Payments — our team. Lucía Romero, Engineering Manager, Payments Platform.");
      const invented = { ...lucia, name: "Pedro Invented", verification: "verified" };
      const { ctx, events } = setup([submit(withPeople([lucia, invented]))], { sources: [source] });

      const result = await research(input, ctx);

      expect(result.report?.people.map((c) => c.name)).toEqual(["Lucía Romero"]);
      expect(result.issues).toEqual([expect.stringMatching(/Pedro Invented/)]);
      expect(verificationEvents(events)).toEqual([
        expect.objectContaining({ contact: "Lucía Romero", outcome: "verified" }),
        expect.objectContaining({ contact: "Pedro Invented", outcome: "dropped", reason: expect.any(String) }),
      ]);
    });

    it.each([
      ["a blank name", "  "],
      ["a name found only inside another name", "Ana Gil"],
    ])("drops a Contact with %s", async (_case, name) => {
      const source = pageSource("Acme Payments — our team. Susana Gil, Staff Engineer.");
      const { ctx } = setup([submit(withPeople([{ ...lucia, name }]))], { sources: [source] });

      const result = await research(input, ctx);

      expect(result.report?.people).toEqual([]);
    });

    it("no longer proposes a dropped Contact as the first to write to", async () => {
      const invented = { ...lucia, name: "Pedro Invented" };
      const submitted = { ...withPeople([invented]), outreach: { ...report.outreach, firstContact: "Pedro Invented" } };
      const { ctx } = setup([submit(submitted)]);

      const result = await research(input, ctx);

      expect(result.report?.outreach).not.toHaveProperty("firstContact");
      expect(result.report?.outreach.angle).toBe(report.outreach.angle);
    });

    it("doesn't take the agent's word that it fetched a page the run never fetched", async () => {
      const claimed = {
        ...lucia,
        evidence: [
          {
            source: "web_fetch",
            url: "https://acme-payments.example/team",
            snippet: "Lucía Romero, Engineering Manager at Acme Payments",
            fetched: true,
          },
        ],
      };
      const { ctx, events } = setup([submit(withPeople([claimed]))], { sources: [] });

      const result = await research(input, ctx);

      expect(result.report?.people).toEqual([]);
      expect(verificationEvents(events)).toEqual([expect.objectContaining({ contact: "Lucía Romero", outcome: "dropped" })]);
    });
  });

  describe("Status", () => {
    const [lucia, daniel] = okResult.report.people;
    const recruiterHit: SearchProvider = {
      search: async () => [{ title: "Daniel Ortiz – Technical Recruiter – Acme Payments", url: daniel!.evidence[0]!.url, snippet: "" }],
    };
    const searchThenSubmit = (submitted: unknown) => [
      callTool("web_search", { query: "Acme Payments recruiter" }, "call-1"),
      submit(submitted, "call-2"),
    ];

    it("is Ok when every section of the Report is present and a Contact is Verified", async () => {
      const { ctx } = setup(searchThenSubmit({ ...report, people: [lucia, daniel] }), { search: recruiterHit });

      const result = await research(input, ctx);

      expect(result.status).toBe("ok");
      expect(result.report?.people.map((c) => c.verification)).toEqual(["verified", "unverified"]);
      expect(result.issues).toEqual([]);
    });

    it("is Partial with an Issue when no Contact is Verified", async () => {
      const { ctx } = setup(searchThenSubmit({ ...report, people: [daniel] }), { search: recruiterHit });

      const result = await research(input, ctx);

      expect(ResearchResult.parse(result)).toEqual(result);
      expect(result.status).toBe("partial");
      expect(result.report?.people).toEqual([daniel]);
      expect(result.issues).toEqual([expect.stringMatching(/no Contact .*Verified/i)]);
    });

    it("is Partial when no Contacts are left after Verify Contacts", async () => {
      const invented = { ...lucia, name: "Pedro Invented" };
      const { ctx } = setup([submit({ ...report, people: [invented] })]);

      const result = await research(input, ctx);

      expect(ResearchResult.parse(result)).toEqual(result);
      expect(result.status).toBe("partial");
      expect(result.report?.people).toEqual([]);
      expect(result.issues).toEqual([
        expect.stringMatching(/Dropped the Contact Pedro Invented/),
        expect.stringMatching(/Report has no Contacts/),
      ]);
    });

    it.each([
      ["the links", { links: [] }, /links/],
      ["what the company does", { company: { ...report.company, what: " " } }, /what the company does/],
      ["the draft message", { outreach: { ...report.outreach, draftMessage: "" } }, /draft message/],
    ])("is Partial when the Report is missing %s", async (_case, missing, issue) => {
      const { ctx } = setup([submit({ ...report, ...missing })]);

      const result = await research(input, ctx);

      expect(result.status).toBe("partial");
      expect(result.issues).toEqual([expect.stringMatching(issue)]);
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

  describe("Ashby", () => {
    const n8nPosting = "https://jobs.ashbyhq.com/n8n/896c58a8-0388-4037-b265-82b15633a568";

    // Answers Ashby's posting API and its job board's organization query with the recorded n8n responses.
    function recordedAshby(): JsonClient & { urls: string[] } {
      const urls: string[] = [];
      return {
        urls,
        getJson: async (url) => {
          urls.push(url);
          if (url === "https://api.ashbyhq.com/posting-api/job-board/n8n?includeCompensation=true") return ashbyBoard;
          throw new Error(`GET ${url} answered 404 Not Found`);
        },
        postJson: async (url, body) => {
          urls.push(url);
          const board = (body as { variables?: { organizationHostedJobsPageName?: string } }).variables?.organizationHostedJobsPageName;
          if (url.startsWith("https://jobs.ashbyhq.com/api/non-user-graphql") && board === "n8n") return ashbyOrganization;
          throw new Error(`POST ${url} answered 404 Not Found`);
        },
      };
    }

    const employerIn = (llm: ReturnType<typeof replayLLM>) => {
      const text = llm.requests[0]?.messages[0]?.role === "user" ? llm.requests[0].messages[0].text : "";
      return JSON.parse(/Employer:\n(\{[\s\S]*?\n\})/.exec(text)?.[1] ?? "null");
    };

    it("identifies the Employer from Ashby's API given only the posting URL, with the domain from the board's homepage link", async () => {
      const { ctx, llm } = setup([submit(report)], { http: recordedAshby() });

      const result = await research({ ...input, url: n8nPosting, pageText: undefined }, ctx);

      expect(result.report).not.toBeNull();
      expect(result.issues).not.toContainEqual(expect.stringMatching(/Ashby|which company/));
      expect(employerIn(llm)).toEqual({
        company: "n8n",
        domain: "n8n.io",
        role: "Senior Product Engineer (TS/NodeJS/Vue)",
        team: "Engineering",
      });
    });

    it.each([
      ["Ashby answers 404 for the job board", "https://jobs.ashbyhq.com/acme-payments/1234", /404 Not Found/],
      ["the job board doesn't list the posting", "https://jobs.ashbyhq.com/n8n/0000-closed", /doesn't list posting 0000-closed/],
    ])("falls back to the page text with an Issue when %s", async (_case, url, why) => {
      const { ctx, llm } = setup([submit(report)], { http: recordedAshby() });

      const result = await research({ ...input, url }, ctx);

      expect(result.status).toBe("ok");
      expect(result.issues).toContainEqual(expect.stringMatching(new RegExp(`Ashby.*${why.source}.*page text instead`)));
      expect(employerIn(llm)).toEqual({ company: "Acme Payments", role: "Senior Backend Engineer" });
    });

    it("is Failed, without calling the LLM, with an Issue for each route when neither Ashby nor the page text gives the Employer", async () => {
      const { ctx, llm } = setup([submit(report)], { http: recordedAshby() });

      const result = await research({ ...input, url: "https://jobs.ashbyhq.com/acme-payments/1234", pageText: undefined }, ctx);

      expect(result.status).toBe("failed");
      expect(result.issues).toEqual([
        expect.stringMatching(/^Couldn't read the Job Posting from Ashby: .*404 Not Found/),
        "Couldn't tell which company the Job Posting is for without page text.",
      ]);
      expect(llm.requests).toHaveLength(0);
    });

    it("leaves the domain empty, with an Issue, when the Ashby board has no homepage link", async () => {
      const ashby = recordedAshby();
      const noHomepage = { data: { organization: { ...ashbyOrganization.data.organization, publicWebsite: null } } };
      const http = { ...ashby, postJson: async () => noHomepage };
      const { ctx, llm } = setup([submit(report)], { http });

      const result = await research({ ...input, url: n8nPosting, pageText: undefined }, ctx);

      expect(employerIn(llm)).toEqual({ company: "n8n", role: "Senior Product Engineer (TS/NodeJS/Vue)", team: "Engineering" });
      expect(result.issues).toContainEqual("Ashby gives no homepage link for n8n, so its domain is unknown.");
    });

    it("gives the agent the ats Source's Findings, salary included, with Evidence pointing at the posting", async () => {
      const { ctx, llm } = setup([submit(report)], { http: recordedAshby(), sources: [atsSource] });

      const result = await research({ ...input, url: n8nPosting, pageText: undefined }, ctx);

      expect(result.issues).not.toContainEqual(expect.stringMatching(/ats Source/));
      const prompt = llm.requests[0]?.messages[0]?.role === "user" ? llm.requests[0].messages[0].text : "";
      const findingsInPrompt = JSON.parse(/Findings:\n(\[[\s\S]*?\n\])/.exec(prompt)?.[1] ?? "[]");
      expect(findingsInPrompt).toContainEqual({
        kind: "fact",
        about: "role",
        field: "salary",
        value: expect.stringContaining("€72.8K – €144.4K"),
        evidence: { source: "ats", url: n8nPosting, fetched: true },
      });
      expect(findingsInPrompt).toContainEqual(expect.objectContaining({ kind: "page", need: "role" }));
    });
  });
});
