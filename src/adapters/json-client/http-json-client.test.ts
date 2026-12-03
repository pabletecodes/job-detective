import { describe, expect, it } from "vitest";
import board from "../../../test/fixtures/ashby/n8n.job-board.json" with { type: "json" };
import { httpJsonClient } from "./http-json-client.js";

// A fetch that answers every request with the given response and remembers the requests it was given.
function fakeFetch(respond: () => Response | Promise<Response>) {
  const requests: Request[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    requests.push(new Request(input, init));
    return respond();
  };
  return { fetch, requests };
}

const boardUrl = "https://api.ashbyhq.com/posting-api/job-board/n8n";

describe("httpJsonClient", () => {
  it("GETs the URL asking for JSON and returns the parsed body", async () => {
    const { fetch, requests } = fakeFetch(() => Response.json(board));

    const answer = await httpJsonClient({ fetch }).getJson(boardUrl);

    expect(answer).toEqual(board);
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(boardUrl);
    expect(requests[0]?.headers.get("accept")).toBe("application/json");
  });

  it("POSTs the body as JSON and returns the parsed answer", async () => {
    const { fetch, requests } = fakeFetch(() => Response.json({ data: { organization: null } }));

    const answer = await httpJsonClient({ fetch }).postJson("https://jobs.ashbyhq.com/api/non-user-graphql", { query: "{ x }" });

    expect(answer).toEqual({ data: { organization: null } });
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("content-type")).toBe("application/json");
    expect(await requests[0]?.json()).toEqual({ query: "{ x }" });
  });

  it("stops the request, saying so, when the signal it is given aborts", async () => {
    // A fetch that never answers, and gives up only when its request is aborted, as Node's does.
    const fetch: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const controller = new AbortController();

    const answer = httpJsonClient({ fetch }).getJson(boardUrl, { signal: controller.signal });
    controller.abort(new Error("The ats Source ran out of time"));

    await expect(answer).rejects.toThrow(/GET .*n8n failed: it was aborted/);
  });

  it.each([
    ["a status other than 2xx", () => new Response("Not Found", { status: 404, statusText: "Not Found" }), /GET .*n8n failed: it answered 404 Not Found/],
    ["a body that isn't JSON", () => new Response("<html></html>", { headers: { "content-type": "text/html" } }), /GET .*n8n failed: .*not JSON/],
    ["no response at all", () => Promise.reject(new TypeError("fetch failed", { cause: new Error("ECONNREFUSED") })), /GET .*n8n failed: fetch failed: ECONNREFUSED/],
  ])("throws an Error saying what went wrong given %s", async (_case, respond, message) => {
    const { fetch } = fakeFetch(respond);

    await expect(httpJsonClient({ fetch }).getJson(boardUrl)).rejects.toThrow(message);
  });
});
