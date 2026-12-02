import type { AgentEvent } from "../core/contract.js";

const cost = (usd: number | null) => (usd === null ? "unknown cost" : `$${usd.toFixed(4)}`);

// One line of progress per Trace event.
export function formatEvent(event: AgentEvent): string {
  const time = event.ts.slice(11, 19);
  switch (event.type) {
    case "started":
      return `${time} started ${event.url} with ${event.model} (Sources: ${event.sources.join(", ") || "none"})`;
    case "source_run":
      return `${time} source ${event.source}: ${event.findings} Findings in ${event.durationMs}ms${event.issue ? ` (${event.issue})` : ""}`;
    case "llm_call":
      return `${time} step ${event.step}: LLM call, ${event.inputTokens} in / ${event.outputTokens} out tokens, ${cost(event.costUsd)}`;
    case "tool_call":
      return `${time} step ${event.step}: ${event.tool} ${event.ok ? "ok" : "failed"}`;
    case "verification":
      return `${time} ${event.contact}: ${event.outcome}${event.reason ? ` (${event.reason})` : ""}`;
    case "budget_hit":
      return `${time} Budget ran out (${event.exceeded}) after ${event.steps} steps, ${cost(event.costUsd)}`;
    case "finished":
      return `${time} finished: ${event.status} in ${event.durationMs}ms`;
  }
}
