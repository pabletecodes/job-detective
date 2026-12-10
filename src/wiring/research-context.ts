import type { AgentEvent, Profile } from "../core/contract.js";
import { defaultBudget, defaultSourceTimeoutMs, type ResearchContext } from "../core/context.js";
import { supportedAts } from "./ats.js";
import { buildLLMClient } from "./llm.js";
import { selectSources } from "./sources.js";
import { buildJsonClient, buildPageFetcher, buildSearch } from "./web.js";

// The ResearchContext every entry point runs a Research Run with, built from the settings.
// `cwd` is where a `fake:` model's recorded replies file is resolved from.
export async function buildResearchContext(
  env: Record<string, string | undefined>,
  cwd: string,
  { profile, onEvent }: { profile: Profile; onEvent: (event: AgentEvent) => void },
): Promise<ResearchContext> {
  return {
    profile,
    llm: await buildLLMClient(env, cwd),
    sources: selectSources(env.SOURCES),
    ats: supportedAts,
    search: buildSearch(env),
    fetcher: buildPageFetcher(),
    http: buildJsonClient(),
    budget: defaultBudget,
    sourceTimeoutMs: defaultSourceTimeoutMs,
    onEvent,
  };
}
