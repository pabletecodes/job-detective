import { describe, expect, it } from "vitest";
import recorded from "../../../test/fixtures/web/searxng.acme-payments.json" with { type: "json" };
import { searxngSearch } from "./searxng.js";
import { fetchUntilAborted } from "../../../test/fakes/fetch-until-aborted.js";

// A fetch that answers every request with the given response and remembers the URLs it was asked for.
function fakeFetch(respond: () => Response | Promise<Response>) {
  const urls: URL[] = [];
  const fetch: typeof globalThis.fetch = async (input) => {
    urls.push(new URL(String(input)));
    return respond();
  };
  return { fetch, urls };
}

describe("searxngSearch", () => {
  it("stops the search, saying so, when the signal it is given aborts", async () => {
    const controller = new AbortController();

    const hits = searxngSearch({ baseUrl: "http://localhost:8080", fetch: fetchUntilAborted }).search("Acme Payments", {
      maxResults: 5,
      signal: controller.signal,
    });
    controller.abort(new Error("The companySite Source ran out of time"));

    await expect(hits).rejects.toThrow(/Search for "Acme Payments" failed: .*it was aborted/);
  });

  it("asks SearXNG for JSON results and returns their title, url and snippet", async () => {
    const { fetch, urls } = fakeFetch(() => Response.json(recorded));

    const hits = await searxngSearch({ baseUrl: "http://localhost:8080", fetch }).search("Acme Payments engineering team", {
      maxResults: 10,
    });

    expect(hits).toEqual([
      {
        title: "About us | Acme Payments",
        url: "https://acmepayments.example/about",
        snippet: "Acme Payments builds payment infrastructure for European marketplaces, from Madrid and Berlin.",
      },
      {
        title: "Meet the Payments Platform team - Acme Payments Blog",
        url: "https://acmepayments.example/blog/payments-platform-team",
        snippet: "Lucía Romero, who leads the Payments Platform team, on how we moved settlement to an event log.",
      },
      { title: "Acme Payments · GitHub", url: "https://github.com/acme-payments", snippet: "" },
    ]);
    expect(urls).toHaveLength(1);
    expect(urls[0]?.origin + urls[0]!.pathname).toBe("http://localhost:8080/search");
    expect(urls[0]?.searchParams.get("q")).toBe("Acme Payments engineering team");
    expect(urls[0]?.searchParams.get("format")).toBe("json");
  });

  it("returns at most maxResults hits", async () => {
    const { fetch } = fakeFetch(() => Response.json(recorded));

    const hits = await searxngSearch({ baseUrl: "http://localhost:8080", fetch }).search("Acme Payments", { maxResults: 2 });

    expect(hits.map((h) => h.url)).toEqual([
      "https://acmepayments.example/about",
      "https://acmepayments.example/blog/payments-platform-team",
    ]);
  });

  it("skips a result it can't read and returns the others", async () => {
    const [first, ...rest] = recorded.results;
    const { fetch } = fakeFetch(() => Response.json({ ...recorded, results: [{ ...first, title: null }, ...rest] }));

    const hits = await searxngSearch({ baseUrl: "http://localhost:8080", fetch }).search("Acme", { maxResults: 10 });

    expect(hits.map((h) => h.url)).toEqual(["https://acmepayments.example/blog/payments-platform-team", "https://github.com/acme-payments"]);
  });

  it("keeps a path in the SearXNG URL", async () => {
    const { fetch, urls } = fakeFetch(() => Response.json(recorded));

    await searxngSearch({ baseUrl: "https://search.example/searxng/", fetch }).search("Acme", { maxResults: 1 });

    expect(urls[0]?.pathname).toBe("/searxng/search");
  });

  it.each([
    // SearXNG answers 403 when JSON output isn't turned on in its settings.
    ["SearXNG refuses JSON output", () => new Response("Forbidden", { status: 403, statusText: "FORBIDDEN" }), /403.*JSON/],
    ["SearXNG answers something other than search results", () => new Response("<html></html>"), /unexpected/i],
    [
      "SearXNG can't be reached",
      () => {
        throw new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 127.0.0.1:8080") });
      },
      /localhost:8080.*ECONNREFUSED/,
    ],
  ])("throws an Error saying what went wrong when %s", async (_case, respond, message) => {
    const { fetch } = fakeFetch(respond);

    const searching = searxngSearch({ baseUrl: "http://localhost:8080", fetch }).search("Acme Payments", { maxResults: 5 });

    await expect(searching).rejects.toThrow(/Search for "Acme Payments" failed/);
    await expect(searching).rejects.toThrow(message);
  });
});
