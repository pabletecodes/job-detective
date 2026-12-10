import { MockLanguageModelV4 } from "ai/test";
import { expect, it } from "vitest";
import okResult from "../../../test/fixtures/research-result.ok.json" with { type: "json" };
import { defaultBudget, defaultSourceTimeoutMs, research } from "../../core/research.js";
import { aiSdkLLM } from "./ai-sdk.js";

const report = okResult.report;

type GenerateResult = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;

const toolCallReply = (id: string, input: unknown): GenerateResult => ({
  content: [
    { type: "text", text: "Here is the Report." },
    { type: "tool-call", toolCallId: id, toolName: "submit_report", input: JSON.stringify(input) },
  ],
  finishReason: { unified: "tool-calls", raw: "tool_use" },
  usage: {
    inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 200, text: 200, reasoning: 0 },
  },
  warnings: [],
});

it("hands every tool call back to the agent loop, one model call per Step", async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [toolCallReply("call-1", { role: { title: "Engineer" } }), toolCallReply("call-2", report)],
  });

  const result = await research(
    {
      jobId: "acme-payments-senior-backend",
      url: "https://acmepayments.example/careers/senior-backend-engineer",
      pageText: "Senior Backend Engineer\nCompany: Acme Payments\nMadrid, hybrid.",
    },
    {
      profile: "Backend engineer, 6 years in payments.",
      llm: aiSdkLLM("anthropic:claude-sonnet-5-5", model),
      sources: [],
      ats: [],
      search: { search: async () => [] },
      fetcher: {
        fetchPage: async (url) => {
          throw new Error(`No fetch in this test: ${url}`);
        },
      },
      http: {
        getJson: async (url) => {
          throw new Error(`No HTTP in this test: ${url}`);
        },
        postJson: async (url) => {
          throw new Error(`No HTTP in this test: ${url}`);
        },
      },
      budget: defaultBudget,
      sourceTimeoutMs: defaultSourceTimeoutMs,
      onEvent: () => {},
    },
  );

  // Nothing this run read names the Contacts, so Verify Contacts drops them; the rest is the agent's Report.
  const { firstContact: _dropped, ...outreach } = report.outreach;
  expect(result.report).toEqual({ ...report, people: [], outreach });
  expect(result.meta).toMatchObject({ steps: 2, inputTokens: 2000, outputTokens: 400 });
  expect(result.meta.costUsd).toBeCloseTo(0.008, 10);

  expect(model.doGenerateCalls).toHaveLength(2);
  const [first, second] = model.doGenerateCalls;
  expect(first?.tools).toEqual([
    expect.objectContaining({ type: "function", name: "web_search" }),
    expect.objectContaining({ type: "function", name: "web_fetch" }),
    expect.objectContaining({ type: "function", name: "submit_report" }),
  ]);
  expect(second?.prompt.slice(-2)).toEqual([
    expect.objectContaining({
      role: "assistant",
      content: [
        expect.objectContaining({ type: "text", text: "Here is the Report." }),
        expect.objectContaining({ type: "tool-call", toolCallId: "call-1", toolName: "submit_report" }),
      ],
    }),
    expect.objectContaining({
      role: "tool",
      content: [
        expect.objectContaining({
          type: "tool-result",
          toolCallId: "call-1",
          output: { type: "text", value: expect.stringMatching(/invalid/i) },
        }),
      ],
    }),
  ]);
});
