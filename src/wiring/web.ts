import { httpJsonClient } from "../adapters/json-client/http-json-client.js";
import { httpPageFetcher } from "../adapters/page-fetcher/http-page-fetcher.js";
import { searxngSearch } from "../adapters/search/searxng.js";
import type { JsonClient, PageFetcher, SearchProvider } from "../core/web.js";

// The SearXNG instance web search goes through: the one at SEARXNG_URL, or a local one.
export function searxngUrl(env: Record<string, string | undefined>): string {
  return env.SEARXNG_URL ?? "http://localhost:8080";
}

// The SearchProvider: the SearXNG instance at `searxngUrl(env)`.
export function buildSearch(env: Record<string, string | undefined>): SearchProvider {
  return searxngSearch({ baseUrl: searxngUrl(env) });
}

// The PageFetcher. It takes no settings yet; it is built here so every entry point gets the same one.
export function buildPageFetcher(): PageFetcher {
  return httpPageFetcher();
}

// The JsonClient, for ATS APIs. Like the PageFetcher, it takes no settings yet.
export function buildJsonClient(): JsonClient {
  return httpJsonClient();
}
