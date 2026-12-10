import type { Ats, AtsCompany, AtsRole } from "../../src/core/ats.js";

// An ATS that handles the postings under `prefix` and answers every read with the role and company given,
// or rejects with the Error given instead. Records the abort signal of each read.
export function fakeAts({
  name = "Acme ATS",
  prefix = "https://jobs.acme-ats.example/",
  role,
  company,
}: {
  name?: string;
  prefix?: string;
  role: AtsRole | Error;
  company: AtsCompany | Error;
}): Ats & { signals: (AbortSignal | undefined)[] } {
  const signals: (AbortSignal | undefined)[] = [];
  const answer = async <T>(value: T | Error) => {
    if (value instanceof Error) throw value;
    return value;
  };
  return {
    name,
    signals,
    handles: (url) => url.startsWith(prefix),
    readRole: async (_url, _http, options) => {
      signals.push(options?.signal);
      return answer(role);
    },
    readCompany: async (_url, _http, options) => {
      signals.push(options?.signal);
      return answer(company);
    },
  };
}
