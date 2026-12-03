import type { Report } from "../contract.js";
import type { RunState } from "../run.js";

// Contacts pass through unchanged for now; they will be checked against the pages fetched and the search hits.
export function verifyContacts(report: Report, _run: Pick<RunState, "fetchedPages" | "searchHits">): Report {
  return report;
}
