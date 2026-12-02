import type { Employer, Report, Status } from "../contract.js";

export function decideStatus(employer: Employer | null, report: Report | null): Status {
  return employer && report ? "ok" : "failed";
}
