import type { AgentEvent, Profile } from "./contract.js";
import type { LLMClient } from "./llm.js";
import type { Source } from "./source.js";
import type { PageFetcher, SearchProvider } from "./web.js";

// Only maxSteps is enforced so far; the cost limit and Partial on running out come with the Budget ticket.
export type Budget = { maxSteps: number; maxCostUsd: number };

export const defaultBudget: Budget = { maxSteps: 30, maxCostUsd: 0.5 };

// Everything a Research Run needs comes in here; the core never reads the environment.
export type ResearchContext = {
  profile: Profile;
  llm: LLMClient;
  sources: Source[];
  search: SearchProvider;
  fetcher: PageFetcher;
  budget: Budget;
  onEvent: (event: AgentEvent) => void;
};
