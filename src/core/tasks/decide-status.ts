import type { Employer, Report, Status } from "../contract.js";

const filled = (...texts: string[]) => texts.every((text) => text.trim() !== "");

// Each section of a Report, as the Issue that says it is missing, and whether it is present.
const sections: [missing: string, present: (report: Report) => boolean][] = [
  ["The Report has no role title or summary.", ({ role }) => filled(role.title, role.summary)],
  ["The Report has no company name or description of what the company does.", ({ company }) => filled(company.name, company.what)],
  ["The Report has no Contacts.", ({ people }) => people.length > 0],
  ["The Report has no Outreach angle or draft message.", ({ outreach }) => filled(outreach.angle, outreach.draftMessage)],
  ["The Report has no links to check by hand.", ({ links }) => links.length > 0],
];

// Ok needs every section of the Report and a Verified Contact. A Report from a run whose Budget ran out is Partial:
// the agent handed it in before it was done. Comes with the Issues that say what else made the Report Partial.
export function decideStatus(
  employer: Employer | null,
  report: Report | null,
  budgetRanOut: boolean,
): { status: Status; issues: string[] } {
  if (!employer || !report) return { status: "failed", issues: [] };
  const shortfalls = sections.filter(([, present]) => !present(report)).map(([missing]) => missing);
  // With no Contacts at all, saying none is Verified adds nothing.
  if (report.people.length > 0 && !report.people.some((contact) => contact.verification === "verified")) {
    shortfalls.push("No Contact could be Verified.");
  }
  return { status: budgetRanOut || shortfalls.length > 0 ? "partial" : "ok", issues: shortfalls };
}
