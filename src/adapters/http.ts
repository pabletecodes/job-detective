import { messageOf } from "../core/run.js";

// Node's fetch says only "fetch failed"; the reason (DNS, refused, timeout) is in its cause.
export function describeFetchError(error: unknown): string {
  if (error instanceof DOMException && error.name === "TimeoutError") return "timed out";
  const cause = error instanceof Error && error.cause !== undefined ? `: ${messageOf(error.cause)}` : "";
  return `${messageOf(error)}${cause}`;
}
