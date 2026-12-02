import type { Employer, Finding, Need } from "./contract.js";
import type { PageFetcher, SearchProvider } from "./web.js";

// What a Source may use from the outside world.
export type SourceDeps = { search: SearchProvider; fetcher: PageFetcher };

// Adding a Source means adding one module and registering it (ADR-0001).
export interface Source {
  id: string;
  provides: Need[];
  run(employer: Employer, deps: SourceDeps): Promise<Finding[]>;
}
