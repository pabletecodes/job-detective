import { messageOf } from "../core/run.js";

const timeoutMs = 15_000;

// `fetch` with a timeout, where not getting a response at all throws `fail(why)`.
export async function fetchOrFail(
  fetch: typeof globalThis.fetch,
  url: string | URL,
  init: RequestInit,
  fail: (why: string) => Error,
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw fail(describeFetchError(error));
  }
}

// Node's fetch says only "fetch failed"; the reason (DNS, refused, timeout) is in its cause.
export function describeFetchError(error: unknown): string {
  if (error instanceof DOMException && error.name === "TimeoutError") return "timed out";
  const cause = error instanceof Error && error.cause !== undefined ? `: ${messageOf(error.cause)}` : "";
  return `${messageOf(error)}${cause}`;
}

export const statusOf = (response: Response) => `${response.status} ${response.statusText}`.trim();
