import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { type LLMClient, replayLLM } from "../core/llm.js";

const RecordedReplies = z.array(
  z.object({
    text: z.string().optional(),
    toolCalls: z.array(z.object({ id: z.string(), name: z.string(), input: z.unknown() })),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    costUsd: z.number().nonnegative().nullable(),
  }),
);

// Builds the LLMClient from a `provider:model` setting. Only `fake:<recorded replies file>` exists so far.
export async function buildLLMClient(setting: string | undefined, cwd: string): Promise<LLMClient> {
  if (!setting) throw new Error("Set LLM_MODEL to `provider:model`, such as `fake:replies.json`.");
  const [provider, ...rest] = setting.split(":");
  const model = rest.join(":");
  if (provider === "fake" && model) {
    const replies = RecordedReplies.parse(JSON.parse(await readFile(resolve(cwd, model), "utf8")));
    return replayLLM(replies);
  }
  throw new Error(`Unsupported LLM_MODEL "${setting}". Only \`fake:<recorded replies file>\` is supported so far.`);
}
