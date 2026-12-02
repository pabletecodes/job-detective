import { z } from "zod";
import type { SearchHit, SearchProvider } from "../core/web.js";
import { describeFetchError } from "./http.js";

const SearxngResponse = z.object({
  results: z.array(z.object({ url: z.string(), title: z.string(), content: z.string().optional() })),
});

// A SearchProvider over a SearXNG instance's JSON API. No API key, no cost.
export function searxngSearch(baseUrl: string, fetch: typeof globalThis.fetch = globalThis.fetch): SearchProvider {
  return {
    async search(query, { maxResults }) {
      const url = new URL("search", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
      url.searchParams.set("q", query);
      url.searchParams.set("format", "json");
      const fail = (why: string) => new Error(`Search for "${query}" failed: ${why}`);

      let response: Response;
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      } catch (error) {
        throw fail(`couldn't reach SearXNG at ${baseUrl}: ${describeFetchError(error)}`);
      }
      if (response.status === 403) {
        throw fail(`SearXNG answered 403 ${response.statusText}. Turn on JSON output under search.formats in its settings.yml.`);
      }
      if (!response.ok) throw fail(`SearXNG answered ${response.status} ${response.statusText}`);

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = undefined;
      }
      const parsed = SearxngResponse.safeParse(body);
      if (!parsed.success) throw fail("SearXNG answered with an unexpected response, not JSON search results");

      return parsed.data.results
        .slice(0, maxResults)
        .map((r): SearchHit => ({ title: r.title, url: r.url, snippet: r.content ?? "" }));
    },
  };
}
