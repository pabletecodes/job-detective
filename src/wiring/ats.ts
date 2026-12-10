import { ashby } from "../adapters/ats/ashby.js";
import type { Ats } from "../core/ats.js";

// Every ATS the engine reads postings from. Adding one means adding its adapter and listing it here.
export const supportedAts: Ats[] = [ashby];

// Their names, such as "Ashby", to tell the job seeker which postings can be read without their text.
export const supportedAtsNames: readonly string[] = supportedAts.map((ats) => ats.name);
