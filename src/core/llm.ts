// Our own LLM interface (ADR-0002): tools carry no `execute`, so every tool call comes back to the loop.

export type ToolCall = { id: string; name: string; input: unknown };

export type ToolResult = { toolCallId: string; toolName: string; output: string };

export type Message =
  | { role: "user"; text: string }
  | { role: "assistant"; text?: string; toolCalls: ToolCall[] }
  | { role: "tool"; results: ToolResult[] };

export type ToolSpec = { name: string; description: string; inputSchema: Record<string, unknown> };

export type LLMRequest = { system: string; messages: Message[]; tools: ToolSpec[] };

export type LLMReply = {
  text?: string;
  toolCalls: ToolCall[];
  inputTokens: number;
  outputTokens: number;
  // null when the model's price is unknown; 0 for local models.
  costUsd: number | null;
};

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
