import type { AgentEvent, Profile } from "./contract.js";
import type { LLMClient } from "./llm.js";
import type { Source } from "./source.js";
import type { PageFetcher, SearchProvider } from "./web.js";

// The cost limit applies only while the model's cost is known.
export type Budget = { maxSteps: number; maxCostUsd: number };

export type BudgetLimit = "steps" | "cost";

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
