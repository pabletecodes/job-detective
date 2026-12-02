import type { Employer, Finding, Need } from "./contract.js";

// What a Source may use from the outside world. Empty until the first Source needs something.
export type SourceDeps = Record<string, never>;

// Adding a Source means adding one module and registering it (ADR-0001).
export interface Source {
  id: string;
  provides: Need[];
  run(employer: Employer, deps: SourceDeps): Promise<Finding[]>;
}
