import { z } from "zod";
import { CostUsd } from "./contract.js";

// Our own LLM interface (ADR-0002): tools carry no `execute`, so every tool call comes back to the loop.

export type ToolCall = LLMReply["toolCalls"][number];

export type ToolResult = { toolCallId: string; toolName: string; output: string };

export type Message =
  | { role: "user"; text: string }
  | { role: "assistant"; text?: string; toolCalls: ToolCall[] }
  | { role: "tool"; results: ToolResult[] };

export type ToolSpec = { name: string; description: string; inputSchema: Record<string, unknown> };

export type LLMRequest = { system: string; messages: Message[]; tools: ToolSpec[] };

export const LLMReply = z.object({
  text: z.string().optional(),
  toolCalls: z.array(z.object({ id: z.string(), name: z.string(), input: z.unknown() })),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costUsd: CostUsd,
});
export type LLMReply = z.infer<typeof LLMReply>;

export interface LLMClient {
  // As `provider:model`, recorded in the Research Result.
  readonly model: string;
  generate(request: LLMRequest): Promise<LLMReply>;
}

// Replays recorded replies in order, so the agent runs without network access or cost.
export function replayLLM(replies: LLMReply[], model = "fake"): LLMClient & { requests: LLMRequest[] } {
  const requests: LLMRequest[] = [];
  return {
    model,
    requests,
    async generate(request) {
      const reply = replies[requests.length];
      requests.push(request);
      if (!reply) throw new Error(`The fake LLM has no recorded reply for call ${requests.length}`);
      return reply;
    },
  };
}
