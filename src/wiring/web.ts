import { readablePageFetcher } from "../adapters/page-fetcher/readability.js";
import { searxngSearch } from "../adapters/search/searxng.js";
import type { PageFetcher, SearchProvider } from "../core/web.js";

const searxngUrl = "http://localhost:8080";

// The SearchProvider: the SearXNG instance at SEARXNG_URL, or a local one.
export function buildSearch(env: Record<string, string | undefined>): SearchProvider {
  return searxngSearch({ baseUrl: env.SEARXNG_URL ?? searxngUrl });
}

// The PageFetcher. It takes no settings yet; it is built here so every entry point gets the same one.
export function buildPageFetcher(): PageFetcher {
  return readablePageFetcher();
}
