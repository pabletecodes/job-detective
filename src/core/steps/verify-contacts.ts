import type { Report } from "../contract.js";

// Contacts pass through unchanged for now.
export function verifyContacts(report: Report): Report {
  return report;
}
