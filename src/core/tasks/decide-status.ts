import type { Employer, Report, Status } from "../contract.js";

// A Report from a run whose Budget ran out is Partial: the agent handed it in before it was done.
export function decideStatus(employer: Employer | null, report: Report | null, budgetRanOut: boolean): Status {
  if (!employer || !report) return "failed";
  return budgetRanOut ? "partial" : "ok";
}
