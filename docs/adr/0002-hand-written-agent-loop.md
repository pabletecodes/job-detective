# Hand-written agent loop over a provider-agnostic client

We write the agent loop ourselves and use the Vercel AI SDK only to translate messages, tool calls and token usage between providers. Tools are given to the SDK without `execute`, so every tool call comes back to our loop to run, record in the Trace and count against the Budget. This keeps every step visible and lets the same agent run on Claude or on a local model.

## Considered Options

- **The SDK's automatic tool loop**: less code, but it hides the individual steps, which makes Budget enforcement and Traces harder.
- **The Anthropic SDK directly**: ties us to Claude and rules out local models.
- **Claude's server-side tools** (web search/fetch): kept only as a comparison baseline, because their steps never appear in our Trace.
