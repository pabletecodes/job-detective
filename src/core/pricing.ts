// US dollars per million tokens, by `provider:model`. Anthropic's first-party API rates.
const pricePerMillionTokens: Record<string, { input: number; output: number }> = {
  "anthropic:claude-fable-5-1": { input: 10, output: 50 },
  "anthropic:claude-opus-5-5": { input: 4, output: 20 },
  "anthropic:claude-opus-5": { input: 5, output: 25 },
  "anthropic:claude-sonnet-5-5": { input: 2, output: 10 },
  "anthropic:claude-sonnet-5": { input: 2, output: 10 },
  "anthropic:claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

// Providers that cost nothing to call: models running locally, and the fake that replays recorded replies.
const freeProviders = ["ollama", "fake"];

// What one LLM call cost: 0 for a free provider, null when the model's price is unknown.
export function costOf(model: string, usage: { inputTokens: number; outputTokens: number }): number | null {
  const [provider] = model.split(":");
  if (freeProviders.includes(provider!)) return 0;
  const price = pricePerMillionTokens[model];
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
