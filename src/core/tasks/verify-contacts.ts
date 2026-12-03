import type { Report } from "../contract.js";
import type { Seen } from "../run.js";

// Contacts pass through unchanged for now; they will be checked against the pages and snippets the agent saw.
export function verifyContacts(report: Report, _seen: Seen): Report {
  return report;
}
