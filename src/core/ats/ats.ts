import type { Report } from "../contract.js";
import type { JsonClient, RequestOptions } from "../web.js";
import { ashby } from "./ashby.js";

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

// An ATS whose job boards host Job Postings, read through its API.
// Each read throws an Error saying why when the ATS can't be reached or doesn't list the posting.
export interface Ats {
  // For Issues, such as "Ashby".
  name: string;
  handles(url: string): boolean;
  readRole(url: string, http: JsonClient, options?: RequestOptions): Promise<AtsRole>;
  readCompany(url: string, http: JsonClient, options?: RequestOptions): Promise<AtsCompany>;
}

const supported: Ats[] = [ashby];

// The names of the supported ATSs, such as "Ashby", to tell the job seeker which postings can be read without their text.
export const supportedAtsNames: readonly string[] = supported.map((ats) => ats.name);

// The supported ATS a Job Posting URL is on, if any.
export function atsFor(url: string): Ats | null {
  return supported.find((ats) => ats.handles(url)) ?? null;
}
