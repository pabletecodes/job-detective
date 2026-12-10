import type { Ats } from "./ats.js";
import type { AgentEvent, Profile } from "./contract.js";
import type { LLMClient } from "./llm.js";
import type { Source } from "./source.js";
import type { JsonClient, PageFetcher, SearchProvider } from "./web.js";

// The cost limit applies only while the model's cost is known.
export type Budget = { maxSteps: number; maxCostUsd: number };

export const defaultBudget: Budget = { maxSteps: 30, maxCostUsd: 0.5 };

// How long each Source may take before the run carries on without it.
export const defaultSourceTimeoutMs = 30_000;

// Everything a Research Run needs comes in here; the core never reads the environment.
export type ResearchContext = {
  profile: Profile;
  llm: LLMClient;
  sources: Source[];
  // The ATSs whose postings identifying the Employer can read from their API.
  ats: Ats[];
  search: SearchProvider;
  fetcher: PageFetcher;
  http: JsonClient;
  budget: Budget;
  sourceTimeoutMs: number;
  onEvent: (event: AgentEvent) => void;
};
