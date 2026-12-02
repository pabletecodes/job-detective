import { generateText, jsonSchema, type LanguageModel, type ModelMessage, tool, type ToolSet } from "ai";
import type { LLMClient, Message, ToolSpec } from "../../core/llm.js";

// An LLMClient over the Vercel AI SDK. Tools are given without `execute`, so the SDK runs a single
// model call and every tool call comes back to our agent loop (ADR-0002).
export function aiSdkLLM(model: string, languageModel: LanguageModel): LLMClient {
  return {
    model,
    async generate({ system, messages, tools }) {
      const result = await generateText({
        model: languageModel,
        system,
        messages: messages.map(toModelMessage),
        tools: toToolSet(tools),
      });
      return {
        text: result.text || undefined,
        toolCalls: result.toolCalls.map((call) => ({ id: call.toolCallId, name: call.toolName, input: call.input })),
        inputTokens: result.usage.inputTokens ?? 0,
        outputTokens: result.usage.outputTokens ?? 0,
      };
    },
  };
}

function toToolSet(tools: ToolSpec[]): ToolSet {
  return Object.fromEntries(
    tools.map((spec) => [spec.name, tool({ description: spec.description, inputSchema: jsonSchema(spec.inputSchema) })]),
  );
}

function toModelMessage(message: Message): ModelMessage {
  switch (message.role) {
    case "user":
      return { role: "user", content: message.text };
    case "assistant":
      return {
        role: "assistant",
        content: [
          ...(message.text ? [{ type: "text" as const, text: message.text }] : []),
          ...message.toolCalls.map((call) => ({
            type: "tool-call" as const,
            toolCallId: call.id,
            toolName: call.name,
            input: call.input,
          })),
        ],
      };
    case "tool":
      return {
        role: "tool",
        content: message.results.map((result) => ({
          type: "tool-result" as const,
          toolCallId: result.toolCallId,
          toolName: result.toolName,
          output: { type: "text" as const, value: result.output },
        })),
      };
  }
}
