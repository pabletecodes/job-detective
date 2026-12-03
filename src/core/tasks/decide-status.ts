import type { Employer, Report, Status } from "../contract.js";
import type { RunState } from "../run.js";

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
// the agent handed it in before it was done. What makes a Report Partial, beyond the Budget, becomes an Issue.
export function decideStatus(
  employer: Employer | null,
  report: Report | null,
  run: Pick<RunState, "issues" | "budgetRanOut">,
): Status {
  if (!employer || !report) return "failed";
  const shortfalls = sections.filter(([, present]) => !present(report)).map(([missing]) => missing);
  // With no Contacts at all, saying none is Verified adds nothing.
  if (report.people.length > 0 && !report.people.some((contact) => contact.verification === "verified")) {
    shortfalls.push("No Contact could be Verified.");
  }
  run.issues.push(...shortfalls);
  return run.budgetRanOut || shortfalls.length > 0 ? "partial" : "ok";
}
