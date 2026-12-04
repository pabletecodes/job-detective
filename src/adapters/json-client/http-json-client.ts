import type { JsonClient, RequestOptions } from "../../core/web.js";
import { fetchOrFail, statusOf, userAgent } from "../http.js";

// A JsonClient over plain HTTP, for public APIs that need no key.
export function httpJsonClient({ fetch = globalThis.fetch }: { fetch?: typeof globalThis.fetch } = {}): JsonClient {
  async function request(method: "GET" | "POST", url: string, body: unknown, { signal }: RequestOptions = {}): Promise<unknown> {
    const fail = (why: string) => new Error(`${method} ${url} failed: ${why}`);

    const headers: Record<string, string> = { "user-agent": userAgent, accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    const init = { method, headers, signal, ...(body !== undefined && { body: JSON.stringify(body) }) };
    const response = await fetchOrFail(fetch, url, init, fail);
    if (!response.ok) throw fail(`it answered ${statusOf(response)}`);
    try {
      return await response.json();
    } catch {
      throw fail("its answer is not JSON");
    }
  }

  return {
    getJson: (url, options) => request("GET", url, undefined, options),
    postJson: (url, body, options) => request("POST", url, body, options),
  };
}
