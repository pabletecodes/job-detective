import type { Report } from "./contract.js";
import type { JsonClient, RequestOptions } from "./web.js";

type WorkMode = NonNullable<Report["role"]["workMode"]>;

// The role as an ATS publishes it, already in the Report's terms.
export type AtsRole = {
  title: string;
  team?: string;
  locations: string[];
  workMode?: WorkMode;
  // One readable line, such as "€72.8K – €144.4K (Southern Europe: €81.9K – €113.1K; …)". None when the posting hides it.
  salary?: string;
  description?: string;
};

// The company behind an ATS's job board.
export type AtsCompany = { name: string; website?: string };

// An ATS whose job boards host Job Postings, read through its API. Each ATS is an adapter, listed in the wiring.
// Each read throws an Error saying why when the ATS can't be reached or doesn't list the posting.
export interface Ats {
  // For Issues, such as "Ashby".
  name: string;
  handles(url: string): boolean;
  readRole(url: string, http: JsonClient, options?: RequestOptions): Promise<AtsRole>;
  readCompany(url: string, http: JsonClient, options?: RequestOptions): Promise<AtsCompany>;
}

// The ATS among `supported` a Job Posting URL is on, if any.
export function atsFor(url: string, supported: readonly Ats[]): Ats | null {
  return supported.find((ats) => ats.handles(url)) ?? null;
}
