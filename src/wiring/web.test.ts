import { afterEach, expect, it, vi } from "vitest";
import { buildSearch } from "./web.js";

// Answers every HTTP request with no search results and remembers the URLs asked for.
function stubFetch() {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string | URL) => {
    urls.push(String(url));
    return Response.json({ results: [] });
  });
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ["a local SearXNG by default", {}, "http://localhost:8080/search?"],
  ["the SearXNG at SEARXNG_URL", { SEARXNG_URL: "http://searxng.lan:8888" }, "http://searxng.lan:8888/search?"],
])("buildSearch searches %s", async (_case, env, prefix) => {
  const urls = stubFetch();

  await buildSearch(env).search("Acme Payments", { maxResults: 5 });

  expect(urls).toEqual([expect.stringMatching(new RegExp(`^${prefix.replace(/[.?]/g, "\\$&")}`))]);
});
