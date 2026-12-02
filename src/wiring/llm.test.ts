import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLMRequest } from "../core/llm.js";
import { buildLLMClient } from "./llm.js";

const request: LLMRequest = {
  system: "You research Job Postings.",
  messages: [{ role: "user", text: "Research this one." }],
  tools: [{ name: "submit_report", description: "Submit the Report.", inputSchema: { type: "object" } }],
};

const anthropicReply = {
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content: [{ type: "tool_use", id: "toolu_1", name: "submit_report", input: { ok: true } }],
  stop_reason: "tool_use",
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
};

const openAIReply = {
  id: "chatcmpl-1",
  object: "chat.completion",
  created: 0,
  model: "some-model",
  choices: [
    {
      index: 0,
      message: {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "call_1", type: "function", function: { name: "submit_report", arguments: '{"ok":true}' } }],
      },
      finish_reason: "tool_calls",
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
};

// Answers every HTTP request with `reply` and remembers what was sent.
function stubFetch(reply: unknown) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(reply), { headers: { "content-type": "application/json" } });
  });
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buildLLMClient builds the client LLM_MODEL names", () => {
  it.each([
    [
      "anthropic:",
      { LLM_MODEL: "anthropic:claude-opus-5-5", ANTHROPIC_API_KEY: "sk-test" },
      anthropicReply,
      "https://api.anthropic.com/v1/messages",
      "claude-opus-5-5",
    ],
    ["ollama:", { LLM_MODEL: "ollama:qwen3:8b" }, openAIReply, "http://localhost:11434/v1/chat/completions", "qwen3:8b"],
    [
      "ollama: at LLM_BASE_URL",
      { LLM_MODEL: "ollama:qwen3:8b", LLM_BASE_URL: "http://gpu-box:11434/v1" },
      openAIReply,
      "http://gpu-box:11434/v1/chat/completions",
      "qwen3:8b",
    ],
    [
      "openai-compatible: at LLM_BASE_URL",
      { LLM_MODEL: "openai-compatible:some-model", LLM_BASE_URL: "http://localhost:1234/v1" },
      openAIReply,
      "http://localhost:1234/v1/chat/completions",
      "some-model",
    ],
  ])("%s", async (_case, env, reply, url, modelId) => {
    const sent = stubFetch(reply);

    const llm = await buildLLMClient(env, process.cwd());
    const answer = await llm.generate(request);

    expect(llm.model).toBe(env.LLM_MODEL);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url, body: { model: modelId } });
    expect(answer).toMatchObject({
      toolCalls: [{ name: "submit_report", input: { ok: true } }],
      inputTokens: 10,
      outputTokens: 5,
    });
  });

  it("sends ANTHROPIC_API_KEY to Anthropic", async () => {
    const sent = stubFetch(anthropicReply);

    const llm = await buildLLMClient({ LLM_MODEL: "anthropic:claude-opus-5-5", ANTHROPIC_API_KEY: "sk-test" }, ".");
    await llm.generate(request);

    expect(sent[0]?.headers.get("x-api-key")).toBe("sk-test");
  });

  it.each([
    ["no LLM_MODEL", {}, /LLM_MODEL/],
    ["no model after the provider", { LLM_MODEL: "anthropic:" }, /provider:model/],
    ["anthropic: without ANTHROPIC_API_KEY", { LLM_MODEL: "anthropic:claude-opus-5-5" }, /ANTHROPIC_API_KEY/],
    ["openai-compatible: without LLM_BASE_URL", { LLM_MODEL: "openai-compatible:some-model" }, /LLM_BASE_URL/],
    ["an unknown provider", { LLM_MODEL: "mistral:large" }, /anthropic:.*ollama:.*openai-compatible:/],
  ])("refuses %s", async (_case, env, message) => {
    await expect(buildLLMClient(env, ".")).rejects.toThrow(message);
  });
});
