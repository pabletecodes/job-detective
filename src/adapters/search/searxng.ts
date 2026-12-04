import { z } from "zod";
import type { SearchHit, SearchProvider } from "../../core/web.js";
import { fetchOrFail, statusOf } from "../http.js";

const SearxngResponse = z.object({ results: z.array(z.unknown()) });

const SearxngResult = z.object({ url: z.string(), title: z.string(), content: z.string().optional() });

// A SearchProvider over a SearXNG instance's JSON API. No API key, no cost.
export function searxngSearch({
  baseUrl,
  fetch = globalThis.fetch,
}: {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
}): SearchProvider {
  return {
    async search(query, { maxResults, signal }) {
      const fail = (why: string) => new Error(`Search for "${query}" failed: ${why}`);

      const url = new URL("search", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
      url.searchParams.set("q", query);
      url.searchParams.set("format", "json");
      const response = await fetchOrFail(fetch, url, { signal }, (why) => fail(`couldn't reach SearXNG at ${baseUrl}: ${why}`));
      if (response.status === 403) {
        throw fail(
          `SearXNG answered ${statusOf(response)}. If JSON output isn't turned on, add json to search.formats in its settings.yml.`,
        );
      }
      if (!response.ok) throw fail(`SearXNG answered ${statusOf(response)}`);

      const parsed = SearxngResponse.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) throw fail("SearXNG answered with an unexpected response, not JSON search results");

      // A result missing its title or url is skipped rather than failing the whole search.
      return parsed.data.results
        .flatMap((result) => {
          const parsedResult = SearxngResult.safeParse(result);
          return parsedResult.success ? [parsedResult.data] : [];
        })
        .slice(0, Math.max(0, maxResults))
        .map((r): SearchHit => ({ title: r.title, url: r.url, snippet: r.content ?? "" }));
    },
  };
}
