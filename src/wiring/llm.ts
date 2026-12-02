import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
import { aiSdkLLM } from "../adapters/ai-sdk-llm.js";
import { type LLMClient, LLMReply, replayLLM } from "../core/llm.js";

const ollamaBaseUrl = "http://localhost:11434/v1";

const supported = "`anthropic:<model>`, `ollama:<model>`, `openai-compatible:<model>` or `fake:<recorded replies file>`";

// Builds the LLMClient from the `provider:model` setting in LLM_MODEL, with LLM_BASE_URL and ANTHROPIC_API_KEY.
export async function buildLLMClient(env: Record<string, string | undefined>, cwd: string): Promise<LLMClient> {
  const setting = env.LLM_MODEL;
  if (!setting) throw new Error(`Set LLM_MODEL to \`provider:model\`: ${supported}.`);
  const [provider, ...rest] = setting.split(":");
  const model = rest.join(":");
  if (!model) throw new Error(`LLM_MODEL "${setting}" names no model. Use \`provider:model\`: ${supported}.`);

  switch (provider) {
    case "anthropic": {
      if (!env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY to use an `anthropic:` model.");
      return aiSdkLLM(setting, createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(model));
    }
    case "ollama": {
      const baseURL = env.LLM_BASE_URL ?? ollamaBaseUrl;
      return aiSdkLLM(setting, createOpenAICompatible({ name: "ollama", baseURL })(model));
    }
    case "openai-compatible": {
      if (!env.LLM_BASE_URL) throw new Error("Set LLM_BASE_URL to use an `openai-compatible:` model.");
      return aiSdkLLM(setting, createOpenAICompatible({ name: "openai-compatible", baseURL: env.LLM_BASE_URL })(model));
    }
    case "fake": {
      const replies = z.array(LLMReply).parse(JSON.parse(await readFile(resolve(cwd, model), "utf8")));
      return replayLLM(replies);
    }
    default:
      throw new Error(`Unsupported LLM_MODEL "${setting}". Use ${supported}.`);
  }
}
