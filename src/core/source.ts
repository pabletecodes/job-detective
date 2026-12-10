import type { Ats } from "./ats.js";
import type { Employer, Finding, Need } from "./contract.js";
import type { JsonClient, PageFetcher, SearchProvider } from "./web.js";

// What a Source may use from the outside world, and the ATSs it can read postings from. `signal` aborts when the Source runs out of time;
// a Source passes it on with its requests so they stop too.
export type SourceDeps = { search: SearchProvider; fetcher: PageFetcher; http: JsonClient; ats: Ats[]; signal: AbortSignal };

// What a Source found, and the Issues it hit on the way, such as a page that was blocked or gone.
export type SourceResult = { findings: Finding[]; issues: string[] };

// Adding a Source means adding one module and registering it (ADR-0001).
// `run` returns what went wrong as Issues rather than throwing, so it keeps whatever it already found.
export interface Source {
  id: string;
  provides: Need[];
  run(employer: Employer, postingUrl: string, deps: SourceDeps): Promise<SourceResult>;
}
