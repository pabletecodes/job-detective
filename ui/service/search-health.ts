import { describeFetchError, statusOf } from "../../src/adapters/http.js";
import { searxngUrl } from "../../src/wiring/web.js";

// Whether web search is reachable, and if not, why, in a few words for the job seeker.
export type SearchHealth = { reachable: true } | { reachable: false; reason: string };

const defaultTimeoutMs = 2_000;

// Asks the SearXNG instance at SEARXNG_URL (or the local default) whether it is up.
// It never throws: anything that stops an answer within the timeout makes search unreachable.
export async function searchHealth(
  env: Record<string, string | undefined>,
  { timeoutMs = defaultTimeoutMs }: { timeoutMs?: number } = {},
): Promise<SearchHealth> {
  const baseUrl = searxngUrl(env);
  const unreachable = (why: string): SearchHealth => ({
    reachable: false,
    reason: `Web search isn't reachable: SearXNG at ${baseUrl} ${why}.`,
  });

  try {
    const url = new URL("healthz", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    await response.body?.cancel();
    return response.ok ? { reachable: true } : unreachable(`answered ${statusOf(response)}`);
  } catch (error) {
    return unreachable(`didn't answer (${describeFetchError(error)})`);
  }
}
